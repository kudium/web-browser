import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { deviceHelperVersion } from '../browser/devices';
import {
  screenCapture,
  screenHeader,
  screenRoute,
  screenStream,
} from './iphoneScreen';

// USB mirroring can register a second XCUIScreen. On a portrait iPhone
// the full-screen dimensions are available without enumerating AX windows.
// Without a cable it is the only screen. Only defer the display choice when
// UIKit has a single screen. Dispatch proves that screen again.
const geometry = `
  @MainActor
  func kudiumPhoneContext(_ app: XCUIApplication) -> SynthesizedCoordinateContext? {
#if os(iOS) && !targetEnvironment(simulator)
    guard requestLitPanel == nil, UIDevice.current.userInterfaceIdiom == .phone,
          (1...2).contains(XCUIScreen.screens.count) else { return nil }
    let orientation = Int(RunnerSynthesizedGesture.interfaceOrientation(forApplication: app))
    guard orientation == RunnerInterfaceOrientation.portrait else { return nil }
    let size = UIScreen.main.bounds.size
    guard size.width > 0, size.height > size.width else { return nil }
    let frame = CGRect(origin: .zero, size: size)
    let surface = SurfaceGeometry(windowOnScreen: SurfaceRect(frame),
                                  panelNativeSize: size, orientation: orientation)
    return SynthesizedCoordinateContext(
      validating: surface,
      windowSource: XCUIScreen.screens.count == 1 || (UIScreen.screens.count == 1 && UIScreen.main.isCaptured)
        ? .deferred : .resolved(app.windows.firstMatch, fillsSoleScreen: false),
      accessibilityHealth: mainOwned.accessibilityHealth
    )
#else
    return nil
#endif
  }
`;

// Without a sole screen size every read and tap re-enumerates AX windows,
// each a full hierarchy snapshot. UIKit still knows the one physical panel.
const panelSize = `
#if os(iOS) && !targetEnvironment(simulator)
    if requestLitPanel == nil, UIDevice.current.userInterfaceIdiom == .phone,
       XCUIScreen.screens.count == 2, UIScreen.screens.count == 1, UIScreen.main.isCaptured {
      let panel = UIScreen.main.bounds.size
      if panel.width > 0, panel.height > 0 {
        let size = CGSize(width: min(panel.width, panel.height), height: max(panel.width, panel.height))
        mainOwned.soleDisplayPortraitSize = size
        return size
      }
    }
#endif
`;

// A USB capture can appear as a second XCTest display while UIKit has
// only one physical screen. Recheck both and the foreground app at send.
const mainDisplay = `
#if TARGET_OS_IOS && !TARGET_OS_SIMULATOR
  if (resolvedWindow == nil && interfaceOrientation == UIInterfaceOrientationPortrait &&
      ([recordName isEqualToString:@"agent-device-gesture-plan"] ||
       [recordName isEqualToString:@"agent-device-tap"] ||
       [recordName isEqualToString:@"agent-device-controlled-scroll"] ||
       [recordName isEqualToString:@"agent-device-swipe"]) &&
      UIDevice.currentDevice.userInterfaceIdiom == UIUserInterfaceIdiomPhone &&
      UIScreen.screens.count == 1 && UIScreen.mainScreen.isCaptured &&
      XCUIScreen.screens.count == 2) {
    if ([(XCUIApplication *)application state] != XCUIApplicationStateRunningForeground ||
        [RunnerSynthesizedGesture interfaceOrientationForApplication:application] != interfaceOrientation)
      return @"The foreground app or orientation changed";
    NSNumber *identifier = [XCUIScreen.mainScreen valueForKey:@"displayID"];
    if ([identifier isKindOfClass:NSNumber.class]) displayID = identifier.unsignedIntegerValue;
    if (!displayID) return @"No main display for the captured iPhone";
  }
#endif
`;

function gestureSource(source: string) {
  const imports = '#import <CoreGraphics/CoreGraphics.h>';
  const resolve = '  NSString *displayError = resolvedWindow == nil';
  const end = '  if (displayError != nil) return displayError;';
  let result = substitute(
    source,
    imports,
    imports +
      '\n#import <XCTest/XCTest.h>\n#if TARGET_OS_IOS\n#import <UIKit/UIKit.h>\n#endif',
  );
  result = substitute(
    result,
    resolve,
    mainDisplay + '  if (!displayID) {\n' + resolve,
  );
  return substitute(result, end, end + '\n  }') + screenCapture;
}

// The daemon already owns a persistent runner connection. A timed pan or
// sampled path includes its viewport, so the runner can validate dimensions
// in the same request as the gesture. Keep only one short-lived rectangle.
// Patch only the exact SDK revision checked below, never the npm installation.
const viewportTransport = `
let kudiumViewport;
async function kudiumReadViewport(device, options, scope, read) {
  if (scope !== "including-keyboard" || device.kind !== "device" || !device.id) {
    kudiumViewport = undefined;
    return read();
  }
  const key = JSON.stringify([device.id, options.appBundleId]);
  if (kudiumViewport?.key === key && performance.now() < kudiumViewport.until)
    return {...kudiumViewport.rect};
  kudiumViewport = undefined;
  const rect = await read();
  if (rect.x === 0 && rect.y === 0 && rect.height > rect.width * 1.7)
    kudiumViewport = {key, rect: {...rect}, until: performance.now() + 5000};
  return rect;
}
`;

export function iphoneTransportSource(source: string) {
  const read = 'gestureViewport:async n=>(';
  const send = 'performGesture:async n=>await cr(e,t,r,n)';
  const end = '},r)))}}}async function er(';
  const wrapped = substitute(
    source,
    read,
    'gestureViewport:async n=>kudiumReadViewport(e,t,n,async()=>(',
  );
  return (
    substitute(
      substitute(wrapped, end, '},r))))}}}async function er('),
      send,
      'performGesture:async n=>{try{return await cr(e,t,r,n)}catch(error){kudiumViewport=undefined;throw error}}',
    ) + viewportTransport
  );
}

const validateViewport = `
    #if os(iOS) && !targetEnvironment(simulator)
    if plan.topology == "single", plan.executionProfile == "timed-pan",
       UIDevice.current.userInterfaceIdiom == .phone {
      let box = plan.viewport
      guard context.geometry.windowOnScreen.rect ==
        CGRect(x: box.x, y: box.y, width: box.width, height: box.height) else {
        return .refused(.notDispatched(message: "Display changed. Try the gesture again.", hint: nil))
      }
    }
    #endif
`;

const dir = 'dist/apple/runner/AgentDeviceRunner/AgentDeviceRunnerUITests';
const files = [
  [
    dir + '/RunnerSynthesizedGesture.m',
    '437c2e09aab743ac8e946410dcd3a5117a85de21a6dea59b7f63b96c0e52c529',
  ],
  [
    dir + '/RunnerTests+SynthesizedInteraction.swift',
    '75f36cc258db668326d9bc1452f060d5d67be0e58d606d13eb4e5391d771aebf',
  ],
  [
    dir + '/RunnerTests+CommandExecution.swift',
    'ccaa754f75ef0a16daae70653ae0649fa91e174f4a761f64fc852735faacbef8',
  ],
  [
    dir + '/RunnerTests+Interaction.swift',
    'aee96c02539bb3672245c3d0439bb6741daf50b72acbeaf89e60d089ff5a8c84',
  ],
  [
    dir + '/RunnerTests+TextInputProbe.swift',
    'a32877ba6a8780e168dd4e2c6189a1da5373562d0c2fbdfe1da1bce50b2b5192',
  ],
  [
    'dist/src/interactor.js',
    '89c0a4145b189b8a75c57d114eb25ffb89d6e1aa831e34472cad1c09a4a4ce0b',
  ],
  [
    dir + '/RunnerTests+Navigation.swift',
    '1e372a5efe2d3a940a859a211e3c2740e1530e9a3bf1f10c1b31369b8ff4e6cc',
  ],
  [
    dir + '/RunnerTests+Transport.swift',
    '8508ffa8ca55856b64b050ba28c91da42ec6083b178c47d554f08af8aa450168',
  ],
  [
    dir + '/RunnerSynthesizedGesture.h',
    'a4026cb1ada65a2fefbcd9932aa9ab711c5ba81e93676698800286761e51a69b',
  ],
  [
    'dist/src/runner-startup-transport.js',
    '5724a3caa3507435d5fe68bd528f3e4b02462930d08f0f821aa7cf15f78c82fc',
  ],
  [
    dir + '/RunnerTests+CommandDispatch.swift',
    '0db7a8203c8efac9ece1cb5e03abebdca4b5516a7f0b9f24a88bc0e94aaa780c',
  ],
  [
    'dist/src/physical-device-control.js',
    'c2569ad434490cf6b919a129609d8320164197a5076576e0bc9db83aab833afb',
  ],
  [
    'dist/src/session2.js',
    'e004886881ed5d71e2c784dc5df57edfac5a8643f41a7708c87020f4a3bbe923',
  ],
];
const hash = (data: string) => createHash('sha256').update(data).digest('hex');

function substitute(source: string, marker: string, replacement: string) {
  if (source.split(marker).length !== 2)
    throw Error('Unexpected runner source');
  return source.replace(marker, replacement);
}

export function phoneRunnerSources(
  gesture: string,
  interaction: string,
  commands: string,
) {
  const viewport = '  @MainActor\n  func gestureViewportFrame';
  const lookup =
    '    if let context = try synthesizedCoordinateContext(app: app) {\n      let frame = context.geometry.windowOnScreen.rect';
  const plan =
    'guard let context = try synthesizedCoordinateContext(app: app) else {\n      return .refused(.notDispatched(message: "';
  const scroll =
    'let scrollContext = try synthesizedCoordinateContext(app: activeApp)';
  const longPress =
    'let context = try synthesizedCoordinateContext(app: activeApp)\n      switch try performSynthesizedGesture({\n        try synthesizedLongPressAt(';
  let swift = substitute(interaction, viewport, geometry + viewport);
  swift = substitute(
    swift,
    lookup,
    '    if includesKeyboard, let phone = kudiumPhoneContext(app) { return phone.geometry.windowOnScreen.rect }\n' +
      lookup,
  );
  const measure = '    let screen = RunnerSoleScreenSize()';
  swift = substitute(swift, measure, panelSize + measure);
  const samples =
    '    let pointerSamples: [[[String: NSNumber]]] = plan.pointers.map';
  swift = substitute(swift, samples, validateViewport + samples);
  return [
    gestureSource(gesture),
    substitute(
      swift,
      plan,
      plan.replace('try ', 'try kudiumPhoneContext(app) ?? '),
    ),
    [scroll, longPress].reduce(
      (source, marker) =>
        substitute(
          source,
          marker,
          marker.replace('try ', 'try kudiumPhoneContext(activeApp) ?? '),
        ),
      commands,
    ),
  ];
}

// The tap safety check gives up when it cannot name a sole screen, so USB
// video blocked every referenced tap. A verified portrait iPhone is full
// screen. Continue to the real hit test, which still refuses covered controls.
export function tapCheckSource(source: string) {
  const unmeasured = 'if let read = Self.unmeasuredTouchReceiverRead(';
  return substitute(
    source,
    unmeasured,
    unmeasured.replace('if ', 'if kudiumPhoneContext(app) == nil, '),
  );
}

// Before each tap the runner measures the window and queries four field types,
// each with its own hierarchy snapshot. One snapshot proves that no field is
// near the point. A field, or any doubt, keeps the original careful lookup.
export function textProbeSource(source: string) {
  const probe =
    '  func coordinateTapTextInputAt(app: XCUIApplication, x: Double, y: Double) throws -> XCUIElement? {\n';
  return substitute(
    source,
    probe,
    probe +
      `#if os(iOS) && !targetEnvironment(simulator)
    let noFields = try runOnMainActor({
      guard self.kudiumPhoneContext(app) != nil, let root = try? app.snapshot(),
            root.frame.origin == .zero, !root.children.isEmpty else { return false }
      let types: [XCUIElement.ElementType] = [.textField, .secureTextField, .searchField, .textView]
      var rest: [XCUIElementSnapshot] = [root]
      while let node = rest.popLast() {
        if types.contains(node.elementType),
           node.frame.insetBy(dx: -12, dy: -12).contains(CGPoint(x: x, y: y)) { return false }
        rest.append(contentsOf: node.children)
      }
      return true
    }).get()
    if noFields { return nil }
#endif
`,
  );
}

// Back presses at a point too. Use the same captured-phone geometry as taps,
// or the press goes to the USB capture display and nothing happens.
export function backSource(source: string) {
  const measure = 'resolved = try synthesizedCoordinateContext(app: app)';
  const press =
    '    guard case .performed = try performSynthesizedTapGesture(app: app, x: frame.midX, y: frame.midY, context: context)';
  const slow =
    '    let started = currentUptimeMs()\n    let lookup = stillNavigationBarBackButton(';
  const owner = '  @MainActor\n  private func pressNavigationBarBackButton(';
  return [
    [measure, measure.replace('try ', 'try kudiumPhoneContext(app) ?? ')],
    [press, backCover + press],
    [slow, quickBack + slow],
    [owner, backRead + owner],
  ].reduce(
    (result, [marker, replacement]) => substitute(result, marker, replacement),
    source,
  );
}

// The helper finds the button, its bars and the result with a dozen queries,
// each a full hierarchy snapshot. One snapshot holds all of them.
const backRead = `
  @MainActor
  private func kudiumBackBar(
    _ app: XCUIApplication, windowHeight: CGFloat
  ) -> NavigationBarBackRead<(labels: [String], state: NavigationBarBackState)> {
    heldNavigationBarRead(.lookup) {
      guard let root = try? app.snapshot(), root.frame.origin == .zero, !root.children.isEmpty else { return nil }
      var labels: [String] = []
      var frames: [CGRect] = []
      var bars: [NavigationBarSnapshot] = []
      var rest: [XCUIElementSnapshot] = [root]
      while let node = rest.popLast() {
        if node.elementType == .button, node.identifier == Self.navigationBarBackButtonIdentifier {
          labels.append(node.label)
          frames.append(node.frame)
        } else if node.elementType == .navigationBar {
          bars.append(NavigationBarSnapshot(
            frame: node.frame, title: node.identifier.isEmpty ? node.label : node.identifier))
        }
        rest.append(contentsOf: node.children.reversed())
      }
      let held = Self.backButtonCandidates(frames, barFrames: bars.map(\\.frame), windowHeight: windowHeight)
      let state = NavigationBarBackState(
        barCount: 0, backButtonLabels: held.map { labels[$0] }, backButtonFrames: held.map { frames[$0] })
      return (labels, Self.addingBars(bars, to: state))
    }
  }

`;

// Press only a single button that the phone itself says would receive the
// touch. Any doubt continues to the original lookup, which can also refuse.
const quickBack = `
    #if !targetEnvironment(simulator)
    if kudiumPhoneContext(app) != nil {
      let height = context.geometry.windowOnScreen.rect.height
      let began = currentUptimeMs()
      if case .read(let read) = kudiumBackBar(app, windowHeight: height),
         read.state.canShowAPop, read.state.backButtonFrames.count == 1,
         let button = read.state.backButtonFrames.first, button.width > 0, button.height > 0,
         let chain = RunnerAXSnapshotBridge.touchReceiverChain(
           at: CGPoint(x: button.midX, y: button.midY), targetFrame: button),
         chain.compactMap(TouchReceiverElementPayload.init).contains(where: {
           button.insetBy(dx: -8, dy: -8).contains(
             CGPoint(x: $0.rect.x + $0.rect.width / 2, y: $0.rect.y + $0.rect.height / 2))
         }) {
        trace.found = "yes"
        trace.lookupMs = currentUptimeMs() - began
        guard case .performed = try performSynthesizedTapGesture(
          app: app, x: button.midX, y: button.midY, context: context) else { return nil }
        trace.pressed = true
        let pressed = currentUptimeMs()
        while true {
          let last = currentUptimeMs() >= pressed + Self.navigationBarBackReadBudgetMs
          switch kudiumBackBar(app, windowHeight: height) {
          case .hung:
            trace.confirmed = "hung"
            return .unconfirmed(Self.navigationBarBackHungConfirmation)
          case .read(let after)
            where !Self.backButtonLabels(after.labels, canHold: read.state.backButtonLabels)
              || Self.navigationBarBackPopped(from: read.state, to: after.state):
            trace.confirmed = "yes"
            trace.confirmMs = currentUptimeMs() - pressed
            return .performed
          case .read, .unreadable: break
          }
          if last {
            trace.confirmed = "no"
            return .unconfirmed(Self.navigationBarBackUnverified)
          }
          sleepFor(Self.navigationBarBackReadInterval)
        }
      }
    }
    #endif
`;

// Opening an app runs two devicectl commands, each most of a second. A
// connected runner can bring the app forward itself, in one request.
const launchPrelude = `
async function kudiumLive(device) {
  if (device.kind !== "device") return false;
  const { a: session } = await import("./runner-lifecycle.js");
  return session(device.id)?.liveness === "ready";
}
`;
export function launchSource(source: string) {
  const ready = 'async function ee(t,r){';
  const launch = 'async function T(e,t,n={}){';
  // Launch a closed app the usual way, which also keeps the original error for
  // an app that is not installed. Check the phone first if it did not answer.
  const quick =
    'if(n.runRunnerCommand&&!n.payloadUrl&&!n.launchArgs?.length&&await kudiumLive(e)){' +
    'try{await n.runRunnerCommand(e,{command:`activate`,appBundleId:t},n.runnerOptions??{});return}' +
    'catch(r){if(n.runnerOptions?.signal?.aborted)throw r;' +
    'if(!String(r?.message).includes(`kudium app closed`))await kudiumReady(e)}}';
  return (
    substitute(
      substitute(
        source,
        ready,
        'async function ee(t,r){if(await kudiumLive(t))return;return kudiumReady(t,r)}async function kudiumReady(t,r){',
      ),
      launch,
      launch + quick,
    ) + launchPrelude
  );
}

// appState normally describes only the last app opened through the helper.
// A manual switch must never cause a read to activate that previous app.
export function foregroundSource(source: string) {
  const reply =
    '    return Response(ok: true, data: DataPayload(applicationState: Self.applicationStateName(state)))';
  return substitute(
    source,
    reply,
    `#if os(iOS) && !targetEnvironment(simulator)
    if state != .runningForeground,
       let pid = soleOtherActiveApplicationPid(excluding: nil),
       let owner = KudiumScreen.foregroundBundle(Int32(pid)), owner != bundleId,
       owner != Self.springboardBundleId {
      let candidate = sessionApplication(bundleId: owner)
      if candidate.state == .runningForeground, Self.processIdentifier(of: candidate) == pid,
         soleOtherActiveApplicationPid(excluding: nil) == pid {
        return Response(ok: true, data: DataPayload(message: "kudium-owner:" + owner,
          applicationState: Self.applicationStateName(state)))
      }
    }
#endif
` + reply,
  );
}

export function foregroundTransportSource(source: string) {
  const state = 'return n(t)?{applicationState:t}:{}';
  return substitute(
    source,
    state,
    'return n(t)?{applicationState:t,...(e.message?.startsWith("kudium-owner:")&&{kudiumOwner:e.message.slice(13)})}:{}',
  );
}

// Change the in-memory binding only for this same live session. The next
// forceFull observe-only capture still has to prove the app stayed in front.
export function foregroundSessionSource(source: string) {
  const read = 'let n=await Ns(e,t);if(`refusal`in n)return n.refusal;';
  return substitute(
    substitute(
      source,
      '{state:(await n.runtime.operations.appState({appBundleId:t.appBundleId})).applicationState}',
      'await n.runtime.operations.appState({appBundleId:t.appBundleId}).then(value=>({state:value.applicationState,owner:value.kudiumOwner}))',
    ),
    read,
    `
    const ref = e.sessionStore.lookup(e.sessionName);
    ${read}
    if (ref?.session === t && t.device.platform === 'ios' && t.device.kind === 'device' &&
        n.state !== 'runningForeground' && typeof n.owner === 'string' &&
        /^[a-zA-Z][a-zA-Z0-9_-]*(?:[.][a-zA-Z0-9_-]+)+$/.test(n.owner) &&
        n.owner !== 'com.apple.springboard' && e.sessionStore.requireCurrent(ref) === t) {
      t = e.sessionStore.update(ref,{appBundleId:n.owner,appName:n.owner});
      n.state = 'runningForeground';
    }
    `,
  );
}

// The runner skips an app that already claims to be in front, though the app
// switcher or a system panel may cover it. An explicit open must show the app.
export function activateSource(source: string) {
  const end =
    '        return Response(ok: false, error: ErrorPayload(message: "activate requires appBundleId"))\n      }\n';
  const prepare =
    '    if command.command == .snapshot, command.observeOnly == true {\n#if os(iOS)\n';
  // XCTest blocks for half a minute on an app that is not installed, and it
  // reports that app as not running. Never let it launch a closed app.
  const closed = `#if os(iOS) && !targetEnvironment(simulator)
    if command.command == .activate, let bundleId = command.appBundleId?.trimmedNonEmpty,
       bundleId != Self.springboardBundleId {
      let state = sessionApplication(bundleId: bundleId).state
      if state == .notRunning || state == .unknown {
        return .response(Response(ok: false, error: ErrorPayload(message: "kudium app closed")))
      }
    }
#endif
`;
  return substitute(
    substitute(source, prepare, closed + prepare),
    end,
    end +
      `#if os(iOS) && !targetEnvironment(simulator)
      if bundleId != Self.springboardBundleId {
        if pendingTargetActivation == nil { sessionApplication(bundleId: bundleId).activate() }
        guard sessionApplication(bundleId: bundleId).state == .runningForeground else {
          return Response(ok: false, error: .targetAppUnavailable(bundleId: bundleId))
        }
      }
#endif
`,
  );
}

// Taps on a control already ask the phone what would receive them. Without
// the same question here, Back could open a notification that covers the bar.
const backCover = `
    #if !targetEnvironment(simulator)
    if let chain = RunnerAXSnapshotBridge.touchReceiverChain(
      at: CGPoint(x: frame.midX, y: frame.midY), targetFrame: frame
    ) {
      let receivers = chain.compactMap(TouchReceiverElementPayload.init)
      if !receivers.isEmpty, !receivers.contains(where: {
        let rect = CGRect(x: $0.rect.x, y: $0.rect.y, width: $0.rect.width, height: $0.rect.height)
        return frame.insetBy(dx: -8, dy: -8).contains(CGPoint(x: rect.midX, y: rect.midY))
      }) {
        return .refused(ErrorPayload(
          code: RunnerWireErrorCode.backSwipeNotDispatched,
          message: "back target_covered: another element would receive this press.",
          hint: nil
        ))
      }
    }
    #endif
`;

export function screenSource(source: string) {
  const body = '    handleRequestBody(body) {';
  return substitute(source, body, screenRoute + body) + screenStream;
}
export function screenHeaderSource(source: string) {
  const end = 'NS_ASSUME_NONNULL_END';
  return substitute(source, end, screenHeader + '\n' + end);
}

// On Wi-Fi the helper asks devicectl for the phone's address every 30 seconds,
// adding most of a second to a tap. A reply proves the address still works, so
// keep it while it answers and forget it after any failure.
export function tunnelSource(source: string) {
  const reply = 'headers:Ee(a),body:JSON.stringify(o)},s,c);';
  return substitute(
    source,
    reply,
    reply.slice(0, -1) +
      '.catch(t=>{O.delete(e.id);throw t});{let t=O.get(e.id);t&&(t.expiresAt=Date.now()+6e5)}',
  );
}

// Discovery starts the daemon. Stage its immutable, versioned source before
// launch, never edit npm's installation or an already running helper.
async function stage(entry: string) {
  const pkg = path.dirname(path.dirname(entry));
  const root = path.dirname(path.dirname(pkg));
  const original = await Promise.all(
    files.map(async ([file, digest]) => {
      const source = await fs.readFile(path.join(pkg, file), 'utf8');
      if (hash(source) !== digest) throw Error('Unsupported runner revision');
      return source;
    }),
  );
  const sources = phoneRunnerSources(original[0], original[1], original[2]);
  sources.push(
    tapCheckSource(original[3]),
    textProbeSource(original[4]),
    foregroundTransportSource(iphoneTransportSource(original[5])),
    backSource(original[6]),
    screenSource(original[7]),
    screenHeaderSource(original[8]),
    tunnelSource(original[9]),
    foregroundSource(activateSource(original[10])),
    launchSource(original[11]),
    foregroundSessionSource(original[12]),
  );
  const dest = path.join(
    root,
    'iphone-runner-' +
      deviceHelperVersion +
      '-' +
      hash(sources.join('')).slice(0, 16),
  );
  const cli = path.join(dest, path.relative(pkg, entry));
  if (
    await fs.access(cli).then(
      () => true,
      () => false,
    )
  )
    return cli;
  const temp = await fs.mkdtemp(path.join(root, '.iphone-runner-'));
  try {
    await fs.cp(pkg, temp, { recursive: true });
    for (const [i, [name]] of files.entries())
      await fs.writeFile(path.join(temp, name), sources[i]);
    await fs.rename(temp, dest);
    return cli;
  } finally {
    await fs.rm(temp, { recursive: true, force: true });
  }
}

let prepared: Promise<string> | undefined;
export function iphoneRunner(entry: string) {
  if (process.platform !== 'darwin' || deviceHelperVersion !== '0.22.0')
    return entry;
  return (prepared ??= stage(entry).catch(() => entry));
}
