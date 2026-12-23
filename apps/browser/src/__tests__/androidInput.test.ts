/** @jest-environment node */
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import { spawn } from 'child_process';
import { AndroidInput } from '../main/androidInput';

jest.mock('child_process', () => ({ spawn: jest.fn() }));
jest.mock('../main/deviceSetup', () => ({
  adbBinary: () => '/sdk/adb',
  toolsPath: '/sdk',
}));
const point = { x: 18, y: 30 };
function fixture() {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    stdin: new PassThrough(),
    kill: jest.fn(),
    killed: false,
  });
  (spawn as jest.Mock).mockReturnValueOnce(child);
  const controller = new AbortController();
  const input = AndroidInput.open('emulator-5554')!;
  const ready = () =>
    child.stdout.write(
      'Physical size: 1440x3200\nOverride size: 1080x2400\nREADY\n',
    );
  return { input, child, ready, controller, signal: controller.signal };
}
afterEach(() => {
  jest.clearAllMocks();
  jest.useRealTimers();
});
it('binds one Android shell to one serial and accepts only bounded numeric gestures', async () => {
  expect(AndroidInput.open('-d')).toBeUndefined();
  const { input, child, ready, signal } = fixture();
  expect(spawn).toHaveBeenCalledWith(
    '/sdk/adb',
    [
      '-s',
      'emulator-5554',
      'shell',
      '-T',
      expect.stringContaining('cmd input swipe'),
    ],
    expect.anything(),
  );
  expect(input.send(point, undefined, signal)).toBeUndefined();
  ready();
  expect(input.viewport({ width: 486, height: 1080 })).toEqual({
    width: 1080,
    height: 2400,
  });
  expect(input.viewport({ width: 1080, height: 486 })).toEqual({
    width: 2400,
    height: 1080,
  });
  expect(input.viewport({ width: 1080, height: 720 })).toBeUndefined();
  expect(() => input.send({ x: NaN, y: 50 }, undefined, signal)).toThrow();
  const tap = input.send(point, undefined, signal);
  expect(child.stdin.read().toString()).toEqual('18 30\n');
  expect(() => input.send(point, point, signal)).toThrow();
  child.stdout.write('DONE 0\n');
  await tap;
  const swipe = input.send(point, { x: 4, y: 9 }, signal);
  expect(child.stdin.read().toString()).toEqual('18 30 4 9\n');
  child.stdout.write('DONE 0\n');
  await swipe;
  expect(spawn).toHaveBeenCalledTimes(1);
  input.close();
});
it.each(['abort', 'timeout', 'error', 'disconnect'])(
  'does not replay an uncertain gesture after %s',
  async (reason) => {
    jest.useFakeTimers();
    const { child, input, ready, controller, signal } = fixture();
    ready();
    const result = input.send(point, undefined, signal);
    if (reason === 'abort') controller.abort();
    if (reason === 'timeout') jest.advanceTimersByTime(1501);
    if (reason === 'error') child.stdout.write('DONE 1\n');
    if (reason === 'disconnect') child.emit('exit');
    await expect(result).rejects.toBeDefined();
    expect(child.kill).toHaveBeenCalled();
    expect(child.stdin.read().toString()).toEqual('18 30\n');
    expect(
      input.send(point, undefined, new AbortController().signal),
    ).toBeUndefined();
  },
);
