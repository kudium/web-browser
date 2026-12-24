// These measurements are local to the display. Never send pixels, device
// identifiers or timing samples to analytics or AI tools.
export type FrameTiming = {
  mode: 'USB H.264' | 'USB JPEG' | 'Screenshots';
  capture?: number;
  queue?: number;
  encode?: number;
  transport?: number;
  received: number;
};

export function usbPacket(bytes: ArrayBuffer) {
  if (bytes.byteLength < 25) return;
  const view = new DataView(bytes);
  const tag = view.getUint32(0);
  if (tag !== 0x4b445648 && tag !== 0x4b44564a) return;
  const ms = (offset: number) => {
    const value = view.getUint32(offset);
    return value < 10000000 ? value / 1000 : undefined;
  };
  const transport = Date.now() - Number(view.getBigUint64(16));
  const timing: FrameTiming = {
    mode: tag === 0x4b445648 ? 'USB H.264' : 'USB JPEG',
    capture: ms(4),
    queue: ms(8),
    encode: ms(12),
    transport: transport >= 0 && transport < 10000 ? transport : undefined,
    received: performance.now(),
  };
  return { timing, data: new Uint8Array(bytes, 24) };
}

export class PreviewStats {
  private times: number[] = [];
  private last?: FrameTiming;
  private decode?: number;
  input?: number;
  private paint?: number;
  private waiting = false;
  private drawn = 0;
  presented(frame: FrameTiming) {
    const now = performance.now();
    if (frame.mode !== this.last?.mode) this.times = [];
    this.last = frame;
    this.decode = now - frame.received;
    this.drawn = now;
    if (!this.waiting && typeof requestAnimationFrame !== 'undefined') {
      this.waiting = true;
      requestAnimationFrame(() => {
        this.waiting = false;
        this.paint = performance.now() - this.drawn;
      });
    }
    this.times.push(now);
    if (this.times.length > 240) this.times.shift();
  }
  snapshot() {
    const cutoff = performance.now() - 1000;
    const fps = this.times.filter((t) => t > cutoff).length;
    return {
      ...this.last,
      fps,
      decode: this.decode,
      paint: this.paint,
      input: this.input,
    };
  }
}

// Every chunk has its own SPS, PPS and IDR. A slow decoder can skip directly
// to the newest packet without seeking or asking the phone for a keyframe.
export class USBDecoder {
  private decoder?: VideoDecoder;
  private codec?: string;
  private timer?: ReturnType<typeof setTimeout>;
  private current?: FrameTiming;
  private next?: NonNullable<ReturnType<typeof usbPacket>>;
  private sequence = 0;
  constructor(
    private draw: (frame: VideoFrame, timing: FrameTiming) => void,
    private fallback: () => void,
  ) {}
  push(packet: NonNullable<ReturnType<typeof usbPacket>>) {
    if (this.current) {
      this.next = packet;
      return;
    }
    try {
      const { data, timing } = packet;
      if (data.length < 8 || (data[4] & 31) !== 7) throw Error('Expected SPS');
      const codec =
        'avc1.' +
        Array.from(data.subarray(5, 8), (v) =>
          v.toString(16).padStart(2, '0'),
        ).join('');
      if (codec !== this.codec) {
        this.close();
        const decoder = new VideoDecoder({
          output: (frame) => {
            try {
              if (this.decoder !== decoder || !this.current) return;
              this.draw(frame, this.current);
              clearTimeout(this.timer);
              this.current = undefined;
              const next = this.next;
              this.next = undefined;
              if (next) this.push(next);
            } catch {
              this.fail();
            } finally {
              frame.close();
            }
          },
          error: () => {
            if (this.decoder === decoder) this.fail();
          },
        });
        this.decoder = decoder;
        this.codec = codec;
        decoder.configure({ codec, optimizeForLatency: true });
      }
      this.current = timing;
      this.timer = setTimeout(() => this.fail(), 1000);
      this.decoder!.decode(
        new EncodedVideoChunk({
          type: 'key',
          timestamp: ++this.sequence * 16667,
          data,
        }),
      );
      const active = this.decoder!;
      // macOS can hold even an IDR until the next decode. Drain it now,
      // otherwise our single in-flight slot would stall on a static screen.
      void active.flush().catch(() => {
        if (active === this.decoder) this.fail();
      });
    } catch {
      this.fail();
    }
  }
  private fail() {
    this.close();
    this.fallback();
  }
  close() {
    clearTimeout(this.timer);
    const decoder = this.decoder;
    this.decoder = this.codec = this.current = this.next = undefined;
    if (decoder && decoder.state !== 'closed') decoder.close();
  }
}
