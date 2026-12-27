/** @jest-environment node */
import {
  EmulatorFrames,
  EmulatorPackets,
  surfaceSize,
} from '../main/emulatorStream';
import { VideoFrames } from '../main/deviceStream';
import { DeviceManager, DevicePausedError } from '../main/deviceManager';
import { spawnSync } from 'child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { setupScript, runnerSigning } from '../main/deviceSetup';
import { setupCommands } from '../browser/devices';
import {
  deviceCommandError,
  PhoneGeometry,
  mobileTargets,
  deviceChoiceKey,
  phonePoint,
  phoneControls,
  CoveredControlError,
  DeviceFollowError,
} from '../main/deviceBridge';
import {
  controlsFor,
  deviceDefaults,
  deviceTools,
  isDeviceLink,
  type DeviceTool,
  type Phone,
} from '../browser/devices';
import { aiToolParameters } from '../browser/aiToolSchemas';
import { mcpArguments, mcpToolResult, MCP_NAMES } from '../main/mcp';
import { AI_RUN_NESTED_EXCLUDED } from '../browser/aiRun';
const phone = {
  id: 'fixture',
  name: 'Test phone',
  platform: 'android' as const,
};
const actor = { external: true, name: 'Client', id: 'client' };
const prefs = { ...deviceDefaults, enabled: true };
const tree = {
  app: 'org.example.app',
  viewport: { width: 400, height: 800 },
  controls: [
    {
      role: 'button',
      label: 'Menu',
      ref: '@e1',
      rect: { x: 20, y: 30, width: 20, height: 40 },
    },
    {
      role: 'textfield',
      label: 'Search',
      ref: '@e2',
      rect: { x: 100, y: 300, width: 40, height: 40 },
    },
  ],
};
async function fixture(
  enabled = true,
  platform: 'ios' | 'android' = 'android',
) {
  const bridge = {
    writeClipboard: jest.fn(async () => {}),
    sendFile: jest.fn(async (item: { name: string; file: string; size: number }) => ({
      status: platform === 'ios' ? 'awaiting_sync' as const : 'sent' as const,
      name: item.name,
      destination: platform === 'ios' ? 'Files' : 'Downloads',
    })),
    fork: jest.fn(),
    touch: jest.fn(),
    power: jest.fn(
      async (_id: string, _start: boolean, _signal: AbortSignal) => {},
    ),
    list: jest.fn(async (): Promise<Phone[]> => [{ ...phone, platform }]),
    stopVideo: jest.fn(),
    videoFrame: jest.fn(
      (_signal: AbortSignal): Promise<ArrayBuffer | undefined> | undefined =>
        undefined,
    ),
    prepareControls: jest.fn(async (_signal: AbortSignal) => {}),
    open: jest.fn(async () => {}),
    close: jest.fn(async () => {}),
    frame: jest.fn(async (_signal: AbortSignal) => 'jpeg'),
    run: jest.fn(async () => {}),
    keyboard: jest.fn(async () => {}),
    tap: jest.fn(async () => {}),
    swipe: jest.fn(async () => {}),
    scroll: jest.fn(async () => {}),
    tree: jest.fn(async () => tree),
  };
  const manager = new DeviceManager(
    bridge,
    { ...prefs, enabled },
    () => {},
    () => true,
  );
  await manager.request(1, { action: 'show' });
  const connect = async () => {
    await manager.request(1, { action: 'scan' });
    await manager.request(1, { action: 'connect', id: phone.id });
  };
  const tool = (name: DeviceTool, args = {}, who = actor) =>
    manager.tool(
      1,
      who,
      name,
      { deviceId: phone.id, ...args },
      new AbortController().signal,
    );
  const pending = async () => {
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(manager.state.pending).toBeDefined();
    return manager.state.pending!;
  };
  const review = async (allow = true) =>
    manager.request(1, { action: 'review', id: (await pending()).id, allow });
  const snapshot = async () => {
    const task = tool('device_snapshot');
    await review();
    return ((await task) as { controls: { deviceRef: string }[] }).controls;
  };
  return { manager, bridge, tool, review, connect, snapshot, pending };
}
it('denies access by default and separates internal, external and media permissions', async () => {
  const { manager, tool, bridge } = await fixture(false);
  await expect(tool('list_devices')).rejects.toThrow('Preferences');
  manager.configure({ ...prefs, external: 'deny' });
  await expect(tool('list_devices')).rejects.toThrow('disabled');
  manager.configure({
    ...prefs,
    internal: 'deny',
    screenshots: 'deny',
    interact: 'deny',
  });
  await expect(
    tool('list_devices', {}, { ...actor, external: false }),
  ).rejects.toThrow('disabled');
  await expect(tool('device_screenshot')).rejects.toThrow('disabled');
  await expect(tool('device_scroll')).rejects.toThrow('disabled');
  expect(bridge.list).not.toHaveBeenCalled();
});
it('routes paired AI through the open iPhone panel across regular windows', async () => {
  const { manager, connect, pending, review, bridge } = await fixture(
    true,
    'ios',
  );
  await connect();
  const remote = (name: DeviceTool, who = actor) =>
    manager.tool(
      2,
      who,
      name,
      { deviceId: phone.id },
      new AbortController().signal,
    );
  const internal = remote('list_devices', { ...actor, external: false });
  await review();
  await expect(internal).resolves.toHaveProperty('devices');
  const listing = remote('list_devices');
  const { id } = await pending();
  expect(manager.read(2).pending).toBeUndefined();
  await expect(
    manager.request(2, { action: 'review', id, allow: true }),
  ).rejects.toThrow();
  await review();
  await expect(listing).resolves.toMatchObject({
    devices: [
      { deviceId: phone.id, platform: 'ios', connected: true, focused: true },
    ],
  });
  const read = remote('device_snapshot');
  await review();
  await expect(read).resolves.toHaveProperty('controls');
  expect(bridge.open).toHaveBeenCalledTimes(1);
  await manager.request(1, { action: 'pause' });
  await expect(remote('list_devices')).rejects.toThrow('paused');
  await manager.disconnect();
});

it('does not transfer an external review to a replacement Devices window', async () => {
  const { manager, pending, bridge } = await fixture();
  const listing = manager.tool(
    2,
    actor,
    'list_devices',
    {},
    new AbortController().signal,
  );
  const cancelled = expect(listing).rejects.toThrow();
  await pending();
  manager.hide(1);
  await cancelled;
  await expect(
    manager.tool(2, actor, 'list_devices', {}, new AbortController().signal),
  ).rejects.toThrow('Open Devices');
  await manager.request(2, { action: 'show' });
  expect(manager.state.pending).toBeUndefined();
  expect(bridge.list).not.toHaveBeenCalled();
});

it('requires approval, rechecks the target and consumes each reference', async () => {
  const { bridge, tool, review, connect, snapshot } = await fixture();
  await connect();
  const [target] = await snapshot();
  const tap = tool('device_tap', target);
  expect(bridge.run).not.toHaveBeenCalled();
  await review();
  await tap;
  expect(bridge.run).toHaveBeenCalledWith(['press', '@e1'], expect.anything());
  await expect(tool('device_tap', target)).rejects.toThrow('fresh');
  const [next] = await snapshot();
  const changed = tool('device_tap', next);
  await new Promise<void>((resolve) => setImmediate(resolve));
  bridge.tree.mockResolvedValueOnce({ ...tree, app: 'org.other' });
  const rejected = expect(changed).rejects.toThrow('changed');
  await review();
  await rejected;
  expect(bridge.run).toHaveBeenCalledTimes(1);
});
it('keeps the exact screenshot local until approved and prevents competing control', async () => {
  const { manager, connect, pending, tool, review } = await fixture();
  await connect();
  const task = tool('device_screenshot');
  expect((await pending()).image).toBe('jpeg');
  await expect(
    manager.request(1, {
      action: 'keyboard',
      phoneId: phone.id,
      input: { text: 'pending' },
    }),
  ).rejects.toThrow('Click the phone field');
  expect(manager.state.pending?.image).toBe('jpeg');
  expect(manager.read(2).pending).toBeUndefined();
  await expect(
    manager.request(2, { action: 'review', id: '1', allow: true }),
  ).rejects.toThrow();
  await review();
  expect(await task).toEqual({ data: 'jpeg', mimeType: 'image/jpeg' });
  await expect(
    tool('list_devices', {}, { ...actor, id: 'other' }),
  ).rejects.toThrow('Another controller');
});
it('keeps the phone and an open review while hidden, but approves nothing there', async () => {
  const { manager, bridge, tool, pending, review, connect } = await fixture();
  await connect();
  const task = tool('device_snapshot');
  const { id } = await pending();
  await manager.request(1, { action: 'suspend' });
  expect(bridge.close).not.toHaveBeenCalled();
  await expect(
    manager.request(1, { action: 'review', id, allow: true }),
  ).rejects.toThrow('Open Devices');
  expect(manager.state.pending?.id).toBe(id);
  await manager.request(1, { action: 'show' });
  await review();
  await task;
  await manager.request(1, { action: 'suspend' });
  await manager.request(2, { action: 'show' });
  await expect(manager.request(1, { action: 'frame' })).rejects.toThrow(
    'Open Devices',
  );
  const resumed = await manager.request(1, { action: 'show' });
  expect(resumed.connected?.id).toBe(phone.id);
  expect((await manager.request(1, { action: 'frame' })).image).toBe('jpeg');
  expect(bridge.open).toHaveBeenCalledTimes(1);
  await manager.request(1, { action: 'hide' });
  expect(manager.state.connected).toBeUndefined();
});

it('finishes a manual connection started before switching to Chat', async () => {
  const { manager, bridge } = await fixture();
  await manager.request(1, { action: 'scan' });
  let finish!: () => void;
  bridge.open.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const opening = manager.request(1, { action: 'connect', id: phone.id });
  await new Promise<void>((resolve) => setImmediate(resolve));
  await manager.request(1, { action: 'suspend' });
  finish();
  await opening;
  expect((await manager.request(1, { action: 'show' })).connected).toEqual(
    phone,
  );
  expect(bridge.open).toHaveBeenCalledTimes(1);
  expect(bridge.close).not.toHaveBeenCalled();
  manager.hide(1);
});

it('cancels pending actions on manual takeover, hide or revoked consent', async () => {
  for (const action of ['takeover', 'hide', 'configure'] as const) {
    const { manager, bridge, tool, pending, connect } = await fixture();
    await connect();
    const result = expect(
      tool('device_scroll', { deviceDirection: 'up' }),
    ).rejects.toThrow();
    await pending();
    if (action === 'configure') manager.configure(deviceDefaults);
    else await manager.request(1, { action });
    await result;
    expect(bridge.run).not.toHaveBeenCalled();
    expect(manager.state.pending).toBeUndefined();
    if (action !== 'takeover') expect(manager.state.connected).toBeUndefined();
  }
});
it('does not pass raw app links, arbitrary CLI arguments or secrets to the device', async () => {
  const { bridge, tool, connect, snapshot } = await fixture();
  await connect();
  await expect(
    tool('device_open_app', { deviceApp: 'https://example.org' }),
  ).rejects.toThrow();
  const [, field] = await snapshot();
  await expect(
    tool('device_type', { ...field, text: '123456' }),
  ).rejects.toThrow();
  expect(bridge.run).not.toHaveBeenCalled();
  expect(() =>
    phoneControls([{ role: 'SecureTextField', ref: 'e1' }]),
  ).toThrow();
  expect(
    phoneControls([
      { role: 'EditText', ref: 'e2', text: 'personal', label: 'private' },
    ])[0].label,
  ).toBe('');
});
it('ends a session only after scans confirm the phone is gone', async () => {
  const { bridge, manager, connect } = await fixture();
  jest.useFakeTimers({ doNotFake: ['setImmediate'] });
  try {
    await connect();
    bridge.frame.mockRejectedValue(Error('locked'));
    const fail = async () => {
      for (let i = 0; i < 2; i++)
        await expect(manager.request(1, { action: 'frame' })).rejects.toThrow();
    };
    await fail();
    await jest.advanceTimersByTimeAsync(5000);
    expect(manager.state.connected).toBeDefined();
    // One missed or failed scan is not an unplugged phone.
    bridge.list.mockResolvedValueOnce([]);
    await jest.advanceTimersByTimeAsync(12000);
    bridge.list.mockRejectedValueOnce(Error('busy'));
    await jest.advanceTimersByTimeAsync(20000);
    expect(manager.state.connected).toBeDefined();
    bridge.list.mockResolvedValue([]);
    await jest.advanceTimersByTimeAsync(12000);
    expect(manager.state.connected).toBeUndefined();
    expect(bridge.close).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});
it('lists AI work through short gaps, in every window, and stops it from there', async () => {
  const { manager, bridge, tool, connect } = await fixture();
  manager.configure({
    ...prefs,
    external: 'allow',
    inspect: 'allow',
    interact: 'allow',
  });
  await connect();
  jest.useFakeTimers({ doNotFake: ['setImmediate'] });
  try {
    expect(manager.read(1).activity).toBeUndefined();
    await manager.request(1, { action: 'suspend' });
    bridge.stopVideo.mockClear();
    await tool('device_scroll', { deviceDirection: 'down' });
    const activity = {
      who: 'External AI · Client',
      device: phone.name,
      waiting: false,
    };
    expect(manager.read(1).activity).toEqual(activity);
    expect(manager.read(2)).toMatchObject({ activity, phones: [] });
    await jest.advanceTimersByTimeAsync(11000);
    expect(manager.read(1).activity).toBeDefined();
    expect(bridge.stopVideo).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1500);
    expect(manager.read(1).activity).toBeUndefined();
    await jest.advanceTimersByTimeAsync(15000);
    expect(bridge.stopVideo).toHaveBeenCalled();
    await tool('device_scroll', { deviceDirection: 'down' });
    manager.stopAI();
    expect(manager.read(1)).toMatchObject({
      activity: undefined,
      paused: true,
      connected: { id: phone.id },
    });
    await expect(tool('device_snapshot')).rejects.toThrow('paused');
  } finally {
    jest.useRealTimers();
  }
});
describe('device_run', () => {
  const allowed = {
    ...prefs,
    external: 'allow',
    inspect: 'allow',
    interact: 'allow',
  } as const;
  const control = (label: string, role: string, y: number, more = {}) => ({
    ref: '@e' + y,
    label,
    role,
    rect: { x: 0, y, width: 100, height: 20 },
    ...more,
  });
  const screen = (...controls: ReturnType<typeof control>[]) => ({
    ...tree,
    controls,
  });
  it('runs named steps in order and returns the final controls', async () => {
    const { manager, bridge, tool, connect } = await fixture();
    manager.configure(allowed);
    await connect();
    const result = await tool('device_run', {
      deviceSteps: [
        { action: 'tap', label: 'menu' },
        { action: 'type', label: 'Search', text: 'shoes' },
        { action: 'back' },
        { action: 'home' },
      ],
    });
    expect(bridge.run.mock.calls.map((call) => (call as unknown[])[0])).toEqual(
      [['press', '@e1'], ['fill', '@e2', 'shoes'], ['back'], ['home']],
    );
    expect(result).toMatchObject({ completed: true, completedSteps: 4 });
    expect(result.observation).toMatchObject({
      controls: [{ label: 'Menu', at: [8, 6] }, { label: 'Search' }],
    });
  });
  it('scrolls to a label, prefers the pressable match and refuses a tie', async () => {
    const { manager, bridge, tool, connect } = await fixture();
    manager.configure(allowed);
    await connect();
    const top = screen(control('One', 'cell', 100));
    const found = screen(
      control('Logout', 'text', 10),
      control('Logout', 'button', 300),
    );
    bridge.tree.mockImplementation(async () =>
      bridge.run.mock.calls.length ? found : top,
    );
    expect(
      await tool('device_run', {
        deviceSteps: [{ action: 'find', label: 'Logout' }],
      }),
    ).toMatchObject({ completed: true });
    await tool('device_run', {
      deviceSteps: [{ action: 'tap', label: 'Logout' }],
    });
    expect(bridge.run).toHaveBeenLastCalledWith(
      ['press', '@e300'],
      expect.anything(),
    );
    bridge.tree.mockResolvedValue(
      screen(control('Edit', 'button', 100), control('Edit', 'button', 300)),
    );
    const runs = bridge.run.mock.calls.length;
    expect(
      await tool('device_run', {
        deviceSteps: [{ action: 'tap', label: 'Edit' }, { action: 'back' }],
      }),
    ).toMatchObject({
      completed: false,
      completedSteps: 0,
      failedStep: 1,
      error: expect.stringContaining('matches 2 controls'),
    });
    expect(bridge.run).toHaveBeenCalledTimes(runs);
  });
  it('stops at the first problem, a disabled control or a sensitive screen', async () => {
    const { manager, bridge, tool, connect } = await fixture();
    manager.configure(allowed);
    await connect();
    bridge.tree.mockResolvedValue(
      screen(control('Current', 'button', 100, { disabled: true })),
    );
    expect(
      await tool('device_run', {
        deviceSteps: [
          { action: 'scroll', direction: 'down' },
          { action: 'tap', label: 'Current' },
          { action: 'home' },
        ],
      }),
    ).toMatchObject({
      completedSteps: 1,
      failedStep: 2,
      error: expect.stringContaining('disabled'),
    });
    bridge.tree.mockRejectedValue(
      Error('Complete this step directly on your phone.'),
    );
    expect(
      await tool('device_run', {
        deviceSteps: [{ action: 'tap', label: 'Pay' }],
      }),
    ).toMatchObject({
      completedSteps: 0,
      error: expect.stringContaining('directly'),
    });
    expect(bridge.run).toHaveBeenCalledTimes(1);
    // Home reads nothing and leaves the private screen. Back stays manual.
    expect(await tool('device_home')).toMatchObject({ completed: true });
    await expect(tool('device_back')).rejects.toThrow('directly');
  });
  it('waits for a passing banner but never repeats an uncertain tap', async () => {
    const { manager, bridge, tool, connect } = await fixture();
    manager.configure(allowed);
    await connect();
    const steps = { deviceSteps: [{ action: 'tap', label: 'Menu' }] };
    bridge.run.mockRejectedValueOnce(new CoveredControlError('covered'));
    expect(await tool('device_run', steps)).toMatchObject({ completed: true });
    expect(bridge.run).toHaveBeenCalledTimes(2);
    bridge.run.mockClear();
    bridge.run.mockRejectedValueOnce(Error('uncertain'));
    expect(await tool('device_run', steps)).toMatchObject({
      completed: false,
      observation: { controls: expect.any(Array) },
    });
    expect(bridge.run).toHaveBeenCalledTimes(1);
    bridge.run.mockClear();
    bridge.run.mockRejectedValueOnce(new CoveredControlError('covered'));
    expect(
      await tool('device_run', { deviceSteps: [{ action: 'back' }] }),
    ).toMatchObject({ completed: true });
    expect(bridge.run).toHaveBeenCalledTimes(2);
  });
  it('reads a payment control but never presses it', async () => {
    const { manager, bridge, tool, connect } = await fixture();
    manager.configure(allowed);
    await connect();
    bridge.tree.mockResolvedValue(
      screen(
        control('Menu', 'button', 100),
        control('Transfer', 'button', 300, { manual: true }),
      ),
    );
    const { controls } = (await tool('device_snapshot')) as unknown as {
      controls: { deviceRef: string; manual?: boolean }[];
    };
    expect(controls[1].manual).toBe(true);
    const [menu, pay] = controls.map((c) => c.deviceRef);
    for (const [name, args] of [
      ['device_tap', { deviceRef: pay }],
      ['device_long_press', { deviceRef: pay }],
      ['device_drag', { deviceRef: menu, deviceEndRef: pay }],
    ] as const) {
      const fresh = (await tool('device_snapshot')) as unknown as {
        controls: { deviceRef: string }[];
      };
      const ref = (old?: string) =>
        old && fresh.controls[old === menu ? 0 : 1].deviceRef;
      await expect(
        tool(name, {
          deviceRef: ref(args.deviceRef),
          ...('deviceEndRef' in args && {
            deviceEndRef: ref(args.deviceEndRef),
          }),
        }),
      ).rejects.toThrow('Ask the user');
    }
    expect(
      await tool('device_run', {
        deviceSteps: [{ action: 'tap', label: 'Transfer' }],
      }),
    ).toMatchObject({ completed: false, completedSteps: 0 });
    expect(bridge.run).not.toHaveBeenCalled();
  });
  it('asks for each step when review is on and ends on takeover', async () => {
    const { manager, bridge, tool, review, pending, connect } = await fixture();
    await connect();
    const task = expect(
      tool('device_run', {
        deviceSteps: [{ action: 'back' }, { action: 'home' }],
      }),
    ).rejects.toThrow('paused');
    expect((await pending()).detail).toContain('Go back');
    await review();
    expect((await pending()).detail).toContain('Home Screen');
    await manager.request(1, { action: 'takeover' });
    await task;
    expect(bridge.run).toHaveBeenCalledTimes(1);
  });
  it('rejects malformed steps before touching the phone', () => {
    const run = (deviceSteps: unknown) => () =>
      mcpArguments('device_run', { deviceId: '1', deviceSteps });
    expect(run([{ action: 'tap', label: 'Menu' }])).not.toThrow();
    expect(run([])).toThrow('1 to 12');
    expect(run([{ action: 'tap', x: 1 }])).toThrow('needs label');
    expect(run([{ action: 'back', label: 'x' }])).toThrow('does not use');
    expect(run([{ action: 'shell' }])).toThrow('choose');
    expect(run([{ action: 'scroll', direction: 'left' }])).toThrow(
      'up or down',
    );
  });
});
it('lists one entry for a row, wrapper, icon and repeating container', () => {
  const rect = (x: number, y: number, width: number, height: number) => ({
    x,
    y,
    width,
    height,
  });
  const nodes = [
    { role: 'Application', label: 'Tips', rect: rect(0, 0, 400, 800) },
    { role: 'Toolbar', label: 'Toolbar', rect: rect(0, 0, 400, 800) },
    { role: 'NavigationBar', label: 'Edit', rect: rect(0, 40, 400, 60) },
    { role: 'Button', label: 'Edit', rect: rect(300, 50, 60, 40) },
    { role: 'Cell', label: 'Setup', rect: rect(0, 200, 400, 50) },
    { role: 'Other', label: 'Setup', rect: rect(0, 200, 400, 50) },
    { role: 'Button', label: 'Setup', rect: rect(0, 200, 400, 50) },
    { role: 'Image', label: 'Forward', rect: rect(360, 215, 20, 20) },
    { role: 'Cell', label: 'Plain row', rect: rect(0, 300, 400, 50) },
    { role: 'Other', label: 'Plain row', rect: rect(0, 300, 400, 50) },
    { role: 'Button', label: 'Setup', rect: rect(0, 600, 400, 50) },
    { role: 'Button', label: '', rect: rect(0, 700, 40, 40) },
    { role: 'SearchField', placeholder: '', rect: rect(0, 750, 400, 40) },
  ].map((node, i) => ({ ...node, ref: 'e' + (i + 1) }));
  expect(phoneControls(nodes).map((c) => c.role + ' ' + c.label)).toEqual([
    'Application Tips',
    'Button Edit',
    'Button Setup',
    'Cell Plain row',
    'Button Setup',
    'Button ',
    'SearchField ',
  ]);
});
it('omits scroll bars and marks disabled and selected controls', () => {
  expect(
    phoneControls([
      { ref: 'e1', role: 'other', label: 'Vertical scroll bar, 2 pages' },
      { ref: 'e2', role: 'button', label: 'Current', enabled: false },
      { ref: 'e3', role: 'tab', label: 'Home', selected: true },
    ]),
  ).toEqual([
    expect.objectContaining({ ref: '@e2', disabled: true }),
    expect.objectContaining({ ref: '@e3', selected: true }),
  ]);
});
it('publishes only scoped MCP operations and accepts navigation-only links', () => {
  for (const tool of deviceTools) {
    expect(MCP_NAMES).toContain(tool);
    expect(AI_RUN_NESTED_EXCLUDED).toContain(tool);
  }
  expect(aiToolParameters('device_tap').required).toEqual([
    'deviceId',
    'deviceRef',
  ]);
  expect(() => mcpArguments('device_tap', { deviceId: '1', x: 1 })).toThrow();
  expect(
    mcpToolResult(
      'device_screenshot',
      {},
      { data: 'jpeg', mimeType: 'image/jpeg' },
    ).content[0],
  ).toMatchObject({ type: 'image', data: 'jpeg' });
  expect(isDeviceLink('kudium://devices')).toBe(true);
  expect(isDeviceLink('kudium://devices?connect=1')).toBe(false);
});

it('keeps discovery and connection behind separate decisions', async () => {
  const { tool, review, bridge, manager } = await fixture();
  const denied = expect(tool('list_devices')).rejects.toThrow('declined');
  await review(false);
  await denied;
  expect(bridge.list).not.toHaveBeenCalled();
  const list = tool('list_devices');
  await review();
  await list;
  const connect = tool('connect_device');
  expect(bridge.open).not.toHaveBeenCalled();
  await review();
  await connect;
  expect(manager.state.connected).toEqual(phone);
  await tool('disconnect_device');
  expect(bridge.close).toHaveBeenCalledTimes(1);
});
it('cancels an outstanding review on unplug even while the preview is frozen', async () => {
  const { tool, pending, manager, bridge, connect } = await fixture();
  jest.useFakeTimers({ doNotFake: ['setImmediate'] });
  try {
    await connect();
    const result = expect(tool('device_screenshot')).rejects.toThrow();
    await pending();
    bridge.list.mockResolvedValue([]);
    await jest.advanceTimersByTimeAsync(12000);
    await result;
    expect(manager.state.connected).toBeUndefined();
    expect(manager.state.pending).toBeUndefined();
  } finally {
    jest.useRealTimers();
  }
});

it('skips prompts only for the allowed assistant and capabilities and still honors takeover', async () => {
  const { tool, manager, bridge, review } = await fixture();
  manager.configure({
    ...prefs,
    external: 'allow',
    interact: 'allow',
    inspect: 'allow',
  });
  await tool('list_devices');
  await tool('connect_device');
  const snapshot = (await tool('device_snapshot')) as {
    controls: { deviceRef: string }[];
  };
  await tool('device_tap', snapshot.controls[0]);
  expect(bridge.run).toHaveBeenCalledWith(['press', '@e1'], expect.anything());
  const request = tool('device_screenshot');
  await review();
  await request;
  await manager.request(1, { action: 'takeover' });
  await expect(tool('list_devices')).rejects.toThrow(
    /paused.*Resume AI requests/,
  );
  await manager.request(1, { action: 'resume' });
  const internal = tool('list_devices', {}, { ...actor, external: false });
  await review();
  await internal;
  await manager.request(1, { action: 'hide' });
  await expect(tool('list_devices')).rejects.toThrow('Open Devices');
});
it('applies the strictest permission to screenshots and preserves sensitive screen checks', async () => {
  const { manager, bridge, tool, connect, review } = await fixture();
  const allowed = {
    ...prefs,
    external: 'allow',
    screenshots: 'allow',
  } as const;
  manager.configure({ ...allowed, inspect: 'deny' });
  await connect();
  await expect(tool('device_screenshot')).rejects.toThrow('disabled');
  expect(bridge.frame).not.toHaveBeenCalled();
  manager.configure(allowed);
  await connect();
  const ask = tool('device_screenshot');
  await review();
  await ask;
  manager.configure({ ...allowed, inspect: 'allow' });
  await connect();
  await expect(tool('device_screenshot')).resolves.toEqual({
    data: 'jpeg',
    mimeType: 'image/jpeg',
  });
  bridge.tree.mockRejectedValueOnce(
    Error('Complete this step directly on your phone.'),
  );
  await expect(tool('device_screenshot')).rejects.toThrow('directly');
  expect(bridge.frame).toHaveBeenCalledTimes(2);
  await manager.request(1, { action: 'disconnect' });
});

test('device errors distinguish the Mac gate, iPhone settings and signing without exposing output', () => {
  const mac = {
    stdout: JSON.stringify({
      error: {
        message: 'Developer mode is disabled for Apple development tools',
      },
    }),
  };
  expect(deviceCommandError(mac, true).message).toContain('on this Mac');
  expect(deviceCommandError(mac, false).message).not.toContain('on this Mac');
  expect(
    deviceCommandError({ stderr: 'device_developer_mode_disabled' }, true)
      .message,
  ).toContain('on your iPhone');
  expect(
    deviceCommandError(
      { stderr: 'No provisioning profile for private.bundle' },
      true,
    ).message,
  ).toContain('Xcode');
  expect(
    deviceCommandError({ stderr: 'private.bundle' }, true).message,
  ).not.toContain('private.bundle');
  expect(
    deviceCommandError(
      { stdout: 'Runner did not accept connection (xcodebuild exited early)' },
      true,
    ).message,
  ).toContain('automation prompt');
  expect(
    deviceCommandError({ stdout: 'xcodebuild build-for-testing failed' }, true)
      .message,
  ).toContain('Xcode');
  expect(
    deviceCommandError(
      { stderr: 'COMMAND_FAILED target_receiver_unconfirmed' },
      true,
    ).message,
  ).toContain('Nothing was tapped');
  expect(deviceCommandError({ killed: true }, true).message).toContain(
    'timed out',
  );
});
test('setup accepts only built-in command identifiers', () => {
  for (const input of [
    '__proto__',
    'constructor',
    'helper; echo unexpected',
    ['helper'],
  ])
    expect(() => setupScript(input as 'helper')).toThrow(
      'Unknown setup command',
    );
});
(process.platform === 'darwin' ? test : test.skip)(
  'Terminal waits for Return before running the displayed command',
  () => {
    for (const command of ['developerTools', 'helper'] as const) {
      const script = setupScript(command);
      expect(script).toContain(setupCommands[command] + ' || exit 1');
      for (const input of ['', '\n']) {
        const dir = mkdtempSync(join(tmpdir(), 'device-script-'));
        try {
          const file = join(dir, 'Device Setup.command');
          writeFileSync(
            file,
            script.replace(
              setupCommands[command] + ' || exit 1',
              'echo EXECUTED',
            ),
          );
          const result = spawnSync('/bin/bash', [file], {
            input,
            encoding: 'utf8',
          });
          expect(result.stdout).toContain(setupCommands[command]);
          expect(result.stdout.includes('EXECUTED')).toBe(!!input);
          expect(result.status).toBe(input ? 0 : 1);
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      }
    }
  },
);

test('only runner signing identifiers are forwarded from local configuration', () => {
  const input = {
    teamId: 'ABCD123456',
    bundleId: 'com.example.runner',
    PATH: '/tmp',
  };
  expect(runnerSigning(input)).toEqual({
    AGENT_DEVICE_IOS_TEAM_ID: input.teamId,
    AGENT_DEVICE_IOS_BUNDLE_ID: input.bundleId,
  });
  expect(() =>
    runnerSigning({ ...input, bundleId: '$(OTHER_SETTING)' }),
  ).toThrow('bundleId');
  expect(() => runnerSigning({ ...input, teamId: 'bad' })).toThrow('teamId');
});

it('prioritizes manual controls over one slow preview without dropping the phone', async () => {
  const { manager, bridge, connect } = await fixture();
  await connect();
  bridge.frame.mockImplementationOnce(
    (signal) =>
      new Promise<string>((_, reject) =>
        signal.addEventListener('abort', () => reject(Error('cancelled')), {
          once: true,
        }),
      ),
  );
  const frame = manager.request(1, { action: 'frame' });
  await new Promise((resolve) => setImmediate(resolve));
  expect((await manager.request(1, { action: 'frame' })).image).toBeUndefined();
  await manager.request(1, { action: 'tap', x: 0.4, y: 0.6 });
  expect((await frame).image).toBeUndefined();
  expect(bridge.tap).toHaveBeenCalledTimes(1);
  expect((await manager.request(1, { action: 'frame' })).image).toBe('jpeg');
  expect(bridge.close).not.toHaveBeenCalled();
  await manager.disconnect();
});
it('reuses a warm viewport only when the first frame confirms its aspect ratio', async () => {
  for (const rotated of [false, true]) {
    const geometry = new PhoneGeometry();
    const read = jest.fn(async () => ({ width: 400, height: 800 }));
    await geometry.viewport(read);
    geometry.frame(
      rotated ? { width: 1600, height: 800 } : { width: 800, height: 1600 },
    );
    if (rotated) read.mockResolvedValue({ width: 800, height: 400 });
    expect((await geometry.viewport(read)).width).toBe(rotated ? 800 : 400);
    expect(read).toHaveBeenCalledTimes(rotated ? 2 : 1);
  }
});

it('reuses only matching frame geometry and refreshes on rotation or resolution changes', async () => {
  const geometry = new PhoneGeometry();
  const read = jest.fn(async () => ({ width: 400, height: 800 }));
  geometry.frame({ width: 1200, height: 2400 });
  await geometry.viewport(read);
  geometry.frame({ width: 1200, height: 2400 });
  await geometry.viewport(read);
  expect(read).toHaveBeenCalledTimes(1);
  geometry.frame({ width: 2400, height: 1200 });
  read.mockResolvedValue({ width: 800, height: 400 });
  expect((await geometry.viewport(read)).width).toBe(800);
  geometry.frame({ width: 1800, height: 1200 });
  await geometry.viewport(read);
  await geometry.viewport(read);
  expect(read).toHaveBeenCalledTimes(4);
});

it('starts warming a manually connected iPhone before preview and aborts on disconnect', async () => {
  const { bridge, manager, connect } = await fixture(true, 'ios');
  await connect();
  expect(bridge.prepareControls).toHaveBeenCalledTimes(1);
  await manager.request(1, { action: 'frame' });
  await manager.request(1, { action: 'frame' });
  expect(bridge.prepareControls).toHaveBeenCalledTimes(1);
  await manager.disconnect();
  expect(bridge.prepareControls.mock.calls[0][0].aborted).toBe(true);
});

it('decodes fragmented and coalesced USB video frames and bounds allocation', () => {
  const packet = Buffer.alloc(15);
  packet.writeUInt32BE(3);
  packet.writeUInt32BE(1320, 4);
  packet.writeUInt32BE(2868, 8);
  packet.write('jpg', 12);
  const decoder = new VideoFrames();
  const emit = jest.fn();
  decoder.push(packet.subarray(0, 5), emit);
  decoder.push(packet.subarray(5, 13), emit);
  expect(emit).not.toHaveBeenCalled();
  decoder.push(Buffer.concat([packet.subarray(13), packet]), emit);
  expect(emit).toHaveBeenCalledTimes(2);
  expect(emit.mock.calls[1][0]).toEqual({
    width: 1320,
    height: 2868,
    bytes: Buffer.from('jpg'),
  });
  packet.writeUInt32BE(0xffffffff);
  expect(() => decoder.push(packet, emit)).toThrow('Invalid USB video frame');
});
it('live preview continues during an outstanding manual gesture and stops for still capture', async () => {
  const { bridge, manager, connect } = await fixture(true, 'ios');
  await connect();
  bridge.videoFrame.mockImplementation(async () => new ArrayBuffer(8));
  let release!: () => void;
  bridge.scroll.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const scroll = manager.request(1, { action: 'scroll', direction: 'up' });
  await new Promise((resolve) => setImmediate(resolve));
  try {
    const frame = await manager.request(1, { action: 'frame' });
    expect(frame.streaming).toBe(true);
    expect(frame.frame?.byteLength).toBe(8);
    expect(bridge.frame).not.toHaveBeenCalled();
  } finally {
    release();
    await scroll;
  }
  const capture = await manager.request(1, { action: 'capture' });
  expect(capture.image).toBe('jpeg');
  expect(bridge.stopVideo).toHaveBeenCalled();
  await manager.disconnect();
});
it('does not send an outstanding USB frame after hiding the panel', async () => {
  const { bridge, manager, connect } = await fixture(true, 'ios');
  await connect();
  let release!: (value: ArrayBuffer) => void;
  bridge.videoFrame.mockImplementation(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const frame = manager.request(1, { action: 'frame' });
  manager.hide(1);
  release(new ArrayBuffer(2));
  expect((await frame).frame).toBeUndefined();
  expect(bridge.stopVideo).toHaveBeenCalled();
});
it('does not start USB video for Android', async () => {
  const { bridge, manager, connect } = await fixture();
  await connect();
  expect((await manager.request(1, { action: 'frame' })).image).toBe('jpeg');
  expect(bridge.videoFrame).not.toHaveBeenCalled();
  await manager.disconnect();
});

it('passes normalized manual swipes to the phone and refuses invalid coordinates', async () => {
  const { manager, bridge, connect } = await fixture(true, 'ios');
  await connect();
  const swipe = {
    action: 'swipe' as const,
    x: 0.25,
    y: 0.75,
    endX: 0.18,
    endY: 0.2,
  };
  await manager.request(1, swipe);
  expect(bridge.swipe).toHaveBeenCalledWith(
    0.25,
    0.75,
    0.18,
    0.2,
    expect.any(AbortSignal),
  );
  for (const invalid of [
    { x: -0.1 },
    { endY: 1 },
    { y: NaN },
    { endX: Infinity },
    { endX: 0.25, endY: 0.75 },
  ])
    await expect(manager.request(1, { ...swipe, ...invalid })).rejects.toThrow(
      'Unsupported',
    );
  expect(bridge.swipe).toHaveBeenCalledTimes(1);
  expect(bridge.tap).not.toHaveBeenCalled();
  await manager.disconnect();
});

it('keeps swipes inside the helper border without shifting taps', () => {
  const viewport = { width: 440, height: 956 };
  expect(phonePoint(viewport, 0, 0, true)).toEqual({ x: 1, y: 1 });
  expect(phonePoint(viewport, 0.999999, 0.999999, true)).toEqual({
    x: 439,
    y: 955,
  });
  expect(phonePoint(viewport, 0, 0, false)).toEqual({ x: 0, y: 0 });
});
it('distinguishes a rejected gesture from a USB failure without disclosing coordinates', () => {
  for (const stderr of [
    'INVALID_ARGS GESTURE_TRAJECTORY_OUT_OF_BOUNDS',
    'Gesture point (115, 649) is outside the usable area of the 307x667 viewport at (337, 134)',
  ]) {
    const error = deviceCommandError({ stderr }, true);
    expect(error.message).toContain('active window');
    expect(error.message).not.toMatch(/USB|115|649/);
  }
});

it('routes manual iPhone system gestures to SpringBoard instead of a scaled app card', async () => {
  const { manager, bridge, connect } = await fixture(true, 'ios');
  await connect();
  await manager.request(1, { action: 'app-switcher' });
  expect(bridge.run).toHaveBeenNthCalledWith(
    1,
    ['open', 'com.apple.springboard'],
    expect.any(AbortSignal),
  );
  expect(bridge.run).toHaveBeenNthCalledWith(
    2,
    ['app-switcher'],
    expect.any(AbortSignal),
  );
  await manager.request(1, { action: 'home' });
  expect(bridge.run).toHaveBeenNthCalledWith(
    3,
    ['home'],
    expect.any(AbortSignal),
  );
  expect(bridge.run).toHaveBeenNthCalledWith(
    4,
    ['open', 'com.apple.springboard'],
    expect.any(AbortSignal),
  );
  await manager.disconnect();
});
it('offers only the extra controls that the connected device supports', async () => {
  const physical = controlsFor({ ...phone, platform: 'ios', kind: 'device' });
  expect(physical).toEqual([
    'relaunch',
    'portrait',
    'landscape',
    'appearance',
    'volume-up',
    'volume-down',
    'action-button',
  ]);
  const simulator = controlsFor({
    ...phone,
    platform: 'ios',
    kind: 'simulator',
  });
  expect(simulator).toEqual(expect.arrayContaining(['shake', 'lock']));
  expect(simulator).not.toContain('volume-up');
  const { manager, bridge, connect } = await fixture(true, 'ios');
  await connect();
  bridge.run.mockClear();
  await manager.request(1, { action: 'control', control: 'landscape' });
  expect(bridge.run).toHaveBeenCalledWith(
    ['control', 'landscape'],
    expect.any(AbortSignal),
  );
  await expect(
    manager.request(1, { action: 'control', control: 'shake' }),
  ).rejects.toThrow('Unsupported');
  expect(bridge.run).toHaveBeenCalledTimes(1);
  await manager.disconnect();
});
it('opens only complete, safe links', async () => {
  const { manager, bridge, connect } = await fixture(true, 'ios');
  await connect();
  bridge.run.mockClear();
  for (const url of [
    'example.com',
    'javascript:alert(1)',
    'file:///etc/hosts',
    'https://example.com/a b',
    "https://example.com/'x",
    'https://example.com/' + 'a'.repeat(2048),
  ])
    await expect(
      manager.request(1, { action: 'open-link', url }),
    ).rejects.toThrow('full link');
  expect(bridge.run).not.toHaveBeenCalled();
  for (const url of ['https://example.com/a?b=1&c=2#d', 'myapp://orders/42']) {
    await manager.request(1, { action: 'open-link', url });
    expect(bridge.run).toHaveBeenLastCalledWith(
      ['open-link', url],
      expect.any(AbortSignal),
    );
  }
  await manager.disconnect();
});
it('keeps Android system actions on the selected device', async () => {
  const { manager, bridge, connect } = await fixture();
  await connect();
  await manager.request(1, { action: 'app-switcher' });
  expect(bridge.run).toHaveBeenCalledTimes(1);
  expect(bridge.run).toHaveBeenCalledWith(
    ['app-switcher'],
    expect.any(AbortSignal),
  );
  await manager.disconnect();
});

it('limits manual keyboard input to the visible owner and current phone', async () => {
  const { manager, bridge, connect } = await fixture(true, 'ios');
  await connect();
  const type = {
    action: 'keyboard' as const,
    phoneId: phone.id,
    input: { text: 'wifi' },
  };
  await manager.request(1, type);
  expect(bridge.keyboard).toHaveBeenCalledWith(
    { text: 'wifi' },
    expect.any(AbortSignal),
  );
  await expect(manager.request(2, type)).rejects.toThrow();
  await expect(
    manager.request(1, { ...type, phoneId: 'different' }),
  ).rejects.toThrow();
  for (const text of ['', 'line\nbreak', 'a'.repeat(1025)])
    await expect(
      manager.request(1, { ...type, input: { text } }),
    ).rejects.toThrow();
  await manager.disconnect();
  await expect(manager.request(1, type)).rejects.toThrow();
  expect(bridge.keyboard).toHaveBeenCalledTimes(1);
});

it('never sends a delete character or guesses a keyboard coordinate for already sent text', async () => {
  const { manager, connect, bridge } = await fixture(true, 'ios');
  await connect();
  await expect(
    manager.request(1, {
      action: 'keyboard',
      phoneId: phone.id,
      input: { key: 'backspace' as 'enter' },
    }),
  ).rejects.toThrow('on-screen keyboard');
  expect(bridge.keyboard).not.toHaveBeenCalled();
  expect(bridge.tap).not.toHaveBeenCalled();
  await manager.disconnect();
});

it('keeps stable opaque IDs across discovery and isolates physical and virtual targets', () => {
  const ios = {
    kind: 'simulator',
    platform: 'ios',
    target: 'mobile',
    booted: true,
    ios: { udid: 'ios-test' },
  };
  const android = {
    kind: 'emulator',
    platform: 'android',
    target: 'mobile',
    identifiers: { serial: 'emulator-5554' },
  };
  const targets = mobileTargets([
    ios,
    android,
    { ...ios, kind: 'device' },
    ios,
    { ...ios, booted: false, ios: { udid: 'offline' } },
    { ...android, booted: false, id: 'off' },
    { ...ios, kind: 'emulator' },
    { ...android, target: 'tv' },
  ]);
  expect(targets.map((t) => t.kind)).toEqual([
    'simulator',
    'emulator',
    'device',
    'simulator',
    'emulator',
  ]);
  expect(targets.filter((t) => t.stopped)).toHaveLength(2);
  expect(new Set(targets.map((t) => t.id)).size).toBe(5);
  expect(mobileTargets([android, ios], targets).map((t) => t.id)).toEqual([
    targets[1].id,
    targets[0].id,
  ]);
});
it('uses only freshly observed controls for gestures, then returns a new view to an allowed assistant', async () => {
  const { manager, bridge, tool, connect } = await fixture();
  manager.configure({
    ...prefs,
    external: 'allow',
    inspect: 'allow',
    interact: 'allow',
  });
  await connect();
  type View = { controls: { deviceRef: string }[] };
  let view = (await tool('device_snapshot')) as View;
  for (const [name, cmd] of [
    ['device_swipe', ['swipe', '30', '50', '120', '320']],
    [
      'device_drag',
      ['gesture', 'pan', '30', '50', '90', '270', '450', '--hold-ms', '800'],
    ],
    ['device_long_press', ['longpress', '@e1', '800']],
  ] as const) {
    const args = {
      deviceId: phone.id,
      deviceRef: view.controls[0].deviceRef,
      ...(name === 'device_long_press'
        ? {}
        : { deviceEndRef: view.controls[1].deviceRef }),
    };
    expect(mcpArguments(name, args)).toMatchObject({ name, args });
    const result = (await tool(name, args)) as {
      completed: boolean;
      observation: View;
    };
    expect(result.completed).toBe(true);
    expect(bridge.run).toHaveBeenLastCalledWith(cmd, expect.anything());
    expect(result.observation.controls[0].deviceRef).not.toBe(args.deviceRef);
    view = result.observation;
  }
  const [from, end] = view.controls;
  await expect(
    tool('device_drag', { ...from, deviceEndRef: 'old' + end.deviceRef }),
  ).rejects.toThrow('distinct controls');
  expect(bridge.run).toHaveBeenCalledTimes(3);
  await manager.disconnect();
});
it('does not attach controls without inspection consent or replay a completed action when the next screen is private', async () => {
  const { manager, bridge, tool, connect } = await fixture();
  for (const inspect of ['ask', 'deny', 'allow'] as const) {
    manager.configure({
      ...prefs,
      external: 'allow',
      inspect,
      interact: 'allow',
    });
    await connect();
    if (inspect === 'allow')
      bridge.tree.mockRejectedValueOnce(Error('sensitive'));
    const result = await tool('device_open_app', { deviceApp: 'example.test' });
    expect(result).toMatchObject({ completed: true });
    expect(result).not.toHaveProperty('observation');
    if (inspect === 'allow')
      expect(result).toMatchObject({ observationUnavailable: true });
    else expect(bridge.tree).not.toHaveBeenCalled();
    await manager.disconnect();
  }
  expect(bridge.run).toHaveBeenCalledTimes(3);
});
it('continues showing local frames during an AI gesture and revokes the controller immediately on takeover', async () => {
  const { manager, bridge, tool, connect } = await fixture();
  manager.configure({
    ...prefs,
    external: 'allow',
    inspect: 'allow',
    interact: 'allow',
  });
  await connect();
  const view = (await tool('device_snapshot')) as {
    controls: { deviceRef: string }[];
  };
  let start!: () => void;
  const started = new Promise<void>((resolve) => {
    start = resolve;
  });
  (bridge.run as jest.Mock).mockImplementationOnce(
    (_args: string[], signal: AbortSignal) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(Error('stopped')), {
          once: true,
        });
        start();
      }),
  );
  const action = expect(
    tool('device_long_press', view.controls[0]),
  ).rejects.toThrow(/paused.*Resume AI requests/);
  await started;
  expect((await manager.request(1, { action: 'frame' })).image).toBe('jpeg');
  await manager.request(1, { action: 'takeover' });
  await action;
  expect(manager.state.paused).toBe(true);
  expect(manager.state.controller).toBeUndefined();
  await expect(tool('device_snapshot')).rejects.toThrow(
    /paused.*Resume AI requests/,
  );
  await manager.disconnect();
});
it('revalidates both endpoints after approval without leaking controls on a changed screen', async () => {
  const { manager, bridge, connect, snapshot, review, tool, pending } =
    await fixture();
  await connect();
  const [from, to] = await snapshot();
  const task = expect(
    tool('device_swipe', { ...from, deviceEndRef: to.deviceRef }),
  ).rejects.toThrow('Screen changed');
  expect((await pending()).detail).toContain(
    'Swipe from button Menu to textfield Search',
  );
  bridge.tree.mockResolvedValueOnce({
    ...tree,
    viewport: { width: 800, height: 400 },
  });
  await review();
  await task;
  expect(bridge.run).not.toHaveBeenCalled();
  await manager.disconnect();
});
it.each(['ios', 'android'] as const)(
  'streams a virtual %s device without warming a physical runner',
  async (platform) => {
    const { manager, bridge, connect } = await fixture(true, platform);
    bridge.list.mockResolvedValue([
      {
        ...phone,
        platform,
        ...{ kind: platform === 'ios' ? 'simulator' : 'emulator' },
      },
    ]);
    await connect();
    await manager.request(1, { action: 'frame' });
    expect(bridge.prepareControls).not.toHaveBeenCalled();
    expect(bridge.videoFrame).toHaveBeenCalled();
    bridge.videoFrame.mockImplementation(async () => new ArrayBuffer(8));
    expect(await manager.request(1, { action: 'frame' })).toMatchObject({
      frame: new ArrayBuffer(8),
      streaming: true,
    });
    expect(bridge.frame).toHaveBeenCalledTimes(1);
    await manager.disconnect();
  },
);

it('matches remembered devices across scans without relying on ephemeral IDs or emulator ports', () => {
  const emulator = {
    ...phone,
    kind: 'emulator' as const,
    serial: 'emulator-5554',
  };
  expect(deviceChoiceKey(emulator)).toEqual(
    deviceChoiceKey({ ...emulator, id: 'fresh', serial: 'emulator-5556' }),
  );
  expect(deviceChoiceKey(emulator)).not.toEqual(
    deviceChoiceKey({ ...emulator, name: 'Other' }),
  );
  const real = { ...emulator, kind: 'device' as const };
  expect(deviceChoiceKey(real)).not.toEqual(
    deviceChoiceKey({ ...real, serial: 'other-device' }),
  );
  expect(deviceChoiceKey(real)).not.toContain(real.serial);
});
it('bounds fragmented Android gRPC frames and validates the embedded image', () => {
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
  const data = Buffer.concat([
    Buffer.from([10, 2, 24, 1, 16, 1, 34, png.length]),
    png,
  ]);
  const wire = Buffer.concat([Buffer.from([0, 0, 0, 0, data.length]), data]);
  const decoder = new EmulatorFrames();
  const receive = jest.fn();
  for (const part of [
    wire.subarray(0, 3),
    wire.subarray(3, 9),
    Buffer.concat([wire.subarray(9), wire]),
  ])
    decoder.push(part, receive);
  expect(receive).toHaveBeenCalledTimes(2);
  expect(receive.mock.calls[0][0]).toEqual({ width: 1, height: 1, bytes: png });
  expect(() =>
    decoder.push(Buffer.from([0, 255, 255, 255, 255]), receive),
  ).toThrow('packet');
  expect(() =>
    new EmulatorFrames().push(Buffer.from([0, 0, 0, 0, 3, 34, 33, 1]), receive),
  ).toThrow('image');
});

it('binds Android display notifications to the negotiated RGBA surface and size', () => {
  const region = Buffer.from('/test');
  function message(width: number[], height: number[], mode = 1) {
    const transport = [8, mode, 18, region.length, ...region];
    const format = [
      8,
      1,
      24,
      ...width,
      32,
      ...height,
      50,
      transport.length,
      ...transport,
    ];
    return Buffer.from([10, format.length, ...format]);
  }
  const portrait = message([255, 3], [184, 8]);
  const landscape = message([184, 8], [255, 3]);
  expect(surfaceSize(portrait, '/test')).toEqual({ width: 511, height: 1080 });
  expect(surfaceSize(landscape, '/test')).toEqual({ width: 1080, height: 511 });
  expect(surfaceSize(portrait, '/other')).toBeUndefined();
  expect(surfaceSize(message([185, 8], [1]), '/test')).toBeUndefined();
  expect(surfaceSize(message([0], [1]), '/test')).toBeUndefined();
  expect(surfaceSize(message([1], [1], 0), '/test')).toBeUndefined();
  expect(() => surfaceSize(portrait.subarray(0, -1), '/test')).toThrow();
  const packets = new EmulatorPackets(4096);
  expect(() => packets.push(Buffer.from([0, 0, 0, 16, 1]), jest.fn())).toThrow(
    'packet',
  );
});

it('starts only a freshly matched stopped virtual device without connecting or exposing it to an assistant', async () => {
  const { bridge, manager, tool } = await fixture();
  const stopped = { ...phone, kind: 'emulator' as const, stopped: true };
  const running = { ...stopped, id: 'new-id', stopped: false };
  bridge.list.mockResolvedValue([stopped]);
  manager.configure({ ...prefs, internal: 'allow', external: 'allow' });
  const visible = await tool('list_devices', {});
  expect(visible).toMatchObject({ devices: [] });
  await expect(
    manager.request(1, { action: 'connect', id: stopped.id }),
  ).rejects.toThrow();
  bridge.power.mockImplementationOnce(async () => {
    bridge.list.mockResolvedValue([running]);
  });
  const ready = await manager.request(1, { action: 'boot', id: stopped.id });
  expect(ready.phones).toEqual([running]);
  expect(bridge.open).not.toHaveBeenCalled();
  expect(bridge.power).toHaveBeenCalledWith(
    stopped.id,
    true,
    expect.anything(),
  );
  await manager.request(1, { action: 'shutdown', ids: [running.id] });
  expect(bridge.power).toHaveBeenCalledWith(
    running.id,
    false,
    expect.anything(),
  );
  await manager.disconnect();
});
it('rejects physical devices, duplicate IDs and changed emulator targets before shutdown', async () => {
  const { manager, bridge } = await fixture();
  await manager.request(1, { action: 'scan' });
  const stop = (...ids: string[]) =>
    manager.request(1, { action: 'shutdown', ids });
  await expect(stop(phone.id)).rejects.toThrow();
  const running = { ...phone, kind: 'emulator' as const };
  bridge.list.mockResolvedValue([running]);
  await manager.request(1, { action: 'scan' });
  await expect(stop(phone.id, phone.id)).rejects.toThrow();
  bridge.list.mockResolvedValue([{ ...running, id: 'other' }]);
  await expect(stop(phone.id)).rejects.toThrow('status changed');
  expect(bridge.power).not.toHaveBeenCalled();
  await manager.disconnect();
});
it('coalesces queued live images and releases the display on detach', () => {
  const { DeviceFrames } = require('../components/UI/DeviceFrames');
  const sink = new DeviceFrames();
  const display = { src: '' };
  sink.attach(display);
  sink.show('first');
  sink.show('stale');
  sink.show('newest');
  expect(display.src).toContain('first');
  sink.decoded();
  expect(display.src).toContain('newest');
  sink.show('pending');
  sink.attach(null);
  sink.decoded();
  sink.show('later');
  expect(display.src).toContain('newest');
});

it('remembers only explicit app and action approvals until takeover', async () => {
  const { manager, bridge, tool, connect, pending, review } = await fixture();
  await connect();
  const remember = async () => {
    const prompt = await pending();
    expect(prompt.rememberLabel).toContain(tree.app);
    await manager.request(1, {
      action: 'review',
      id: prompt.id,
      allow: true,
      remember: true,
    });
  };
  const first = tool('device_snapshot');
  await remember();
  await first;
  const view = (await tool('device_snapshot')) as {
    controls: { deviceRef: string }[];
  };
  const tap = tool('device_tap', view.controls[0]);
  await remember();
  await tap;
  const second = (await tool('device_snapshot')) as typeof view;
  bridge.tree.mockClear();
  await tool('device_tap', second.controls[0]);
  expect(bridge.tree).toHaveBeenCalledTimes(1);
  expect(bridge.stopVideo).not.toHaveBeenCalled();
  const shot = tool('device_screenshot');
  expect((await pending()).rememberLabel).toBeUndefined();
  await review();
  await shot;
  bridge.tree.mockResolvedValueOnce({ ...tree, app: 'org.other.app' });
  const other = tool('device_snapshot');
  expect((await pending()).rememberLabel).toContain('org.other.app');
  await review();
  await other;
  await manager.request(1, { action: 'takeover' });
  await manager.request(1, { action: 'resume' });
  const again = tool('device_snapshot');
  await review();
  await again;
  await manager.disconnect();
});

it('prepares a USB iPhone once when live video wins the first frame race', async () => {
  const { bridge, manager, connect } = await fixture(true, 'ios');
  await connect();
  bridge.videoFrame.mockImplementation(async () => new ArrayBuffer(10));
  for (let i = 0; i < 2; i++)
    expect((await manager.request(1, { action: 'frame' })).streaming).toBe(
      true,
    );
  expect(bridge.prepareControls).toHaveBeenCalledTimes(1);
  expect(bridge.frame).not.toHaveBeenCalled();
  await manager.disconnect();
  expect(bridge.prepareControls.mock.calls[0][0].aborted).toBe(true);
});
it('shares an in-progress viewport measurement until rotation', async () => {
  const geometry = new PhoneGeometry();
  geometry.frame({ width: 1080, height: 2400 });
  const measure = jest.fn(async () => ({ width: 360, height: 800 }));
  const warm = geometry.viewport(measure);
  const tap = geometry.viewport(measure);
  expect(measure).toHaveBeenCalledTimes(1);
  geometry.frame({ width: 2400, height: 1080 });
  const rotated = geometry.viewport(async () => ({ width: 800, height: 360 }));
  expect(await warm).toEqual(await tap);
  expect((await rotated).width).toEqual(800);
  expect((await geometry.viewport(measure)).width).toEqual(800);
});

it('explains a pause during approval and blocks both assistants until resume', async () => {
  const { manager, bridge, connect, pending, tool, review } = await fixture();
  await connect();
  const paused = /AI control is paused.*Resume AI requests.*Devices/;
  const result = expect(tool('device_snapshot')).rejects.toThrow(paused);
  await pending();
  await manager.request(1, { action: 'pause' });
  await result;
  for (const external of [true, false]) {
    await expect(
      tool('list_devices', {}, { ...actor, external }),
    ).rejects.toThrow(paused);
  }
  expect(bridge.list).toHaveBeenCalledTimes(1);
  expect(manager.state.pending).toBeUndefined();
  await manager.request(1, { action: 'resume' });
  const next = tool('device_snapshot');
  await review();
  await next;
});

it('keeps both previews active, switches without reconnecting and preserves pause', async () => {
  const { manager, bridge, connect, tool } = await fixture();
  const second = (await fixture()).bridge;
  bridge.fork.mockReturnValue(second);
  const other = { ...phone, id: 'other', platform: 'ios' as const };
  bridge.list.mockResolvedValue([phone, other]);
  second.list.mockResolvedValue([phone, other]);
  await connect();
  await manager.request(1, { action: 'pause' });
  const request = { action: 'switch' as const, fromId: phone.id, id: other.id };
  const state = await manager.request(1, request);
  expect(state.connected).toEqual(other);
  expect(state.background).toEqual([phone]);
  await manager.request(1, { action: 'suspend' });
  // Only the focused preview stays warm for a quick return.
  expect(bridge.stopVideo).toHaveBeenCalled();
  expect(second.stopVideo).not.toHaveBeenCalled();
  const restored = await manager.request(1, { action: 'show' });
  expect(restored.connected).toEqual(other);
  expect(restored.background).toEqual([phone]);
  expect(second.prepareControls).toHaveBeenCalledTimes(1);
  expect(bridge.close).not.toHaveBeenCalled();
  await expect(tool('list_devices')).rejects.toThrow('paused');
  await expect(manager.request(1, request)).rejects.toThrow(
    'another available device',
  );
  await expect(
    manager.request(1, { action: 'tap', focusedId: phone.id, x: 0.1, y: 0.3 }),
  ).rejects.toThrow('changed');
  expect(second.tap).not.toHaveBeenCalled();
  bridge.videoFrame.mockReturnValue(Promise.resolve(new ArrayBuffer(15)));
  second.videoFrame.mockReturnValue(Promise.resolve(new ArrayBuffer(23)));
  const [bg, fg] = await Promise.all([
    manager.request(1, { action: 'session-frame', id: phone.id }),
    manager.request(1, { action: 'frame' }),
  ]);
  expect(bg.frame?.byteLength).toBe(15);
  expect(fg.frame?.byteLength).toBe(23);
  const again = await manager.request(1, {
    action: 'switch',
    fromId: other.id,
    id: phone.id,
  });
  expect(again.background).toEqual([other]);
  expect(bridge.open).toHaveBeenCalledTimes(1);
  expect(second.open).toHaveBeenCalledTimes(1);
  expect(bridge.list).toHaveBeenCalledTimes(1);
  const remaining = await manager.request(1, { action: 'disconnect' });
  expect(remaining.connected).toEqual(other);
  expect(remaining.background).toEqual([]);
  await manager.disconnect();
  expect(bridge.close).toHaveBeenCalledTimes(1);
  expect(second.close).toHaveBeenCalledTimes(1);
});

it('keeps the existing connection when a same-name replacement appears', async () => {
  const { manager, bridge, connect } = await fixture();
  const second = (await fixture()).bridge;
  bridge.fork.mockReturnValue(second);
  const other = { ...phone, id: 'other' };
  bridge.list.mockResolvedValue([phone, other]);
  second.list.mockResolvedValue([phone, { ...other, id: 'replacement' }]);
  await connect();
  await expect(
    manager.request(1, { action: 'switch', fromId: phone.id, id: other.id }),
  ).rejects.toThrow('Refresh');
  expect(second.open).not.toHaveBeenCalled();
  expect(second.close).toHaveBeenCalledTimes(1);
  expect(manager.state.connected).toEqual(phone);
  await manager.disconnect();
});

it('closes every device on hide even while another session is starting', async () => {
  const { manager, bridge, connect } = await fixture();
  const second = (await fixture()).bridge;
  const third = (await fixture()).bridge;
  bridge.fork.mockReturnValue(second);
  second.fork.mockReturnValue(third);
  const phones = [phone, { ...phone, id: '2' }, { ...phone, id: '3' }];
  for (const b of [bridge, second, third]) b.list.mockResolvedValue(phones);
  await connect();
  await manager.request(1, { action: 'switch', fromId: phone.id, id: '2' });
  third.open.mockImplementation(async () => {
    manager.hide(1);
  });
  await expect(
    manager.request(1, { action: 'switch', fromId: '2', id: '3' }),
  ).rejects.toThrow();
  await new Promise<void>((resolve) => setImmediate(resolve));
  for (const b of [bridge, second, third])
    expect(b.close).toHaveBeenCalledTimes(1);
  expect(manager.state.connected).toBeUndefined();
});

it('delivers pause guidance as text even for a screenshot request', async () => {
  const { manager, connect, tool, bridge } = await fixture();
  await connect();
  await manager.request(1, { action: 'pause' });
  const result = await tool('device_screenshot').catch((err: unknown) => {
    if (!(err instanceof DevicePausedError)) throw err;
    return err.result();
  });
  const reply = mcpToolResult('device_screenshot', {}, result);
  expect(reply.content).toEqual([
    { type: 'text', text: JSON.stringify(result) },
  ]);
  expect(result).toMatchObject({
    paused: true,
    reason: 'device_control_paused',
    message: expect.stringContaining('Resume AI requests'),
  });
  expect(bridge.frame).not.toHaveBeenCalled();
  await manager.disconnect();
});

it('releases live touch on takeover and refuses stale input', async () => {
  const { manager, bridge, connect, tool } = await fixture();
  await connect();
  const begin = {
    action: 'touch' as const,
    phase: 'begin' as const,
    focusedId: phone.id,
    x: 0.3,
    y: 0.5,
  };
  await manager.request(1, begin);
  await manager.request(1, { ...begin, phase: 'move', x: 0.4 });
  await expect(tool('device_snapshot')).rejects.toThrow('Another controller');
  await manager.request(1, { action: 'takeover' });
  expect(bridge.touch.mock.calls).toEqual([
    ['begin', 0.3, 0.5],
    ['move', 0.4, 0.5],
    ['end', 0.4, 0.5],
  ]);
  await expect(
    manager.request(1, { ...begin, phase: 'move' }),
  ).rejects.toThrow();
  await manager.disconnect();
});
it('starts a stopped emulator while the original session remains active', async () => {
  const { manager, bridge, connect } = await fixture();
  const launcher = (await fixture()).bridge;
  bridge.fork.mockReturnValue(launcher);
  const stopped = {
    ...phone,
    kind: 'emulator' as const,
    id: 'stopped',
    stopped: true,
  };
  bridge.list
    .mockResolvedValueOnce([phone, stopped])
    .mockResolvedValue([phone, { ...stopped, stopped: false, id: 'running' }]);
  launcher.list.mockResolvedValue([phone, stopped]);
  await connect();
  const reply = await manager.request(1, { action: 'boot', id: 'stopped' });
  expect(reply.connected).toEqual(phone);
  expect(reply.phones[1].id).toBe('running');
  expect(bridge.close).not.toHaveBeenCalled();
  expect(launcher.power).toHaveBeenCalledTimes(1);
  expect(launcher.close).toHaveBeenCalledTimes(1);
  await manager.disconnect();
});

it('shows a fresh iPhone screenshot while a manual swipe is still running', async () => {
  const { manager, bridge, connect } = await fixture(true, 'ios');
  const previewFrame = jest.fn(async () => new ArrayBuffer(11));
  Object.assign(bridge, { previewFrame });
  await connect();
  let release!: () => void;
  bridge.swipe.mockImplementationOnce(
    () =>
      new Promise<void>((done) => {
        release = done;
      }),
  );
  const swipe = manager.request(1, {
    action: 'swipe',
    x: 0.5,
    y: 0.8,
    endX: 0.5,
    endY: 0.3,
  });
  await new Promise<void>((done) => setImmediate(done));
  const during = await manager.request(1, { action: 'frame' });
  expect(during.frame?.byteLength).toBe(11);
  expect(bridge.frame).not.toHaveBeenCalled();
  release();
  await swipe;
  await manager.disconnect();
});
it('drops a delayed iPhone screenshot on hide', async () => {
  const { manager, bridge, connect } = await fixture(true, 'ios');
  let finish!: (value: ArrayBuffer) => void;
  Object.assign(bridge, {
    previewFrame: () =>
      new Promise<ArrayBuffer>((resolve) => {
        finish = resolve;
      }),
  });
  await connect();
  const pending = manager.request(1, { action: 'frame' });
  manager.hide(1);
  finish(new ArrayBuffer(8));
  expect((await pending).frame).toBeUndefined();
});

it('keeps an iPhone connected while discovery reports a change of transport', async () => {
  const { manager, bridge, connect } = await fixture(true, 'ios');
  const ios = { ...phone, platform: 'ios' as const, kind: 'device' as const };
  bridge.list.mockResolvedValue([{ ...ios, connection: 'wifi' }]);
  jest.useFakeTimers();
  try {
    await connect();
    expect(manager.state.connected?.connection).toBe('wifi');
    for (const connection of ['usb', 'wifi'] as const) {
      bridge.list.mockResolvedValue([{ ...ios, connection }]);
      await jest.advanceTimersByTimeAsync(10000);
      expect(manager.state.connected).toMatchObject({ id: ios.id, connection });
    }
    expect(bridge.open).toHaveBeenCalledTimes(1);
    expect(bridge.close).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
    await manager.disconnect();
  }
});

it('drops cached iPhone controls after a failed read and recovers without reconnecting or replaying', async () => {
  const { tool, manager, bridge, connect } = await fixture(true, 'ios');
  manager.configure({
    ...prefs,
    external: 'allow',
    inspect: 'allow',
    screenshots: 'allow',
    interact: 'allow',
  });
  await connect();
  const frame = Buffer.from('unchanged');
  Object.assign(bridge, { still: () => frame });
  const old = (await tool('device_snapshot')) as {
    controls: { deviceRef: string }[];
  };
  const ambiguous = deviceCommandError(
    { stderr: 'FOREGROUND_UNCONFIRMED' },
    true,
  );
  bridge.tree.mockRejectedValueOnce(ambiguous).mockRejectedValueOnce(ambiguous);
  await expect(tool('device_snapshot')).rejects.toThrow(
    'foreground_unconfirmed',
  );
  await expect(tool('device_screenshot')).rejects.toThrow(
    'foreground_unconfirmed',
  );
  expect(bridge.frame).not.toHaveBeenCalled();
  expect(await tool('list_devices')).toMatchObject({
    devices: [
      {
        focused: true,
        connected: true,
        health: { accessibility: 'foreground_unconfirmed' },
      },
    ],
  });
  bridge.tree.mockResolvedValue({ ...tree, app: 'com.apple.mobilesafari' });
  expect(await tool('device_screenshot')).toMatchObject({ data: 'jpeg' });
  await expect(tool('device_tap', old.controls[0])).rejects.toThrow('fresh');
  expect(await tool('device_snapshot')).toMatchObject({
    app: 'com.apple.mobilesafari',
  });
  expect(bridge.open).toHaveBeenCalledTimes(1);
  expect(bridge.run).not.toHaveBeenCalled();
  await manager.disconnect();
});

it('reuses a verified screen only while live video is unchanged', async () => {
  const { tool, manager, bridge } = await fixture();
  let still: Buffer | undefined = Buffer.from('a');
  const settle = jest.fn(async (..._: unknown[]) => {});
  Object.assign(bridge, { still: () => still, settle });
  manager.configure({
    ...prefs,
    external: 'allow',
    interact: 'allow',
    inspect: 'allow',
    screenshots: 'allow',
  });
  await tool('list_devices');
  await tool('connect_device');
  bridge.list.mockClear();
  await tool('list_devices');
  expect(bridge.list).not.toHaveBeenCalled();
  const read = async () =>
    (
      (await tool('device_snapshot')) as {
        controls: { deviceRef: string }[];
      }
    ).controls[0];
  let target = await read();
  bridge.tree.mockClear();
  await tool('device_screenshot');
  expect(bridge.tree).not.toHaveBeenCalled();
  settle.mockClear();
  await tool('device_tap', target);
  // Only the read after the action remains.
  expect(settle).toHaveBeenCalledTimes(1);
  expect(bridge.tree).toHaveBeenCalledTimes(1);
  // Changed pixels require the full check and refuse a different screen.
  target = await read();
  still = Buffer.from('b');
  bridge.run.mockClear();
  bridge.tree.mockResolvedValueOnce({ ...tree, app: 'org.other' });
  await expect(tool('device_tap', target)).rejects.toThrow('fresh');
  expect(bridge.run).not.toHaveBeenCalled();
  // A frame that moved during the read is never paired with it.
  bridge.tree.mockImplementationOnce(async () => {
    still = Buffer.from('c');
    return tree;
  });
  await read();
  bridge.tree.mockClear();
  await tool('device_screenshot');
  expect(bridge.tree).toHaveBeenCalledTimes(1);
  // An app read before it drew its controls gets the full wait and a new read.
  settle.mockClear();
  bridge.tree.mockClear();
  bridge.tree.mockResolvedValueOnce({ ...tree, controls: [] });
  await tool('device_open_app', { deviceApp: tree.app });
  expect(settle.mock.calls).toEqual([
    [expect.anything(), true],
    [expect.anything()],
  ]);
  expect(bridge.tree).toHaveBeenCalledTimes(2);
  // Lost video falls back to full reads and scans.
  still = undefined;
  await tool('list_devices');
  expect(bridge.list).toHaveBeenCalled();
});

describe('supervised links and keyboard actions', () => {
  const automatic = {
    ...prefs,
    external: 'allow',
    interact: 'allow',
    inspect: 'allow',
    screenshots: 'allow',
  } as const;
  it.each([
    'https://example.org/ref?id=1&via=test',
    'kuditrust://referral/test',
  ])(
    'dispatches %s once and identifies the observed app',
    async (deviceUrl) => {
      const { manager, tool, bridge, connect } = await fixture();
      manager.configure(automatic);
      await connect();
      const args = { deviceId: phone.id, deviceUrl };
      expect(mcpArguments('device_open_url', args)).toMatchObject({ args });
      const result = await tool('device_open_url', args);
      expect(bridge.run).toHaveBeenCalledWith(
        ['open-link', deviceUrl],
        expect.anything(),
      );
      expect(bridge.run).toHaveBeenCalledTimes(1);
      expect(result).toMatchObject({
        action: { status: 'completed' },
        observationStatus: 'available',
        observation: {
          app: tree.app,
          appChoicePrompt: 'unknown',
          snapshotId: expect.any(String),
          expiresOn: expect.any(String),
        },
      });
      await manager.disconnect();
    },
  );
  it('keeps a successful iPhone URL dispatch when following the app times out', async () => {
    const { manager, tool, bridge, connect } = await fixture(true, 'ios');
    manager.configure(automatic);
    await connect();
    bridge.run.mockRejectedValueOnce(
      new DeviceFollowError(Error('Device helper timed out.')),
    );
    expect(
      await tool('device_open_url', { deviceUrl: 'kuditrust://referral/test' }),
    ).toMatchObject({
      completed: true,
      observationError: { stage: 'follow_app', cause: 'timeout' },
    });
    expect(bridge.tree).not.toHaveBeenCalled();
    await tool('device_snapshot');
    expect(bridge.run).toHaveBeenCalledTimes(1);
    await manager.disconnect();
  });
  it('rejects unsafe links and respects review and inspection consent', async () => {
    const { manager, tool, bridge, connect, review } = await fixture();
    await connect();
    for (const deviceUrl of [
      'http://example.org',
      'https://user:password@example.org',
      'javascript://x',
      'file:///etc',
      'intent://x',
      'shortcuts://run-shortcut',
      '--help',
      'https://x/\n',
      'app://x/%0a',
      'https://x/' + 'a'.repeat(2048),
    ])
      await expect(tool('device_open_url', { deviceUrl })).rejects.toThrow(
        'HTTPS',
      );
    const open = () =>
      tool('device_open_url', { deviceUrl: 'kuditrust://referral/1' });
    const denied = expect(open()).rejects.toThrow('declined');
    await review(false);
    await denied;
    expect(bridge.run).not.toHaveBeenCalled();
    const allowed = open();
    await review();
    expect(await allowed).toMatchObject({
      completed: true,
      observationStatus: 'not_requested',
    });
    expect(bridge.tree).not.toHaveBeenCalled();
    await manager.disconnect();
  });
  it('reports a failed observation, retries only the read and detects a chooser', async () => {
    const { manager, tool, bridge, connect } = await fixture();
    manager.configure(automatic);
    await connect();
    bridge.tree.mockRejectedValueOnce(
      deviceCommandError({ stderr: 'DEVICE_LOCKED' }, true),
    );
    expect(
      await tool('device_open_url', { deviceUrl: 'https://example.org' }),
    ).toMatchObject({
      completed: true,
      observationError: { stage: 'observation', cause: 'device_locked' },
    });
    expect(await tool('list_devices')).toMatchObject({
      devices: [
        {
          health: {
            screen: 'locked',
            accessibility: 'device_locked',
            lastSuccessfulInteraction: expect.any(String),
          },
        },
      ],
    });
    bridge.tree.mockResolvedValueOnce({
      ...tree,
      app: 'com.android.intentresolver',
    });
    expect(await tool('device_snapshot')).toMatchObject({
      appChoicePrompt: 'detected',
    });
    expect(bridge.run).toHaveBeenCalledTimes(1);
    bridge.frame.mockRejectedValueOnce(Error('Screenshot timed out'));
    await expect(tool('device_screenshot')).rejects.toThrow(
      'Screenshot (timeout)',
    );
    expect(await tool('list_devices')).toMatchObject({
      devices: [
        { health: { accessibility: 'available', screenshots: 'timeout' } },
      ],
    });
    await manager.disconnect();
  });
  it('uses only a unique visible submit key and leaves private screens alone', async () => {
    const { manager, tool, bridge, connect } = await fixture();
    manager.configure(automatic);
    await connect();
    const key = { ...tree.controls[0], label: 'Go', role: 'Key' };
    bridge.tree.mockResolvedValueOnce({ ...tree, controls: [key] });
    await tool('device_press_key', { deviceKey: 'go' });
    expect(bridge.run).toHaveBeenCalledWith(
      ['press', key.ref],
      expect.anything(),
    );
    await tool('device_press_key', { deviceKey: 'dismiss' });
    expect(bridge.run).toHaveBeenCalledWith(
      ['dismiss-keyboard'],
      expect.anything(),
    );
    await expect(
      tool('device_press_key', { deviceKey: 'search' }),
    ).rejects.toThrow('visible keyboard');
    bridge.tree.mockRejectedValueOnce(
      Error('Complete this step directly on your phone.'),
    );
    await expect(
      tool('device_press_key', { deviceKey: 'return' }),
    ).rejects.toThrow('private_screen');
    expect(bridge.run).toHaveBeenCalledTimes(2);
    await manager.disconnect();
  });
});

it.each(['ios', 'android'] as const)('fills an unnamed %s editor without revealing its contents', async platform => {
  const { manager, bridge, tool, connect } = await fixture(true, platform);
  manager.configure({ ...prefs, external: 'allow', inspect: 'allow', interact: 'allow' });
  await connect();
  const role = platform === 'ios' ? 'XCUIElementTypeTextView' : 'android.view.View';
  const controls = phoneControls([{
    ref: 'e3', role, label: 'Private draft', text: 'Private draft',
    ...(platform === 'android' && { editable: true }), rect: tree.controls[0].rect,
  }], platform);
  expect(controls).toEqual([expect.objectContaining({ editable: true, label: '' })]);
  bridge.tree.mockResolvedValue({ ...tree, controls: controls as typeof tree.controls });
  const snapshot = await tool('device_snapshot');
  expect(snapshot.controls).toMatchObject([{ editable: true, label: 'Text editor' }]);
  const text = 'It’s ready: café! 🌱 '.repeat(10);
  const result = await tool('device_run', { deviceSteps: [{ action: 'type', label: 'Text editor', text }] });
  expect(result).toMatchObject({ completed: true });
  expect(bridge.run).toHaveBeenCalledWith(['fill', '@e3', text], expect.anything());
});

it('rejects secure iOS editors, static Android labels and explicitly read-only controls', async () => {
  expect(() => phoneControls([{ref:'e3',role:'TextView',placeholder:'Password'}], 'ios')).toThrow();
  expect(phoneControls([{ref:'e3',role:'android.widget.TextView'}], 'android')).toEqual([]);
  const { bridge, tool, connect, snapshot } = await fixture(true, 'ios');
  await connect();
  bridge.tree.mockResolvedValue({ ...tree, controls: [{ ...tree.controls[1], ...{editable:false} }] });
  const [field] = await snapshot();
  await expect(tool('device_type', { ...field, text: 'hello' })).rejects.toThrow('editable');
  expect(bridge.run).not.toHaveBeenCalled();
});

it('enforces transfer permission independently and rejects Mac paths from AI', async () => {
  const { manager, bridge, tool, connect } = await fixture();
  manager.configure({ ...prefs, transfer: 'deny', interact:'allow', external:'allow' });
  await connect();
  await expect(tool('device_send_file', { text: 'Note' })).rejects.toThrow('disabled');
  expect(bridge.sendFile).not.toHaveBeenCalled();
  expect(() => mcpArguments('device_send_file', { deviceId: 'one', path: '/tmp/test.pdf' })).toThrow();
  expect(mcpArguments('device_send_file', { deviceId: 'one', uploadId: 'mine' }).args.uploadId).toBe('mine');
});
it('requires iCloud review and returns a sync receipt without a Mac path', async () => {
  const { manager, bridge, tool, connect, review, pending } = await fixture(true,'ios');
  manager.configure({ ...prefs, transfer: 'allow', external: 'allow', inspect: 'deny' });
  await connect();
  const task = tool('device_send_file', { text:'Hello' });
  for (let attempt = 0; !manager.state.pending && attempt < 100; attempt++)
    await new Promise(resolve => setTimeout(resolve, 5));
  expect((await pending()).detail).toContain('iCloud Drive');
  expect(bridge.sendFile).not.toHaveBeenCalled();
  await review();
  const result = await task;
  expect(result).toEqual({ name: expect.stringMatching(/Note-.*\.txt/), destination:'Files', status:'awaiting_sync', completed:false });
  expect(bridge.sendFile).toHaveBeenCalledTimes(1);
  expect(bridge.tree).not.toHaveBeenCalled();
});
it('sends only an authorized staged upload and removes the private copy', async () => {
  const { manager, bridge, tool, connect } = await fixture();
  manager.configure({ ...prefs, transfer: 'allow', external: 'allow', interact:'deny' });
  await connect();
  const root = mkdtempSync(join(tmpdir(), 'kudium-device-test-'));
  try {
    const file = join(root, 'test.jpg');
    writeFileSync(file, 'media');
    const stagedFile = jest.fn((id: string) => {
      if (id !== 'mine') throw Error('Unavailable');
      return file;
    });
    const owner = { ...actor, stagedFile };
    await expect(tool('device_send_file', { uploadId: 'other' }, owner)).rejects.toThrow('Unavailable');
    expect(bridge.sendFile).not.toHaveBeenCalled();
    await expect(tool('device_send_file', { uploadId: 'mine' }, owner)).resolves.toMatchObject({completed:true,destination:'Downloads'});
    expect(bridge.sendFile).toHaveBeenCalledTimes(1);
    expect(bridge.sendFile.mock.calls[0][0].file).not.toBe(file);
    expect(bridge.run).not.toHaveBeenCalled();
  } finally { rmSync(root,{recursive:true,force:true}); }
});

it('keeps device clipboard writes separate from screen control, typing and Mac clipboard access', async () => {
  const { manager, bridge, connect, tool, review } = await fixture();
  manager.configure({ ...prefs, external: 'allow', interact: 'deny', inspect: 'deny' });
  await connect();
  const text = 'A note\nwith two lines 🌱';
  const name = 'device_write_clipboard';
  expect(mcpArguments(name, { deviceId: phone.id, text }).args.text).toBe(text);
  const denied = expect(tool(name, { text })).rejects.toThrow('declined');
  await review(false);
  await denied;
  await expect(tool(name, { text: '123456' })).rejects.toThrow('manually');
  await expect(tool(name, { text: ' ' })).rejects.toThrow('plain text');
  expect(bridge.writeClipboard).not.toHaveBeenCalled();
  const copy = tool(name, { text });
  await review();
  expect(await copy).toEqual({ completed: true, clipboard: 'written', pasted: false });
  expect(bridge.writeClipboard).toHaveBeenCalledWith(text, expect.anything());
  expect(bridge.keyboard).not.toHaveBeenCalled();
  expect(bridge.tree).not.toHaveBeenCalled();
});

it('requires the focused device and supports manual writes when AI clipboard permission is denied', async () => {
  const { manager, bridge, connect, tool } = await fixture();
  manager.configure({ ...prefs, external: 'allow', interact: 'allow', clipboard: 'deny' });
  await connect();
  const text = 'User selected';
  await expect(tool('device_write_clipboard', { text })).rejects.toThrow('disabled');
  const request = { action: 'clipboard-write' as const, text };
  await expect(manager.request(1, { ...request, focusedId: 'old' })).rejects.toThrow('changed');
  await manager.request(1, { ...request, focusedId: phone.id });
  expect(bridge.writeClipboard).toHaveBeenCalledTimes(1);
  expect(bridge.writeClipboard).toHaveBeenCalledWith(text, expect.anything());
});
