/** @jest-environment node */
import { LocalDeviceBridge } from '../main/deviceBridge';
import { DeviceStream } from '../main/deviceStream';
jest.mock('electron', () => ({ app: { getPath: () => '/tmp' } }));
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});
it.each([true, false])(
  'bounds retries for closed USB video and respects unavailable access (producer %s)',
  async (producer) => {
    jest.useFakeTimers();
    const bridge = new LocalDeviceBridge();
    Object.assign(bridge, {
      active: {
        id: 'test',
        platform: 'ios',
        serial: 'deadbeef',
        kind: 'device',
      },
    });
    const signal = new AbortController().signal;
    const stream = {
      closed: true,
      live: false,
      read: async () => undefined,
      stop: jest.fn(),
    };
    const open = jest
      .spyOn(DeviceStream, 'open')
      .mockResolvedValue(
        producer ? (stream as unknown as DeviceStream) : undefined,
      );
    await bridge.videoFrame(signal);
    await bridge.videoFrame(signal);
    expect(open).toHaveBeenCalledTimes(1);
    for (let n = 0; n < 6; n++) {
      jest.advanceTimersByTime(10000);
      await bridge.videoFrame(signal);
    }
    expect(open).toHaveBeenCalledTimes(producer ? 5 : 1);
    // A cable reconnected after the initial retries can still restore video.
    jest.advanceTimersByTime(16000);
    expect(bridge.videoFrame(signal)).toBeUndefined();
    expect(open).toHaveBeenCalledTimes(producer ? 6 : 1);
    bridge.stopVideo();
  },
);

it('primes a viewer on a static display without replacing a newer frame', async () => {
  const stream = Object.create(DeviceStream.prototype) as DeviceStream;
  const first = { bytes: Buffer.from('first'), width: 2, height: 4 };
  Object.assign(stream, { close: jest.fn(), latest: first });
  const signal = new AbortController().signal;
  expect(await stream.read(signal)).toBe(first);
  stream.replay();
  expect(await stream.read(signal)).toBe(first);
  const newest = { ...first, bytes: Buffer.from('next') };
  Object.assign(stream, { latest: newest });
  stream.replay();
  expect(await stream.read(signal)).toBe(newest);
  stream.stop();
  stream.replay();
  expect(await stream.read(signal)).toBeUndefined();
});
it('isolates active helper directories and recycles closed slots', async () => {
  const bridge = new LocalDeviceBridge();
  const second = bridge.fork();
  const a = Reflect.get(bridge, 'root'),
    b = Reflect.get(second, 'root');
  expect(a).not.toBe(b);
  await bridge.close();
  const third = second.fork();
  expect(Reflect.get(third, 'root')).toBe(a);
  expect(Reflect.get(second, 'root')).toBe(b);
  await Promise.all([second.close(), third.close()]);
});
