import fs from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

export type T3Access = {
  origin: string;
  token: string;
  sessionId: string;
  expiresAt: number;
  environmentId?: string;
};
export function t3LocalOrigin(value: unknown) {
  if (typeof value !== 'string')
    throw new Error('Start T3 Code on this computer first.');
  const url = new URL(value);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw new Error('T3 Code must use an authenticated local server.');
  return url.origin;
}
export function t3Command(executable: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) =>
    execFile(
      executable,
      args,
      { timeout: 10000, maxBuffer: 256 * 1024, windowsHide: true },
      (error, stdout) => {
        if (error)
          reject(
            new Error(
              'Could not connect to T3 Code. Start its local server and retry.',
            ),
          );
        else resolve(stdout);
      },
    ),
  );
}

/** Small Effect JSON-RPC wire adapter, no orchestration or provider credentials copied. */
export class T3Rpc {
  private socket?: WebSocket;
  private connecting?: Promise<void>;
  private disposed = false;
  private id = 0;
  private pending = new Map<
    string,
    {
      resolve: (value: any) => void;
      reject: (error: Error) => void;
      receive?: (value: any) => void;
      cleanup: () => void;
    }
  >();
  private ping?: ReturnType<typeof setInterval>;
  private inboundAt = 0;
  constructor(
    private access: T3Access,
    private request: typeof fetch = fetch,
    private makeSocket = (url: string) => new WebSocket(url),
  ) {}
  async projects(
    signal: AbortSignal,
  ): Promise<Array<{ id: string; workspaceRoot: string }>> {
    const response = await this.request(`${this.access.origin}/api/projects`, {
      headers: { Authorization: `Bearer ${this.access.token}` },
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (!response.ok)
      throw new Error(
        'T3 Code could not list its linked projects. Reconnect and retry.',
      );
    const reader = response.body?.getReader();
    if (!reader) throw new Error('T3 Code returned an invalid project list.');
    let bytes = 0,
      text = '';
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 8 * 1024 * 1024)
          throw new Error('T3 project list exceeds the size limit.');
        text += decoder.decode(value, { stream: true });
      }
      text += decoder.decode();
      const data = JSON.parse(text);
      if (!Array.isArray(data.projects))
        throw new Error('T3 Code returned an invalid project list.');
      return data.projects.filter(
        (p: any) =>
          !p.deletedAt &&
          typeof p.id === 'string' &&
          typeof p.workspaceRoot === 'string',
      );
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  }
  private fail(error: Error) {
    this.pending.forEach((entry) => {
      entry.cleanup();
      entry.reject(error);
    });
    this.pending.clear();
  }
  async connect() {
    if (this.disposed) throw new Error('T3 Code connection is closed.');
    if (this.socket?.readyState === 1) return;
    if (this.connecting) return this.connecting;
    this.connecting = (async () => {
      const response = await this.request(
        `${this.access.origin}/api/auth/websocket-ticket/rpc`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.access.token}`,
            'Content-Type': 'application/json',
          },
          body: '{}',
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
        },
      );
      if (!response.ok)
        throw new Error(
          `T3 Code connection was rejected (${response.status}). Reconnect to T3 Code.`,
        );
      const data = await response.json();
      if (typeof data.ticket !== 'string' || data.ticket.length > 4096)
        throw new Error('T3 Code returned an incompatible connection ticket.');
      const url = new URL('/ws', this.access.origin);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('wsTicket', data.ticket);
      url.searchParams.set('orchestrationProtocol', '2');
      if (this.disposed) throw new Error('T3 Code connection is closed.');
      const socket = this.makeSocket(url.href);
      this.socket = socket;
      socket.addEventListener('message', (event) => {
        this.inboundAt = Date.now();
        try {
          if (
            typeof event.data !== 'string' ||
            event.data.length > 8 * 1024 * 1024
          )
            throw new Error('T3 Code response exceeds the size limit.');
          const frame = JSON.parse(event.data);
          for (const item of Array.isArray(frame) ? frame : [frame])
            this.receive(item);
        } catch {
          this.fail(new Error('T3 Code returned an incompatible response.'));
          socket.close();
        }
      });
      socket.addEventListener('close', () => {
        clearInterval(this.ping);
        this.fail(
          new Error(
            'T3 Code connection interrupted. Reconnect before continuing.',
          ),
        );
      });
      socket.addEventListener('error', () =>
        this.fail(
          new Error(
            'T3 Code connection failed. Check that its local server is running.',
          ),
        ),
      );
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          socket.close();
          reject(new Error('T3 Code did not connect within 10 seconds.'));
        }, 10000);
        const cleanup = () => {
          clearTimeout(timer);
          socket.removeEventListener('open', open);
          socket.removeEventListener('error', failed);
          socket.removeEventListener('close', failed);
        };
        const open = () => {
          cleanup();
          resolve();
        };
        const failed = () => {
          cleanup();
          reject(new Error('T3 Code connection failed.'));
        };
        socket.addEventListener('open', open, { once: true });
        socket.addEventListener('error', failed, { once: true });
        socket.addEventListener('close', failed, { once: true });
      });
      this.inboundAt = Date.now();
      clearInterval(this.ping);
      this.ping = setInterval(() => {
        if (Date.now() - this.inboundAt > 20000) {
          socket.close();
          return;
        }
        if (socket.readyState === 1) socket.send('{"_tag":"Ping"}');
      }, 5000);
      this.ping.unref?.();
    })().finally(() => {
      this.connecting = undefined;
    });
    return this.connecting;
  }
  private receive(frame: any) {
    if (frame?._tag === 'Ping') {
      this.socket?.send('{"_tag":"Pong"}');
      return;
    }
    if (frame?._tag === 'Pong') return;
    const id = String(frame?.requestId);
    const entry = this.pending.get(id);
    if (!entry) return;
    if (frame._tag === 'Chunk') {
      for (const value of frame.values || []) entry.receive?.(value);
      this.socket?.send(JSON.stringify({ _tag: 'Ack', requestId: id }));
      return;
    }
    if (frame._tag === 'Exit') {
      entry.cleanup();
      this.pending.delete(id);
      if (frame.exit?._tag === 'Success') entry.resolve(frame.exit.value);
      else
        entry.reject(
          new Error(
            'T3 Code rejected this operation. Check its permissions and provider setup.',
          ),
        );
    }
  }
  async call(
    method: string,
    payload: unknown,
    signal?: AbortSignal,
    receive?: (value: any) => void,
  ) {
    await this.connect();
    signal?.throwIfAborted();
    const id = String(++this.id);
    return new Promise<any>((resolve, reject) => {
      const deadline = receive
        ? undefined
        : setTimeout(
            () => abort(new Error('T3 Code did not answer within 15 seconds.')),
            15000,
          );
      const cleanup = () => {
        clearTimeout(deadline);
        signal?.removeEventListener('abort', cancel);
      };
      const abort = (error: Error) => {
        cleanup();
        this.pending.delete(id);
        if (this.socket?.readyState === 1)
          this.socket.send(
            JSON.stringify({
              _tag: 'Interrupt',
              requestId: id,
              interruptors: [],
            }),
          );
        reject(error);
      };
      const cancel = () => abort(new Error('T3 Code request stopped.'));
      signal?.addEventListener('abort', cancel, { once: true });
      this.pending.set(id, { resolve, reject, receive, cleanup });
      try {
        this.socket!.send(
          JSON.stringify({
            _tag: 'Request',
            id,
            tag: method,
            payload,
            headers: [],
          }),
        );
      } catch {
        abort(
          new Error(
            'T3 Code connection interrupted. Reconnect before continuing.',
          ),
        );
      }
    });
  }
  dispose() {
    this.disposed = true;
    clearInterval(this.ping);
    this.fail(new Error('T3 Code connection closed.'));
    this.socket?.close();
  }
}

export async function t3LocalAccess(
  home = process.env.T3CODE_HOME || path.join(os.homedir(), '.t3'),
  executable = process.env.KUDIUM_T3_BINARY ||
    [
      path.join(os.homedir(), '.local/bin/t3'),
      '/opt/homebrew/bin/t3',
      '/usr/local/bin/t3',
    ].find((p) => fs.existsSync(p)) ||
    't3',
): Promise<T3Access> {
  let runtime: any;
  try {
    runtime = JSON.parse(
      fs.readFileSync(path.join(home, 'userdata/server-runtime.json'), 'utf8'),
    );
    process.kill(runtime.pid, 0);
  } catch {
    throw new Error(
      'Start T3 Code’s local server first, then choose T3 Code again.',
    );
  }
  const origin = t3LocalOrigin(runtime.origin);
  const scopes = [
    'orchestration:read',
    'orchestration:operate',
    'settings:write',
    'source-control:write',
    'providers:manage',
  ];
  const raw = await t3Command(executable, [
    'auth',
    'session',
    'issue',
    '--base-dir',
    home,
    '--json',
    '--ttl',
    '1h',
    '--label',
    'Kudium Browser',
    ...scopes.flatMap((scope) => ['--scope', scope]),
  ]);
  let issued: any;
  try {
    issued = JSON.parse(raw);
  } catch {
    throw new Error('T3 Code returned incompatible local authentication.');
  }
  if (
    typeof issued.token !== 'string' ||
    typeof issued.sessionId !== 'string' ||
    !Number.isFinite(Date.parse(issued.expiresAt))
  )
    throw new Error('T3 Code returned invalid local authentication.');
  return {
    origin,
    token: issued.token,
    sessionId: issued.sessionId,
    expiresAt: Date.parse(issued.expiresAt),
    environmentId: createHash('sha256')
      .update(path.resolve(home))
      .digest('hex'),
  };
}
export async function t3Revoke(
  access: T3Access,
  home = process.env.T3CODE_HOME || path.join(os.homedir(), '.t3'),
) {
  const executable =
    process.env.KUDIUM_T3_BINARY ||
    [
      path.join(os.homedir(), '.local/bin/t3'),
      '/opt/homebrew/bin/t3',
      '/usr/local/bin/t3',
    ].find((p) => fs.existsSync(p)) ||
    't3';
  await t3Command(executable, [
    'auth',
    'session',
    'revoke',
    access.sessionId,
    '--base-dir',
    home,
  ]).catch(() => {});
}
