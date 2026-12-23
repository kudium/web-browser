import { spawn, type ChildProcess } from 'child_process';
import { createInterface } from 'readline';
import { setTimeout as wait } from 'timers/promises';
import os from 'os';
import path from 'path';
import {
  hubEntry,
  ensureDeviceTool,
  nodeBinary,
  toolsPath,
} from './deviceSetup';

type Platform = 'android' | 'ios';
type Point = { x: number; y: number };

// Input only. Keep the native display path, avoid an extra video decoder and
// never put the local Hub's session token in renderer data or socket URLs.
export function hubTouch(
  platform: Platform,
  phase: 'begin' | 'move' | 'end',
  { x, y }: Point,
) {
  if (![x, y].every((n) => Number.isFinite(n) && n >= 0 && n <= 1))
    throw Error('Invalid touch.');
  if (platform === 'ios')
    return Buffer.concat([
      Buffer.from([3]),
      Buffer.from(JSON.stringify({ type: phase, x, y })),
    ]);
  return JSON.stringify({
    type: 'touch',
    action: phase === 'begin' ? 'down' : phase === 'end' ? 'up' : 'move',
    x,
    y,
    pointerId: 0,
  });
}

export class ExpoInput {
  private child?: ChildProcess;
  private socket?: WebSocket;
  private lifetime = new AbortController();
  private admitted = false;
  constructor(
    private platform: Platform,
    private serial: string,
    private root: string,
  ) {}
  async start() {
    const node = nodeBinary();
    if (!node || this.lifetime.signal.aborted) return;
    try {
      await ensureDeviceTool('hub');
    } catch {
      // The existing controls remain live. Retry on the next connection.
      return;
    }
    if (this.lifetime.signal.aborted) return;
    const child = (this.child = spawn(
      node,
      [
        hubEntry,
        '--host',
        '127.0.0.1',
        '--port',
        '0',
        '--require-token',
        '--platform',
        this.platform,
        '--single-device',
        this.serial,
      ],
      {
        cwd: this.root,
        stdio: ['ignore', 'pipe', 'ignore'],
        env: {
          HOME: os.homedir(),
          PATH: toolsPath,
          TMPDIR: os.tmpdir(),
          LANG: 'en_US.UTF-8',
          ANDROID_HOME:
            process.env.ANDROID_HOME ||
            path.join(os.homedir(), 'Library/Android/sdk'),
          EXPO_DEVICE_HUB_STATE_DIR: path.join(this.root, 'hub'),
        },
      },
    ));
    child.once('exit', () => this.close());
    child.once('error', () => this.close());
    const timeout = setTimeout(() => this.close(), 30000);
    const lines = createInterface({ input: child.stdout });
    lines.on('error', () => this.close());
    let started = false;
    lines.on('line', (line) => {
      if (started || this.lifetime.signal.aborted) return;
      const match =
        /Local:\s+http:\/\/localhost:(\d{1,5})\/\?token=([a-zA-Z0-9._~-]+)/.exec(
          line,
        );
      if (!match) return;
      started = true;
      void this.connect(match[1], match[2]).then(
        () => clearTimeout(timeout),
        () => this.close(),
      );
    });
    this.lifetime.signal.addEventListener(
      'abort',
      () => clearTimeout(timeout),
      { once: true },
    );
  }
  private async connect(port: string, token: string) {
    const ios = this.platform === 'ios';
    const backend = ios ? 'serve-sim' : 'serve-emu';
    const base = '127.0.0.1:' + port + '/vendor/' + backend;
    const signal = this.lifetime.signal;
    if (ios) {
      const response = await fetch('http://' + base + '/grid/api/start', {
        method: 'POST',
        redirect: 'error',
        signal,
        headers: {
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ udid: this.serial }),
      });
      await response.body?.cancel();
      if (!response.ok) throw Error('Simulator input unavailable.');
    }
    const url =
      'ws://' +
      base +
      (ios ? '/helper/ws?' : '/ws?video=0&') +
      'device=' +
      encodeURIComponent(this.serial);
    // The Android helper can still be starting when the Hub starts listening.
    for (let attempt = 0; attempt < 8; attempt++) {
      signal.throwIfAborted();
      const ws = (this.socket = new WebSocket(url, [
        backend + '.token.' + token,
      ]));
      ws.binaryType = 'arraybuffer';
      const ready = await new Promise<boolean>((resolve) => {
        const admit = () => {
          this.admitted = true;
          resolve(true);
        };
        ws.onopen = () => {
          if (!ios) admit();
        };
        ws.onmessage = (e) => {
          if (
            ios &&
            e.data instanceof ArrayBuffer &&
            new Uint8Array(e.data)[0] === 0x83
          )
            admit();
          if (!ios && typeof e.data === 'string') {
            try {
              if (JSON.parse(e.data).ok === false) this.close();
            } catch {
              this.close();
            }
          }
        };
        ws.onclose = ws.onerror = () => {
          if (this.socket === ws && this.admitted) this.close();
          resolve(false);
        };
      });
      if (ready) return;
      ws.close();
      await wait(400, undefined, { signal });
    }
    throw Error('Device Hub input unavailable.');
  }
  get ready() {
    return this.admitted && this.socket?.readyState === 1;
  }
  touch(phase: 'begin' | 'move' | 'end', x: number, y: number) {
    if (!this.ready || !this.socket)
      throw Error('Device Hub disconnected. Try the gesture again.');
    this.socket.send(hubTouch(this.platform, phase, { x, y }));
  }
  send(from: Point, to: Point | undefined, signal: AbortSignal) {
    const socket = this.socket;
    if (!socket || !this.ready) return;
    return this.gesture(socket, from, to, signal);
  }
  private async gesture(
    socket: WebSocket,
    from: Point,
    to: Point | undefined,
    signal: AbortSignal,
  ) {
    signal.throwIfAborted();
    const write = (phase: 'begin' | 'move' | 'end', p: Point) => {
      if (socket.readyState !== 1)
        throw Error(
          'Device Hub disconnected. Check the screen before trying again.',
        );
      socket.send(hubTouch(this.platform, phase, p));
    };
    let last = from;
    write('begin', from);
    try {
      if (to)
        for (let step = 1; step <= 6; step++) {
          await wait(12, undefined, { signal });
          last = {
            x: from.x + ((to.x - from.x) * step) / 6,
            y: from.y + ((to.y - from.y) * step) / 6,
          };
          write('move', last);
        }
    } finally {
      write('end', last);
    }
  }
  close() {
    if (this.lifetime.signal.aborted) return;
    this.lifetime.abort();
    this.admitted = false;
    this.socket?.close();
    this.child?.kill();
  }
}
