jest.mock('electron', () => ({
  BrowserWindow: jest.fn(),
  ipcMain: { handle: jest.fn() },
}));
jest.mock('../../assets/hook-three.json', () => ({ code: '' }));
jest.mock('../main/hookNativeDecorations', () => ({
  removeNativeDecoration: jest.fn(),
  layoutNativeDecoration: jest.fn(),
  sendNativeDecorationEvent: jest.fn(),
  setNativeSurfaceAttention: jest.fn(),
}));
import { ipcMain } from 'electron';
import {
  setHookVisual,
  removeHookVisuals,
  hookVisualState,
  registerHookVisualWindow,
} from '../main/hookVisuals';
let serial = 0;
function binding() {
  const owner: any = {
    id: ++serial,
    isDestroyed: () => false,
    webContents: { send: jest.fn(), isDestroyed: () => false },
    once: jest.fn(),
    on: jest.fn(),
    removeListener: jest.fn(),
    isFocused: () => true,
    isVisible: () => true,
    isMinimized: () => false,
  };
  const source: any = { id: ++serial, isDestroyed: () => false };
  return {
    source,
    owner,
    groupId: 'group-a',
    token: 'token',
    hookId: 'one',
    authorized: () => true,
  };
}
it('patches the caller’s style, retains precedence and reveals earlier hooks on reset', () => {
  const b = binding();
  setHookVisual(b, 'appearance', {
    target: 'frame',
    background: { color: '#243b38' },
  });
  setHookVisual({ ...b, hookId: 'two' }, 'appearance', {
    target: 'frame',
    background: { color: '#ffffff' },
  });
  setHookVisual(b, 'appearance', { target: 'frame', borderColor: '#45645f' });
  const values = hookVisualState(b.owner).appearances.map((e) => e.value);
  expect(values).toHaveLength(2);
  expect(values[0].background?.color).toBe('#243b38');
  expect(values[1].background?.color).toBe('#ffffff');
  removeHookVisuals(b.source, 'two', 'appearance');
  expect(hookVisualState(b.owner).appearances).toHaveLength(1);
  removeHookVisuals(b.source);
});
it('enforces per-window scene quotas without cross-window leakage', () => {
  const b = binding();
  for (let i = 0; i < 4; i++)
    setHookVisual(b, 'decoration', {
      id: 'scene-' + i,
      target: 'space',
      renderer: i === 0 ? 'webgl' : 'canvas',
      script: 'void 0',
    });
  expect(() =>
    setHookVisual(b, 'decoration', {
      id: 'five',
      target: 'space',
      renderer: 'canvas',
      script: 'void 0',
    }),
  ).toThrow('four');
  expect(() =>
    setHookVisual({ ...b, hookId: 'other' }, 'decoration', {
      id: 'scene',
      target: 'space',
      renderer: 'webgl',
      script: 'void 0',
    }),
  ).toThrow();
  expect(hookVisualState(binding().owner).decorations).toHaveLength(0);
  expect(
    hookVisualState(b.owner).decorations.every((e) => !e.value.script),
  ).toBe(true);
  removeHookVisuals(b.source);
});
it('fails closed on revoked authorization and scopes renderer reset to its own window', () => {
  const b = binding(),
    other = binding();
  setHookVisual(b, 'appearance', {
    target: 'frame',
    background: { color: '#243b38' },
  });
  setHookVisual(other, 'appearance', {
    target: 'frame',
    background: { color: '#abcdef' },
  });
  expect(() =>
    setHookVisual({ ...b, authorized: () => false }, 'appearance', {
      target: 'frame',
    }),
  ).toThrow('permission');
  registerHookVisualWindow(b.owner);
  const handler = (ipcMain.handle as jest.Mock).mock.calls.find(
    (c) => c[0] === 'hook-visuals',
  )[1];
  expect(() =>
    handler({ sender: b.source, senderFrame: {} }, { action: 'reset' }),
  ).toThrow('Untrusted');
  b.owner.webContents.mainFrame = {};
  handler(
    { sender: b.owner.webContents, senderFrame: b.owner.webContents.mainFrame },
    { action: 'reset' },
  );
  expect(hookVisualState(b.owner).appearances).toHaveLength(0);
  expect(hookVisualState(other.owner).appearances).toHaveLength(1);
  removeHookVisuals(other.source);
  b.owner.isDestroyed = () => true;
  expect(() =>
    handler(
      {
        sender: b.owner.webContents,
        senderFrame: b.owner.webContents.mainFrame,
      },
      { action: 'layout', entries: [] },
    ),
  ).not.toThrow();
});

it('allows replacing a glutton but prevents competing effects in the same window', () => {
  const b = binding(),
    other = binding();
  const preset = {
    id: 'snacker',
    target: 'space',
    effect: { type: 'glutton' },
  };
  setHookVisual(b, 'decoration', preset);
  expect(() =>
    setHookVisual(b, 'decoration', {
      ...preset,
      effect: { type: 'glutton', idleMs: 2000 },
    }),
  ).not.toThrow();
  expect(() =>
    setHookVisual({ ...b, hookId: 'other' }, 'decoration', preset),
  ).toThrow('glutton');
  expect(() => setHookVisual(other, 'decoration', preset)).not.toThrow();
  removeHookVisuals(b.source);
  expect(() => setHookVisual(b, 'decoration', preset)).not.toThrow();
  removeHookVisuals(b.source);
  removeHookVisuals(other.source);
});

it('shares one overlay quota across scenes and legacy presets and validates sanitized events', () => {
  const b = binding();
  const value = {
    id: 'overlay',
    target: 'space',
    renderer: 'webgl',
    script: 'void 0',
    overlay: {},
    events: ['overlay-changed'],
  };
  setHookVisual(b, 'decoration', value);
  expect(() =>
    setHookVisual({ ...b, hookId: 'other' }, 'decoration', {
      id: 'other',
      target: 'space',
      renderer: 'canvas',
      script: 'void 0',
      overlay: {},
    }),
  ).toThrow('overlay');
  b.owner.webContents.mainFrame = {};
  const handler = (ipcMain.handle as jest.Mock).mock.calls.find(
    (c) => c[0] === 'hook-visuals',
  )[1];
  const key = hookVisualState(b.owner).decorations[0].key;
  const event = {
    sender: b.owner.webContents,
    senderFrame: b.owner.webContents.mainFrame,
  };
  expect(() =>
    handler(event, {
      action: 'event',
      key,
      type: 'overlay-changed',
      value: { attention: false, concealing: true, progress: 0.5, step: 2 },
    }),
  ).not.toThrow();
  for (const invalid of [
    { progress: 2 },
    { step: 25 },
    { attention: 'yes' },
    { concealing: null },
  ])
    expect(() =>
      handler(event, {
        action: 'event',
        key,
        type: 'overlay-changed',
        value: {
          attention: false,
          concealing: true,
          progress: 0.5,
          step: 2,
          ...invalid,
        },
      }),
    ).toThrow('Invalid overlay');
  expect(() =>
    handler(
      { sender: b.source, senderFrame: {} },
      { action: 'event', key, type: 'overlay-changed', value: {} },
    ),
  ).toThrow('Untrusted');
  removeHookVisuals(b.source);
});

it('publishes activity changes once and pauses visual overlays when the owner loses focus', () => {
  const b = binding();
  setHookVisual(b, 'decoration', {
    id: 'x',
    target: 'space',
    renderer: 'canvas',
    script: 'void 0',
    overlay: {},
  });
  const listener = (b.owner.on as jest.Mock).mock.calls.find(
    (c) => c[0] === 'blur',
  )[1];
  const count = b.owner.webContents.send.mock.calls.length;
  b.owner.isFocused = () => false;
  listener();
  listener();
  expect(b.owner.webContents.send).toHaveBeenCalledTimes(count + 1);
  expect(b.owner.webContents.send.mock.calls.at(-1)[1].active).toBe(false);
  b.owner.isFocused = () => true;
  listener();
  expect(b.owner.webContents.send.mock.calls.at(-1)[1].active).toBe(true);
  removeHookVisuals(b.source);
});

it('scopes surface attention to its owner and counts surfaces against overlay quotas', async () => {
  const b = binding();
  registerHookVisualWindow(b.owner);
  setHookVisual(b, 'decoration', {
    id: 'surface',
    target: 'space',
    renderer: 'canvas',
    script: 'scene.restore()',
    layer: 'foreground',
    surface: { type: 'space-content' },
  });
  const key = hookVisualState(b.owner).decorations[0].key;
  expect(() =>
    setHookVisual({ ...b, hookId: 'other' }, 'decoration', {
      id: 'cover',
      target: 'space',
      renderer: 'canvas',
      script: 'void 0',
      overlay: {},
    }),
  ).toThrow('one content overlay');
  const handle = (ipcMain.handle as jest.Mock).mock.calls.find(
    ([name]) => name === 'hook-visuals',
  )[1];
  const sender = b.owner.webContents;
  sender.mainFrame = {};
  const event = { sender, senderFrame: sender.mainFrame };
  const native = require('../main/hookNativeDecorations');
  native.setNativeSurfaceAttention.mockClear();
  await handle(event, {
    action: 'event',
    key,
    type: 'surface-attention',
    value: true,
  });
  expect(native.setNativeSurfaceAttention).toHaveBeenCalledWith(key, true);
  expect(() =>
    handle(event, {
      action: 'event',
      key,
      type: 'surface-attention',
      value: 'yes',
    }),
  ).toThrow('Invalid surface attention');
  const other = binding();
  registerHookVisualWindow(other.owner);
  other.owner.webContents.mainFrame = {};
  await handle(
    {
      sender: other.owner.webContents,
      senderFrame: other.owner.webContents.mainFrame,
    },
    { action: 'event', key, type: 'surface-attention', value: false },
  );
  expect(native.setNativeSurfaceAttention).toHaveBeenCalledTimes(1);
  removeHookVisuals(b.source);
  await handle(event, {
    action: 'event',
    key,
    type: 'surface-attention',
    value: false,
  });
  expect(native.setNativeSurfaceAttention).toHaveBeenCalledTimes(1);
});

it('keeps HTML widget markup and scripts out of trusted renderer state and lays out static HTML', () => {
  const b = binding();
  registerHookVisualWindow(b.owner);
  setHookVisual(b, 'decoration', {
    id: 'widgets',
    target: 'space',
    layer: 'foreground',
    renderer: 'html',
    surface: { type: 'space' },
    content: {
      type: 'html',
      html: '<p>Private widget content</p>',
      script: 'window.localWidget=true',
    },
  });
  const value = hookVisualState(b.owner).decorations[0];
  expect(value.url).toBeDefined();
  expect(value.value).not.toHaveProperty('content');
  expect(value.value).not.toHaveProperty('script');
  const handle = (ipcMain.handle as jest.Mock).mock.calls.find(
      ([name]) => name === 'hook-visuals',
    )[1],
    sender = b.owner.webContents;
  sender.mainFrame = {};
  const native = require('../main/hookNativeDecorations');
  native.layoutNativeDecoration.mockClear();
  handle(
    { sender, senderFrame: sender.mainFrame },
    {
      action: 'layout',
      entries: [
        { key: value.key, bounds: { x: 8, y: 100, width: 240, height: 600 } },
      ],
    },
  );
  expect(native.layoutNativeDecoration).toHaveBeenCalledWith(
    value.key,
    b.owner,
    expect.objectContaining({
      renderer: 'html',
      content: expect.objectContaining({ type: 'html' }),
    }),
    expect.any(String),
    expect.any(Object),
    expect.any(Function),
  );
  removeHookVisuals(b.source);
});
