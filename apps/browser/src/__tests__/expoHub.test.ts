/** @jest-environment node */
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import { spawn } from 'child_process';
import { ExpoInput, hubTouch } from '../main/expoHub';
import { ensureDeviceTool } from '../main/deviceSetup';

jest.mock('child_process', () => ({ spawn: jest.fn() }));
jest.mock('../main/deviceSetup', () => ({
  toolsPath: '/tools',
  hubEntry: '/tools/hub',
  ensureDeviceTool: jest.fn(async () => {}),
  nodeBinary: () => '/node',
}));
const originalSocket = global.WebSocket;
const originalFetch = global.fetch;
afterEach(() => {
  global.WebSocket = originalSocket;
  global.fetch = originalFetch;
  jest.clearAllMocks();
});
async function fixture(platform: 'ios' | 'android') {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    kill: jest.fn(),
  });
  (spawn as jest.Mock).mockReturnValue(child);
  const socket = {
    send: jest.fn(),
    close: jest.fn(),
    readyState: 1,
    onmessage: (_e: { data: ArrayBuffer }) => {},
    onopen: () => {},
    onclose: () => {},
  };
  const open = jest.fn(() => socket);
  global.WebSocket = open as unknown as typeof WebSocket;
  global.fetch = jest.fn(async () => ({ ok: true })) as unknown as typeof fetch;
  const hub = new ExpoInput(platform, 'fixture', '/private');
  await hub.start();
  child.stdout.write(
    '  Local:   http://localhost:43521/?token=fixture-token\n',
  );
  await new Promise<void>((resolve) => setImmediate(resolve));
  socket.onopen();
  return { child, hub, open, socket };
}
it('limits each Hub to one device and sends normalized Android gestures over an input-only socket', async () => {
  const { hub, open, socket, child } = await fixture('android');
  expect(spawn).toHaveBeenCalledWith(
    '/node',
    [
      '/tools/hub',
      '--host',
      '127.0.0.1',
      '--port',
      '0',
      '--require-token',
      '--platform',
      'android',
      '--single-device',
      'fixture',
    ],
    expect.anything(),
  );
  expect(open).toHaveBeenCalledWith(
    'ws://127.0.0.1:43521/vendor/serve-emu/ws?video=0&device=fixture',
    ['serve-emu.token.fixture-token'],
  );
  await hub.send(
    { x: 0.2, y: 0.7 },
    { x: 0.2, y: 0.3 },
    new AbortController().signal,
  );
  const sent = socket.send.mock.calls.map(([s]) => JSON.parse(s));
  expect(sent[0]).toMatchObject({
    action: 'down',
    x: 0.2,
    y: 0.7,
    pointerId: 0,
  });
  expect(sent[1].action).toBe('move');
  expect(sent.at(-1).action).toBe('up');
  socket.onclose();
  expect(child.kill).toHaveBeenCalledTimes(1);
  expect(hub.ready).toBe(false);
});
it('waits for simulator admission and sends tagged binary touch frames', async () => {
  const { hub, open, socket } = await fixture('ios');
  expect(global.fetch).toHaveBeenCalledWith(
    'http://127.0.0.1:43521/vendor/serve-sim/grid/api/start',
    expect.objectContaining({ body: '{"udid":"fixture"}', redirect: 'error' }),
  );
  expect(open).toHaveBeenCalledWith(
    'ws://127.0.0.1:43521/vendor/serve-sim/helper/ws?device=fixture',
    ['serve-sim.token.fixture-token'],
  );
  expect(hub.ready).toBe(false);
  socket.onmessage({ data: new Uint8Array([0x83]).buffer });
  expect(hub.ready).toBe(true);
  hub.touch('begin', 0.4, 0.3);
  hub.touch('end', 0.4, 0.3);
  expect(socket.send.mock.calls[0][0]).toEqual(
    Buffer.from('\x03{"type":"begin","x":0.4,"y":0.3}'),
  );
  hub.close();
  expect(socket.close).toHaveBeenCalledTimes(1);
});
it('releases a cancelled gesture without replaying it', async () => {
  const { hub, socket } = await fixture('android');
  const controller = new AbortController();
  const action = hub.send(
    { x: 0.2, y: 0.7 },
    { x: 0.2, y: 0.3 },
    controller.signal,
  );
  controller.abort();
  await expect(action).rejects.toThrow();
  expect(socket.send.mock.calls.map(([s]) => JSON.parse(s).action)).toEqual([
    'down',
    'up',
  ]);
  hub.close();
});
it('does not launch a server after the device closes during installation', async () => {
  let finish!: () => void;
  (ensureDeviceTool as jest.Mock).mockReturnValueOnce(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const hub = new ExpoInput('android', 'fixture', '/private');
  const pending = hub.start();
  expect(ensureDeviceTool).toHaveBeenCalledWith('hub');
  hub.close();
  finish();
  await pending;
  expect(spawn).not.toHaveBeenCalled();
});
it('keeps the ordinary input path when automatic installation fails', async () => {
  (ensureDeviceTool as jest.Mock).mockRejectedValueOnce(Error('Offline'));
  const hub = new ExpoInput('ios', 'fixture', '/private');
  await hub.start();
  expect(spawn).not.toHaveBeenCalled();
  expect(
    hub.send({ x: 0, y: 0 }, undefined, new AbortController().signal),
  ).toBeUndefined();
  expect(() => hubTouch('ios', 'begin', { x: NaN, y: 0 })).toThrow();
});
