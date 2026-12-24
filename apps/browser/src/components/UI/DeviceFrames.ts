import {
  USBDecoder,
  usbPacket,
  PreviewStats,
  type FrameTiming,
} from './USBPreview';
// One live display for all device types. Keep frame bytes out of React state
// and only retain the newest pending image when decoding falls behind.
type PreviewImage = ArrayBuffer | string;

export class DeviceFrames {
  private display?: HTMLImageElement;
  private url?: string;
  private pending?: { image: PreviewImage; timing?: FrameTiming };
  private timing?: FrameTiming;
  private canvas?: HTMLCanvasElement;
  private decoder?: USBDecoder;
  // JPEG is faster on the reference Mac. Let the user try the hardware
  // encoder when frame transfer, rather than encoding, dominates latency.
  preferHardware = false;
  private rejected = false;
  get supportsHardware() {
    return !this.rejected && typeof VideoDecoder !== 'undefined';
  }
  stats = new PreviewStats();
  get usbVideo() {
    return this.preferHardware && this.supportsHardware
      ? ('h264' as const)
      : ('jpeg' as const);
  }
  attachCanvas = (element: HTMLCanvasElement | null) => {
    this.canvas = element ?? undefined;
    if (!element) this.decoder?.close();
  };
  onRatio?: (ratio: number) => void;
  private draw = (frame: VideoFrame, timing: FrameTiming) => {
    const canvas = this.canvas;
    if (!canvas || !this.display) return;
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!ctx) throw Error('Missing display surface');
    const { displayWidth: width, displayHeight: height } = frame;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.drawImage(frame, 0, 0);
    canvas.hidden = false;
    this.onRatio?.(width / height);
    this.stats.presented(timing);
  };
  private decoding = false;

  attach = (element: HTMLImageElement | null) => {
    this.display = element ?? undefined;
    if (element && this.url) element.src = this.url;
    if (!element) this.clear();
  };

  private revoke() {
    if (this.url?.startsWith('blob:')) URL.revokeObjectURL(this.url);
    this.url = undefined;
  }

  clear() {
    this.decoder?.close();
    if (this.canvas) this.canvas.hidden = true;
    this.timing = undefined;
    this.stats = new PreviewStats();
    this.rejected = false;
    this.revoke();
    this.pending = undefined;
    this.decoding = false;
  }

  show(image: PreviewImage, timing?: FrameTiming) {
    if (!this.display) return;
    if (this.decoding) {
      this.pending = { image, timing };
      return;
    }
    const packet = typeof image !== 'string' && usbPacket(image);
    if (packet && packet.timing.mode === 'USB H.264') {
      if (this.rejected) return;
      this.decoder ??= new USBDecoder(this.draw, () => {
        this.rejected = true;
      });
      this.decoder.push(packet);
      return;
    }
    this.decoder?.close();
    this.timing = packet ? packet.timing : timing;
    const url =
      typeof image === 'string'
        ? (image.startsWith('iVBORw0KGgo')
            ? 'data:image/png;base64,'
            : 'data:image/jpeg;base64,') + image
        : URL.createObjectURL(
            new Blob([packet ? packet.data : image], {
              type:
                new Uint8Array(image)[0] === 137 ? 'image/png' : 'image/jpeg',
            }),
          );
    if (this.url === url) {
      // The same screenshot may still be mounted underneath the USB
      // surface. No load event will fire when that fallback returns.
      if (this.canvas && !this.canvas.hidden) this.decoded();
      return;
    }
    this.revoke();
    this.url = url;
    this.decoding = true;
    this.display.src = url;
  }

  failed = () => {
    this.timing = undefined;
    this.decoded();
  };

  decoded = () => {
    if (this.canvas) this.canvas.hidden = true;
    if (this.timing) this.stats.presented(this.timing);
    this.timing = undefined;
    this.decoding = false;
    const next = this.pending;
    this.pending = undefined;
    if (next) this.show(next.image, next.timing);
  };
}
