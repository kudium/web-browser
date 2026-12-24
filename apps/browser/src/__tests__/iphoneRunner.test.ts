/** @jest-environment node */
import { runInNewContext } from 'node:vm';
import {
  iphoneTransportSource,
  phoneRunnerSources,
} from '../main/iphoneRunner';

const gesture = `#import <CoreGraphics/CoreGraphics.h>
  NSString *displayError = resolvedWindow == nil
    ? RunnerResolveSoleScreen(application, &soleScreen, &displayID)
    : RunnerResolveWindowDisplayID(resolvedWindow, &displayID);
  if (displayError != nil) return displayError;
  NSInteger targetProcessID = 1;`;
const interaction = [
  '    let pointerSamples: [[[String: NSNumber]]] = plan.pointers.map',
  '  @MainActor\n  func gestureViewportFrame',
  '    if let context = try synthesizedCoordinateContext(app: app) {\n      let frame = context.geometry.windowOnScreen.rect',
  'guard let context = try synthesizedCoordinateContext(app: app) else {\n      return .refused(.notDispatched(message: "gesture failed"))',
].join('\n');
const scroll =
  'guard let scrollContext = try synthesizedCoordinateContext(app: activeApp) else {';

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
  expect(commands).toContain(
    'kudiumPhoneContext(activeApp) ?? synthesizedCoordinateContext(app: activeApp)',
  );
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
