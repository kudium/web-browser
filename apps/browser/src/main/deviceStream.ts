import { spawn, type ChildProcessByStdio } from 'child_process';
import type { Readable, Writable } from 'stream';
import { app, systemPreferences } from 'electron';
import fs from 'fs';
import { EmulatorFrames, emulatorSource } from './emulatorStream';
import { iphoneScreen } from './iphoneScreen';
import type { PhoneKind } from '../browser/devices';
import path from 'path';

type Frame = { width: number; height: number; bytes: Buffer };

// Stdout is a byte stream. Bound allocations before trusting a frame header.
export class VideoFrames {
  private header = Buffer.alloc(12);
  private used = 0;
  private frame?: Frame;
  push(chunk: Buffer, emit: (frame: Frame) => void) {
    while (chunk.length) {
      const target = this.frame?.bytes ?? this.header;
      const n = chunk.copy(target, this.used);
      chunk = chunk.subarray(n);
      this.used += n;
      if (this.used !== target.length) return;
      this.used = 0;
      if (this.frame) {
        emit(this.frame);
        this.frame = undefined;
      } else {
        const length = this.header.readUInt32BE(0),
          width = this.header.readUInt32BE(4),
          height = this.header.readUInt32BE(8);
        if (
          !length ||
          length > 4 * 1024 * 1024 ||
          !width ||
          !height ||
          width > 8192 ||
          height > 8192
        )
          throw Error('Invalid USB video frame.');
        this.frame = { width, height, bytes: Buffer.allocUnsafe(length) };
      }
    }
  }
}

// One producer per connection. Keep only the latest complete image, never
// a queue of old frames or a recording. The UI pulls at its own pace.
export class DeviceStream {
  private close?: () => void;
  private latest?: Frame;
  private displayed?: Frame;
  private newest?: { frame: Frame; at: number; still?: Buffer };
  // Peek without consuming the panel's next frame. The producer repeats an
  // unchanged screen about once a second, so an older frame means a stall.
  still() {
    const newest = this.newest;
    if (!this.close || !newest || performance.now() - newest.at > 1500) return;
    // KDVJ packets carry 20 bytes of timing before a complete JPEG.
    const { bytes } = newest.frame;
    if (bytes.length > 24 && bytes.toString('latin1', 0, 4) === 'KDVJ')
      return (newest.still ??= bytes.subarray(24));
  }
  // A static emulator emits no frames. Prime a new viewer once, preferring
  // any newer frame that arrived since the last read.
  replay() {
    this.latest ??= this.displayed;
    if (this.latest) this.wake?.();
  }
  private wake?: () => void;
  private started = false;
  readonly wireless: boolean;
  private timer?: ReturnType<typeof setTimeout>;
  private constructor(
    source:
      | ChildProcessByStdio<Writable, Readable, null>
      | NonNullable<Awaited<ReturnType<typeof emulatorSource>>>
      | NonNullable<Awaited<ReturnType<typeof iphoneScreen>>>,
  ) {
    const phone = 'wireless' in source ? source : undefined;
    this.wireless = !!phone;
    const android = 'stream' in source && !phone;
    const stop = () => this.stop();
    this.timer = setTimeout(stop, 12000);
    const input = 'stream' in source ? source.stream : source.stdout;
    const frames =
      'native' in source && !source.native
        ? new EmulatorFrames()
        : new VideoFrames();
    if ('stream' in source) {
      this.close = source.close;
    } else {
      this.close = () => source.kill();
      source.once('error', stop);
      source.once('exit', stop);
      source.stdin.on('error', stop);
    }
    input.on('error', stop);
    input.once('close', stop);
    input.once('end', stop);
    input.on('data', (data: Buffer) => {
      if (!this.close) return;
      try {
        frames.push(data, (frame) => {
          if (phone) {
            // The phone's clock can differ. Time the remaining steps here.
            if (frame.bytes.length > 24)
              frame.bytes.writeBigUInt64BE(BigInt(Date.now()), 16);
            phone.received();
          }
          this.latest = frame;
          this.newest = { frame, at: performance.now() };
          if (!this.started) {
            this.started = true;
            clearTimeout(this.timer);
            // Android only emits on screen changes. Silence is normal.
            this.timer = android ? undefined : setTimeout(stop, 3000);
          }
          this.timer?.refresh();
          this.wake?.();
        });
      } catch {
        stop();
      }
    });
  }
  /** Wi-Fi iPhone video from the control runner. */
  static async phone(id: string, stateDir: string, signal: AbortSignal) {
    const source = await iphoneScreen(id, stateDir, signal);
    return source ? new DeviceStream(source) : undefined;
  }
  static async open(
    id: string,
    name: string,
    signal: AbortSignal,
    kind: PhoneKind = 'device',
    usbVideo?: 'h264' | 'jpeg',
  ) {
    if (process.platform !== 'darwin' || signal.aborted) return;
    const file = 'assets/native/kudiumbrowser-device-stream';
    const executable = [
      path.join(process.resourcesPath, file),
      path.join(app.getAppPath(), file),
      ...(!app.isPackaged
        ? [path.resolve(app.getAppPath(), '../../', file)]
        : []),
    ].find((candidate) => fs.existsSync(candidate));
    if (kind === 'emulator') {
      const source = await emulatorSource(id, signal, executable);
      return source ? new DeviceStream(source) : undefined;
    }
    if (!id || !/^[a-f0-9-]+$/i.test(id)) return;
    if (!executable) return;
    if (kind === 'device') {
      const permission = systemPreferences.getMediaAccessStatus('camera');
      if (
        permission !== 'granted' &&
        (permission !== 'not-determined' ||
          !(await systemPreferences.askForMediaAccess('camera')))
      )
        return;
    }
    if (signal.aborted) return;
    const child = spawn(
      executable,
      kind === 'simulator'
        ? ['--simulator']
        : usbVideo === 'h264'
          ? ['--usb-h264']
          : usbVideo === 'jpeg'
            ? ['--usb-jpeg']
            : [],
      { stdio: ['pipe', 'pipe', 'ignore'] },
    );
    const stream = new DeviceStream(child);
    child.stdin.write(
      kind === 'simulator'
        ? id + '\n'
        : id + '\n' + name.replace(/[\r\n]/g, '') + '\n',
    );
    return stream;
  }
  get closed() {
    return !this.close;
  }
  get live() {
    return !!this.close && this.started;
  }
  async read(signal: AbortSignal) {
    if (!this.close || this.wake) return;
    signal.throwIfAborted();
    if (!this.latest)
      await new Promise<void>((resolve) => {
        const done = () => {
          this.wake = undefined;
          signal.removeEventListener('abort', done);
          resolve();
        };
        this.wake = done;
        signal.addEventListener('abort', done, { once: true });
      });
    signal.throwIfAborted();
    const frame = (this.displayed = this.latest);
    this.latest = undefined;
    return frame;
  }
  stop() {
    clearTimeout(this.timer);
    this.latest = this.displayed = this.newest = undefined;
    const close = this.close;
    this.close = undefined;
    close?.();
    this.wake?.();
  }
}
