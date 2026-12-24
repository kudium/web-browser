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

it('downgrades a rejected hardware codec once and preserves it for thumbnails', async () => {
  const bridge = new LocalDeviceBridge();
  Object.assign(bridge, {
    active: { id: 'test', platform: 'ios', serial: 'deadbeef', kind: 'device' },
  });
  const signal = new AbortController().signal;
  const stop = jest.fn();
  const open = jest.spyOn(DeviceStream, 'open').mockImplementation(
    async () =>
      ({
        live: true,
        closed: false,
        read: async () => undefined,
        stop,
      }) as unknown as DeviceStream,
  );
  await bridge.videoFrame(signal, 'h264');
  await bridge.videoFrame(signal, 'jpeg');
  await bridge.videoFrame(signal);
  await bridge.videoFrame(signal, 'jpeg');
  expect(open.mock.calls.map((call) => call[4])).toEqual(['h264', 'jpeg']);
  expect(stop).toHaveBeenCalledTimes(1);
  bridge.stopVideo();
});

it('reports Wi-Fi or USB only for an exact iPhone match and prefers wired duplicates', async () => {
  const { iphoneConnections } = await import('../main/iphoneConnection');
  const device = (udid: string, transportType: string) => ({
    hardwareProperties: { udid },
    connectionProperties: { transportType },
  });
  const lookup = iphoneConnections(
    JSON.stringify({
      result: {
        devices: [
          device('a-b', 'wired'),
          device('ab', 'localNetwork'),
          device('cd', 'localNetwork'),
          device('ef', 'sameMachine'),
        ],
      },
    }),
  );
  expect(lookup('AB')).toBe('usb');
  expect(lookup('C-D')).toBe('wifi');
  expect(lookup('ef')).toBeUndefined();
  expect(lookup('unrelated')).toBeUndefined();
});

it('starts USB video on cable connection without restarting the control session', async () => {
  const bridge = new LocalDeviceBridge();
  const target = {
    id: 'bound',
    serial: 'deadbeef',
    platform: 'ios',
    kind: 'device',
    connection: 'wifi',
  };
  Object.assign(bridge, { active: target, catalog: { targets: [target] } });
  const open = jest.spyOn(DeviceStream, 'open').mockResolvedValue(undefined);
  const signal = new AbortController().signal;
  expect(bridge.videoFrame(signal, 'jpeg')).toBeUndefined();
  expect(open).not.toHaveBeenCalled();
  Object.assign(bridge, {
    catalog: { targets: [{ ...target, connection: 'usb' }] },
  });
  await bridge.videoFrame(signal, 'jpeg');
  expect(open).toHaveBeenCalledTimes(1);
  expect(open.mock.calls[0][0]).toBe('deadbeef');
  bridge.stopVideo();
});

it('uses one controlled wheel path only with live, matched portrait iPhone geometry', async () => {
  const bridge = new LocalDeviceBridge();
  const input = jest.fn().mockResolvedValue(undefined);
  const stream = { live: true };
  Object.assign(bridge, {
    active: { platform: 'ios', kind: 'device' },
    input,
    stream,
  });
  const signal = new AbortController().signal;
  const geometry = Reflect.get(bridge, 'geometry');
  const size = { width: 390, height: 844 };
  geometry.frame(size);
  await bridge.scroll('up', signal);
  expect(input).toHaveBeenLastCalledWith({ direction: 'up' }, signal);
  await geometry.viewport(async () => size);
  for (const direction of ['up', 'down'] as const) {
    await bridge.scroll(direction, signal);
    const { wheel } = input.mock.calls.at(-1)[0];
    expect(wheel).toHaveLength(7);
    const ys = wheel.map(({ point }: { point: { y: number } }) => point.y);
    expect(ys[0]).toBe(direction === 'up' ? 202 : 405);
    expect(ys[6]).toBe(direction === 'up' ? 405 : 202);
    expect(Math.abs(ys[1] - ys[0])).toBeGreaterThan(Math.abs(ys[6] - ys[5]));
    expect(wheel[6].offsetMs).toBe(96);
  }
  input.mockRejectedValueOnce(Error('lost reply'));
  await expect(bridge.scroll('down', signal)).rejects.toThrow('lost reply');
  expect(input).toHaveBeenCalledTimes(4);
  stream.live = false;
  await bridge.scroll('down', signal);
  expect(input).toHaveBeenLastCalledWith({ direction: 'down' }, signal);
  stream.live = true;
  geometry.frame({ width: 844, height: 390 });
  await bridge.scroll('up', signal);
  expect(input).toHaveBeenLastCalledWith({ direction: 'up' }, signal);
});
