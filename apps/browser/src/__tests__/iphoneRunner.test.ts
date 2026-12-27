/** @jest-environment node */
import { runInNewContext } from 'node:vm';
import {
  activateSource,
  foregroundSource,
  foregroundSessionSource,
  foregroundTransportSource,
  backSource,
  iphoneTransportSource,
  launchSource,
  phoneRunnerSources,
  screenHeaderSource,
  screenSource,
  tapCheckSource,
  textProbeSource,
  tunnelSource,
} from '../main/iphoneRunner';

const gesture = `#import <CoreGraphics/CoreGraphics.h>
  NSString *displayError = resolvedWindow == nil
    ? RunnerResolveSoleScreen(application, &soleScreen, &displayID)
    : RunnerResolveWindowDisplayID(resolvedWindow, &displayID);
  if (displayError != nil) return displayError;
  NSInteger targetProcessID = 1;`;
const interaction = [
  '    let screen = RunnerSoleScreenSize()',
  '    let pointerSamples: [[[String: NSNumber]]] = plan.pointers.map',
  '  @MainActor\n  func gestureViewportFrame',
  '    if let context = try synthesizedCoordinateContext(app: app) {\n      let frame = context.geometry.windowOnScreen.rect',
  'guard let context = try synthesizedCoordinateContext(app: app) else {\n      return .refused(.notDispatched(message: "gesture failed"))',
].join('\n');
const scroll = [
  'guard let scrollContext = try synthesizedCoordinateContext(app: activeApp) else {',
  'let context = try synthesizedCoordinateContext(app: activeApp)\n      switch try performSynthesizedGesture({\n        try synthesizedLongPressAt(',
].join('\n');

it('keeps live window targeting and the original fallbacks for unsupported displays', () => {
  const [event, swift, commands] = phoneRunnerSources(
    gesture,
    interaction,
    scroll,
  );
  expect(event).toContain('XCUIApplicationStateRunningForeground');
  expect(event).toContain('interfaceOrientationForApplication:application');
  expect(event).toContain(
    'UIScreen.screens.count == 1 && UIScreen.mainScreen.isCaptured',
  );
  expect(event).toContain('XCUIScreen.screens.count == 2');
  expect(event).toContain('XCUIScreen.mainScreen valueForKey:@"displayID"');
  expect(event).toContain('if (!displayID) {');
  expect(event).toContain(
    'RunnerResolveWindowDisplayID(resolvedWindow, &displayID)',
  );
  expect(event).toContain(
    'return displayError;\n  }\n  NSInteger targetProcessID',
  );
  expect(swift).toContain(
    'UIScreen.screens.count == 1 && UIScreen.main.isCaptured',
  );
  expect(swift).toContain('!targetEnvironment(simulator)');
  expect(swift).toContain('requestLitPanel == nil');
  expect(swift).toContain('UIDevice.current.userInterfaceIdiom == .phone');
  expect(swift).toContain('orientation == RunnerInterfaceOrientation.portrait');
  expect(swift).toContain(
    '.resolved(app.windows.firstMatch, fillsSoleScreen: false)',
  );
  expect(swift).toContain('context.geometry.windowOnScreen.rect ==');
  expect(swift.indexOf('Display changed.')).toBeLessThan(
    swift.indexOf('let pointerSamples'),
  );
  expect(swift).toContain('if includesKeyboard, let phone');
  expect(swift).toContain(
    'kudiumPhoneContext(app) ?? synthesizedCoordinateContext(app: app)',
  );
  expect(event).toContain('isEqualToString:@"agent-device-tap"');
  expect(
    swift.indexOf('mainOwned.soleDisplayPortraitSize = size'),
  ).toBeLessThan(swift.indexOf('RunnerSoleScreenSize()'));
  expect(commands).toContain(
    'let context = try kudiumPhoneContext(activeApp) ??',
  );
  expect(commands).toContain(
    'kudiumPhoneContext(activeApp) ?? synthesizedCoordinateContext(app: activeApp)',
  );
});

it('lets a mirrored iPhone reach the tap hit test and leaves other screens guarded', () => {
  const check =
    'if let read = Self.unmeasuredTouchReceiverRead(fullScreenFrame: f, evidence: e) {';
  expect(tapCheckSource(check)).toBe(
    'if kudiumPhoneContext(app) == nil, let read = Self.unmeasuredTouchReceiverRead(fullScreenFrame: f, evidence: e) {',
  );
  expect(() => tapCheckSource('')).toThrow();
  const back = backSource(
    'resolved = try synthesizedCoordinateContext(app: app)\n  @MainActor\n  private func pressNavigationBarBackButton(\n    let started = currentUptimeMs()\n    let lookup = stillNavigationBarBackButton(\n    guard case .performed = try performSynthesizedTapGesture(app: app, x: frame.midX, y: frame.midY, context: context)',
  );
  expect(back).toContain(
    'try kudiumPhoneContext(app) ?? synthesizedCoordinateContext',
  );
  expect(back.indexOf('back target_covered')).toBeLessThan(
    back.lastIndexOf('guard case .performed'),
  );
  const quick = back.slice(back.indexOf('if case .read(let read)'));
  expect(quick.indexOf('touchReceiverChain')).toBeLessThan(
    quick.indexOf('performSynthesizedTapGesture'),
  );
  expect(quick).toContain('backButtonFrames.count == 1');
  expect(quick.indexOf('navigationBarBackUnverified')).toBeLessThan(
    quick.indexOf('stillNavigationBarBackButton('),
  );
  expect(() => backSource('')).toThrow();
  const probe =
    '  func coordinateTapTextInputAt(app: XCUIApplication, x: Double, y: Double) throws -> XCUIElement? {\n    switch probe';
  expect(textProbeSource(probe)).toMatch(
    /kudiumPhoneContext\(app\) != nil,[\s\S]*else \{ return false \}[\s\S]*if noFields \{ return nil \}\n#endif\n    switch probe/,
  );
  expect(() => textProbeSource('')).toThrow();
});

it('refuses ambiguous or missing helper source rather than partially changing it', () => {
  expect(() =>
    phoneRunnerSources(gesture, interaction + interaction, scroll),
  ).toThrow();
  expect(() => phoneRunnerSources('', interaction, scroll)).toThrow();
  expect(() => phoneRunnerSources(gesture, interaction, '')).toThrow();
});

it('shares only recent portrait dimensions for the same phone and app and never replays a failed gesture', async () => {
  const source = `
    function connect(e,t,r){{return {
      performGesture:async n=>await cr(e,t,r,n),
      gestureViewport:async n=>(sr(await T(e,{command:"gestureViewport"},r)))}}}async function er(){}
  `;
  let time = 0;
  const read = jest.fn(async () => ({ x: 0, y: 0, width: 390, height: 844 }));
  const send = jest.fn().mockRejectedValueOnce(Error('changed'));
  const connect = runInNewContext(iphoneTransportSource(source) + '\nconnect', {
    T: read,
    cr: send,
    sr: (x: unknown) => x,
    performance: { now: () => time },
  });
  const phone = { kind: 'device', id: 'one' };
  const app = { appBundleId: 'a' };
  const scope = 'including-keyboard';
  const a = connect(phone, app);
  const first = await a.gestureViewport(scope);
  first.width = 1;
  expect((await a.gestureViewport(scope)).width).toBe(390);
  expect(read).toHaveBeenCalledTimes(1);
  await expect(a.performGesture({})).rejects.toThrow('changed');
  expect(send).toHaveBeenCalledTimes(1);
  await a.gestureViewport(scope);
  time = 5000;
  await a.gestureViewport(scope);
  await connect(phone, { appBundleId: 'b' }).gestureViewport(scope);
  await connect({ ...phone, id: 'two' }, { appBundleId: 'b' }).gestureViewport(
    scope,
  );
  await a.gestureViewport('display');
  expect(read).toHaveBeenCalledTimes(6);
  read.mockResolvedValue({ x: 0, y: 0, width: 844, height: 390 });
  await a.gestureViewport(scope);
  await a.gestureViewport(scope);
  expect(read).toHaveBeenCalledTimes(8);
});

it('sends the screen only to an authenticated request and keeps commands unchanged', () => {
  const command = '    handleRequestBody(body) { result in';
  const source = screenSource(command);
  expect(source.indexOf('body == KudiumScreenStream.request')).toBeLessThan(
    source.indexOf(command),
  );
  expect(source).toContain('unanswered < 2');
  expect(() => screenSource('')).toThrow();
  expect(screenHeaderSource('NS_ASSUME_NONNULL_END')).toMatch(
    /@interface KudiumScreen[\s\S]*NS_ASSUME_NONNULL_END$/,
  );
});

it('keeps a phone address while it answers and forgets it after a failure', async () => {
  const source = tunnelSource(
    'async function V(e,r,a,o,s,c){let l=await Te(r.url,{method:`POST`,headers:Ee(a),body:JSON.stringify(o)},s,c);return l}',
  );
  const O = new Map([['phone', { ip: 'a', expiresAt: 0 }]]);
  const Te = jest.fn().mockResolvedValue('ok');
  const V = runInNewContext('(' + source + ')', {
    O,
    Te,
    Ee: () => ({}),
    JSON,
    Date,
  });
  await expect(V({ id: 'phone' }, {}, {}, {})).resolves.toBe('ok');
  expect(O.get('phone')!.expiresAt).toBeGreaterThan(Date.now() + 5e5);
  Te.mockRejectedValueOnce(Error('lost'));
  await expect(V({ id: 'phone' }, {}, {}, {})).rejects.toThrow('lost');
  expect(O.has('phone')).toBe(false);
});

it('opens an app through the connected runner and falls back to the usual launch', async () => {
  const source = launchSource(
    'async function T(e,t,n={}){await m(t)}async function ee(t,r){await probe(t.id)}',
  ).replace('await import("./runner-lifecycle.js")', 'runner');
  const m = jest.fn();
  const probe = jest.fn();
  let liveness = 'ready';
  const { T, ee } = runInNewContext(source + ';({T,ee})', {
    m,
    probe,
    runner: { a: () => ({ liveness }) },
  });
  const phone = { kind: 'device', id: 'phone' };
  const runRunnerCommand = jest.fn();
  await ee(phone);
  await T(phone, 'app', { runRunnerCommand });
  expect(runRunnerCommand).toHaveBeenCalledWith(
    phone,
    { command: 'activate', appBundleId: 'app' },
    {},
  );
  expect(probe).not.toHaveBeenCalled();
  expect(m).not.toHaveBeenCalled();
  // A link needs the original launch.
  await T(phone, 'app', { runRunnerCommand, payloadUrl: 'app://x' });
  expect(m).toHaveBeenCalledTimes(1);
  runRunnerCommand.mockRejectedValueOnce(Error('lost'));
  await T(phone, 'app', { runRunnerCommand });
  expect(probe).toHaveBeenCalledTimes(1);
  expect(m).toHaveBeenCalledTimes(2);
  // The phone answered, so a closed app needs no second check.
  runRunnerCommand.mockRejectedValueOnce(Error('kudium app closed'));
  await T(phone, 'app', { runRunnerCommand });
  expect(probe).toHaveBeenCalledTimes(1);
  expect(m).toHaveBeenCalledTimes(3);
  const signal = AbortSignal.abort();
  runRunnerCommand.mockRejectedValueOnce(Error('stopped'));
  await expect(
    T(phone, 'app', { runRunnerCommand, runnerOptions: { signal } }),
  ).rejects.toThrow('stopped');
  // Starting the runner takes far longer than a launch.
  liveness = 'starting';
  runRunnerCommand.mockClear();
  await ee(phone);
  await T(phone, 'app', { runRunnerCommand });
  expect(runRunnerCommand).not.toHaveBeenCalled();
  expect(probe).toHaveBeenCalledTimes(2);
  expect(m).toHaveBeenCalledTimes(4);
  expect(() => launchSource('')).toThrow();
  expect(() => activateSource('')).toThrow();
});

it('follows a verified foreground owner only in the original physical phone session', async () => {
  const swift = foregroundSource(
    '    return Response(ok: true, data: DataPayload(applicationState: Self.applicationStateName(state)))',
  );
  expect(swift).toContain('Self.processIdentifier(of: candidate) == pid');
  expect(swift).toContain(
    'soleOtherActiveApplicationPid(excluding: nil) == pid',
  );
  expect(swift).not.toMatch(/\.activate\(|\.launch\(/);
  const transport = foregroundTransportSource(
    'function ar(e){let t=e.applicationState;return n(t)?{applicationState:t}:{}}',
  );
  const source = foregroundSessionSource(
    'async function Ns(e,t){let n=e;return {state:(await n.runtime.operations.appState({appBundleId:t.appBundleId})).applicationState}}async function Fs(e,t){let n=await Ns(e,t);if(`refusal`in n)return n.refusal;return {state:n.state, app:t.appBundleId}}',
  );
  const read = runInNewContext(transport + source + ';Fs', { n: () => true });
  const session = {
    device: { platform: 'ios', kind: 'device' },
    appBundleId: 'com.apple.Preferences',
  };
  const update = jest.fn((ref, change) => ({ ...ref.session, ...change }));
  const store = {
    update,
    lookup: () => ({ session }),
    requireCurrent: jest.fn(() => session),
  };
  const appState = jest.fn();
  const inspect = (message: string) =>
    read(
      {
        sessionStore: store,
        runtime: { operations: { appState: async () => appState(message) } },
      },
      session,
    );
  const parse = runInNewContext(transport + ';ar', { n: () => true });
  appState.mockImplementation((message) =>
    parse({ applicationState: 'runningBackground', message }),
  );
  expect(await inspect('kudium-owner:com.apple.mobilesafari')).toEqual({
    app: 'com.apple.mobilesafari',
    state: 'runningForeground',
  });
  for (const name of [
    '',
    'wrong:org.example',
    'kudium-owner:com.apple.springboard',
    'kudium-owner:bad id',
  ])
    expect((await inspect(name)).state).toBe('runningBackground');
  store.requireCurrent.mockReturnValueOnce({ ...session });
  expect((await inspect('kudium-owner:org.new')).state).toBe(
    'runningBackground',
  );
  expect(update).toHaveBeenCalledTimes(1);
});
