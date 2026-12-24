/** @jest-environment node */
import {
  USBDecoder,
  usbPacket,
  PreviewStats,
} from '../components/UI/USBPreview';

function packet(tag = 'KDVH') {
  const data = new ArrayBuffer(32);
  const view = new DataView(data);
  new Uint8Array(data).set(Buffer.from(tag));
  view.setUint32(4, 0xffffffff);
  view.setUint32(8, 500);
  view.setUint32(12, 4120);
  view.setBigUint64(16, BigInt(Date.now() - 8));
  new Uint8Array(data, 24).set([0, 0, 0, 1, 0x27, 0x4d, 0, 0x1f]);
  return usbPacket(data)!;
}

afterEach(() => {
  jest.useRealTimers();
  Reflect.deleteProperty(globalThis, 'VideoDecoder');
  Reflect.deleteProperty(globalThis, 'EncodedVideoChunk');
});

it('distinguishes USB formats, rejects short headers and omits invalid clock samples', () => {
  jest.useFakeTimers();
  expect(usbPacket(new ArrayBuffer(16))).toBeUndefined();
  expect(usbPacket(new ArrayBuffer(32))).toBeUndefined();
  expect(packet().timing).toMatchObject({
    mode: 'USB H.264',
    capture: undefined,
    queue: 0.5,
    encode: 4.12,
    transport: 8,
  });
  expect(packet('KDVJ').timing.mode).toBe('USB JPEG');
  const stats = new PreviewStats();
  stats.presented(packet().timing);
  stats.presented(packet().timing);
  expect(stats.snapshot().fps).toBe(2);
  jest.advanceTimersByTime(1100);
  expect(stats.snapshot().fps).toBe(0);
});

function mockDecoder() {
  const flush = jest.fn(async () => {});
  let output!: (frame: VideoFrame) => void;
  const close = jest.fn();
  Object.assign(globalThis, {
    EncodedVideoChunk: class {},
    VideoDecoder: class {
      constructor(init: VideoDecoderInit) {
        output = init.output;
      }
      configure() {}
      decode() {}
      flush = flush;
      close = close;
    },
  });
  const release = jest.fn();
  return {
    flush,
    close,
    release,
    deliver: () => output({ close: release } as unknown as VideoFrame),
  };
}

it('drains each IDR, skips superseded frames and closes late output on detach', () => {
  const { flush, release, deliver, close } = mockDecoder();
  const draw = jest.fn(),
    fallback = jest.fn();
  const decoder = new USBDecoder(draw, fallback);
  const first = packet(),
    newest = packet();
  decoder.push(first);
  decoder.push(packet());
  decoder.push(newest);
  expect(flush).toHaveBeenCalledTimes(1);
  deliver();
  deliver();
  expect(draw.mock.calls.map((call) => call[1])).toEqual([
    first.timing,
    newest.timing,
  ]);
  decoder.push(packet());
  decoder.close();
  deliver();
  expect(draw).toHaveBeenCalledTimes(2);
  expect(release).toHaveBeenCalledTimes(3);
  expect(close).toHaveBeenCalledTimes(1);
  expect(fallback).not.toHaveBeenCalled();
});

it('falls back on a stalled decoder and rejects late frames', () => {
  jest.useFakeTimers();
  const { deliver, close } = mockDecoder();
  const draw = jest.fn(),
    fallback = jest.fn();
  const decoder = new USBDecoder(draw, fallback);
  decoder.push(packet());
  jest.advanceTimersByTime(1100);
  deliver();
  expect(close).toHaveBeenCalledTimes(1);
  expect(fallback).toHaveBeenCalledTimes(1);
  expect(draw).not.toHaveBeenCalled();
});
