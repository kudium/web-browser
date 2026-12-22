import { spawn } from 'child_process';
import { createInterface } from 'readline';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import http2 from 'http2';

// Use the emulator's own discovery record for this console serial. Never
// activate or reconfigure a listener, or attach to a default emulator.
async function endpoint(serial: string) {
  const consolePort = /^emulator-(\d{1,5})$/.exec(serial)?.[1];
  if (!consolePort) return;
  const dir = path.join(
    os.homedir(),
    'Library/Caches/TemporaryItems/avd/running',
  );
  const matches = [];
  for (const name of await fs.readdir(dir)) {
    const pid = /^pid_(\d+)(?:_info)?\.ini$/.exec(name)?.[1];
    if (!pid) continue;
    try {
      process.kill(Number(pid), 0);
      const file = path.join(dir, name);
      const stat = await fs.lstat(file);
      if (
        !stat.isFile() ||
        stat.uid !== process.getuid?.() ||
        stat.size > 65536
      )
        continue;
      const config = await fs.readFile(file, 'utf8');
      if (/^port\.serial=(\d+)$/m.exec(config)?.[1] !== consolePort) continue;
      const port = Number(/^grpc\.port=(\d+)$/m.exec(config)?.[1]);
      const token = /^grpc\.token=([^\r\n]+)$/m.exec(config)?.[1];
      if (port > 0 && port <= 65535 && token) matches.push({ port, token });
    } catch {
      /* The emulator may have just shut down. */
    }
  }
  if (matches.length === 1) return matches[0];
}

// android.emulation.control.Image, defined by the Android SDK in
// emulator/lib/emulator_controller.proto.
function* fields(message: Buffer): Generator<[number, Buffer | number]> {
  let offset = 0;
  const number = () => {
    let result = 0;
    for (let i = 0; i < 10 && offset < message.length; i++) {
      const byte = message[offset++];
      result += (byte & 127) * 2 ** (7 * i);
      if (byte < 128) return result;
    }
    throw Error('Invalid emulator varint');
  };
  while (offset < message.length) {
    const tag = number();
    switch (tag % 8) {
      case 0:
        yield [tag, number()];
        break;
      case 1:
        offset += 8;
        break;
      case 2: {
        const size = number();
        if (size > message.length - offset)
          throw Error('Invalid emulator image');
        yield [tag, message.subarray(offset, offset + size)];
        offset += size;
        break;
      }
      case 5:
        offset += 4;
        break;
      default:
        throw Error('Unexpected emulator field');
    }
    if (offset > message.length) throw Error('Truncated emulator message');
  }
}
export function unpackPng(message: Buffer) {
  for (const [tag, bytes] of fields(message)) {
    if (tag !== 34 || typeof bytes === 'number') continue;
    if (!bytes.length) return;
    if (bytes.length < 33) throw Error('Invalid emulator image');
    const width = bytes.readUInt32BE(16),
      height = bytes.readUInt32BE(20);
    if (
      bytes.readUInt32BE(0) !== 0x89504e47 ||
      bytes.readUInt32BE(12) !== 0x49484452 ||
      !width ||
      !height ||
      width > 2048 ||
      height > 2048
    )
      throw Error('Invalid emulator PNG');
    return { bytes, width, height };
  }
}

export function surfaceSize(message: Buffer, handle: string) {
  for (const [tag, format] of fields(message)) {
    if (tag !== 10 || typeof format === 'number') continue;
    const values = new Map(fields(format));
    const transport = values.get(50);
    if (!Buffer.isBuffer(transport)) return;
    const channel = new Map(fields(transport));
    const region = channel.get(18);
    if (
      channel.get(8) !== 1 ||
      !Buffer.isBuffer(region) ||
      region.toString() !== handle
    )
      return;
    const width = values.get(24),
      height = values.get(32);
    if (
      values.get(8) !== 1 ||
      typeof width !== 'number' ||
      typeof height !== 'number' ||
      width < 1 ||
      height < 1 ||
      width > 1080 ||
      height > 1080
    )
      return;
    return { width, height };
  }
}

export class EmulatorPackets {
  constructor(private limit: number) {}
  private header = Buffer.alloc(5);
  private body?: Buffer;
  private used = 0;
  push(chunk: Buffer, emit: (message: Buffer) => void) {
    while (chunk.length) {
      const target = this.body ?? this.header;
      const n = chunk.copy(target, this.used);
      chunk = chunk.subarray(n);
      this.used += n;
      if (this.used !== target.length) return;
      this.used = 0;
      if (this.body) {
        const packet = this.body;
        this.body = undefined;
        emit(packet);
      } else {
        const size = this.header.readUInt32BE(1);
        if (this.header[0] !== 0 || !size || size > this.limit)
          throw Error('Invalid emulator packet');
        this.body = Buffer.allocUnsafe(size);
      }
    }
  }
}

export class EmulatorFrames {
  private packets = new EmulatorPackets(5 * 1024 * 1024);
  push(
    chunk: Buffer,
    emit: (frame: NonNullable<ReturnType<typeof unpackPng>>) => void,
  ) {
    this.packets.push(chunk, (message) => {
      const frame = unpackPng(message);
      if (!frame) throw Error('Emulator display inactive');
      emit(frame);
    });
  }
}

type Address = NonNullable<Awaited<ReturnType<typeof endpoint>>>;
function subscribe(address: Address, handle?: string) {
  const client = http2.connect('http://127.0.0.1:' + address.port, {
    settings: { initialWindowSize: 4 * 1024 * 1024 },
  });
  client.on('error', () => client.destroy());
  client.once('connect', () => {
    if (!client.destroyed) client.setLocalWindowSize(4 * 1024 * 1024);
  });
  const stream = client.request({
    ':method': 'POST',
    ':path': '/android.emulation.control.EmulatorController/streamScreenshot',
    'content-type': 'application/grpc',
    te: 'trailers',
    authorization: 'Bearer ' + address.token,
  });
  client.once('close', () => stream.destroy());
  const format = [0x18, 0xb8, 8, 0x20, 0xb8, 8]; // max width and height 1080
  // ImageFormat.RGBA8888 + ImageTransport.MMAP, or in-band PNG.
  if (handle)
    format.push(
      8,
      1,
      50,
      handle.length + 4,
      8,
      1,
      18,
      handle.length,
      ...Buffer.from(handle),
    );
  stream.end(Buffer.from([0, 0, 0, 0, format.length, ...format]));
  return { stream, close: () => client.destroy(), native: false };
}

// Only switch to the native producer after receiving image data. Older SDKs
// may reject MMAP or send inline pixels instead, so retain the PNG stream.
function sharedSource(
  address: Address,
  executable: string,
  signal: AbortSignal,
) {
  const helper = spawn(executable, ['--emulator'], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  return new Promise<
    | { stream: typeof helper.stdout; close: () => void; native: true }
    | undefined
  >((resolve) => {
    let source: ReturnType<typeof subscribe> | undefined;
    let stopped = false,
      busy = false;
    let pending: ReturnType<typeof surfaceSize>;
    const packets = new EmulatorPackets(4096);
    const timer = setTimeout(close, 2200);
    let encoding: ReturnType<typeof setTimeout> | undefined;
    function close() {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      clearTimeout(encoding);
      signal.removeEventListener('abort', close);
      source?.close();
      helper.stdin.end();
      helper.stdout.destroy();
      resolve(undefined);
    }
    function flush() {
      if (stopped || busy || !pending) return;
      // Never queue stale dimensions. The mapped surface holds only the
      // newest frame. Start a deadline only while the encoder owes a reply.
      busy = true;
      encoding = setTimeout(close, 3000);
      helper.stdin.write(pending.width + ' ' + pending.height + '\n');
      pending = undefined;
    }
    signal.addEventListener('abort', close, { once: true });
    helper.once('error', close);
    helper.once('exit', close);
    helper.stdin.on('error', close);
    helper.stderr.on('error', close);
    helper.stdout.on('error', close);
    helper.stdout.once('readable', () => {
      if (!helper.stdout.readableLength || stopped) return close();
      clearTimeout(timer);
      resolve({ stream: helper.stdout, close, native: true });
    });
    createInterface({ input: helper.stderr })
      .on('error', close)
      .on('line', (line) => {
        if (stopped) return;
        if (source) {
          if (line) return close();
          clearTimeout(encoding);
          busy = false;
          flush();
          return;
        }
        if (!/^\/kud-[A-F0-9-]{24}$/.test(line)) return close();
        try {
          source = subscribe(address, line);
          source.stream
            .on('error', close)
            .once('close', close)
            .once('end', close);
          source.stream.on('data', (chunk: Buffer) => {
            try {
              packets.push(chunk, (packet) => {
                pending = surfaceSize(packet, line);
                if (!pending) throw Error('No shared display');
                flush();
              });
            } catch {
              close();
            }
          });
        } catch {
          close();
        }
      });
  });
}

export async function emulatorSource(
  serial: string,
  signal: AbortSignal,
  executable?: string,
) {
  const address = await endpoint(serial);
  if (!address || signal.aborted) return;
  const shared =
    executable && (await sharedSource(address, executable, signal));
  if (signal.aborted) return;
  return shared || subscribe(address);
}
