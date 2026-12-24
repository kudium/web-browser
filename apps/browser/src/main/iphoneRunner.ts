import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { deviceHelperVersion } from '../browser/devices';

// USB mirroring can register a second XCUIScreen. On a portrait iPhone
// the full-screen dimensions are available without enumerating AX windows.
// Only defer the display choice for a captured, single UIKit screen.
const geometry = `
  @MainActor
  func kudiumPhoneContext(_ app: XCUIApplication) -> SynthesizedCoordinateContext? {
#if os(iOS) && !targetEnvironment(simulator)
    guard requestLitPanel == nil, UIDevice.current.userInterfaceIdiom == .phone,
          XCUIScreen.screens.count == 2 else { return nil }
    let orientation = Int(RunnerSynthesizedGesture.interfaceOrientation(forApplication: app))
    guard orientation == RunnerInterfaceOrientation.portrait else { return nil }
    let size = UIScreen.main.bounds.size
    guard size.width > 0, size.height > size.width else { return nil }
    let frame = CGRect(origin: .zero, size: size)
    let surface = SurfaceGeometry(windowOnScreen: SurfaceRect(frame),
                                  panelNativeSize: size, orientation: orientation)
    return SynthesizedCoordinateContext(
      validating: surface,
      windowSource: UIScreen.screens.count == 1 && UIScreen.main.isCaptured
        ? .deferred : .resolved(app.windows.firstMatch, fillsSoleScreen: false),
      accessibilityHealth: mainOwned.accessibilityHealth
    )
#else
    return nil
#endif
  }
`;

// A USB capture can appear as a second XCTest display while UIKit has
// only one physical screen. Recheck both and the foreground app at send.
const mainDisplay = `
#if TARGET_OS_IOS && !TARGET_OS_SIMULATOR
  if (resolvedWindow == nil && interfaceOrientation == UIInterfaceOrientationPortrait &&
      ([recordName isEqualToString:@"agent-device-gesture-plan"] ||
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
  return substitute(result, end, end + '\n  }');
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
    'dist/src/interactor.js',
    '89c0a4145b189b8a75c57d114eb25ffb89d6e1aa831e34472cad1c09a4a4ce0b',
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
  let swift = substitute(interaction, viewport, geometry + viewport);
  swift = substitute(
    swift,
    lookup,
    '    if includesKeyboard, let phone = kudiumPhoneContext(app) { return phone.geometry.windowOnScreen.rect }\n' +
      lookup,
  );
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
    substitute(
      commands,
      scroll,
      scroll.replace('try ', 'try kudiumPhoneContext(activeApp) ?? '),
    ),
  ];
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
  sources.push(iphoneTransportSource(original[3]));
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
