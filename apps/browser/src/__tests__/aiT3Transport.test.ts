/** @jest-environment node */
import { T3Rpc, t3LocalOrigin } from '../main/aiT3Transport';
class Socket extends EventTarget {
  readyState = 0;
  sent: any[] = [];
  constructor() {
    super();
    queueMicrotask(() => {
      this.readyState = 1;
      this.dispatchEvent(new Event('open'));
    });
  }
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  close() {
    this.readyState = 3;
    this.dispatchEvent(new Event('close'));
  }
  receive(frame: any) {
    this.dispatchEvent(
      new MessageEvent('message', { data: JSON.stringify(frame) }),
    );
  }
}
function fixture() {
  let socket: Socket;
  const request: any = jest.fn(
    async () => new Response(JSON.stringify({ ticket: 'synthetic' })),
  );
  const rpc = new T3Rpc(
    {
      origin: 'http://localhost:3773',
      token: 'private-token',
      sessionId: 'session',
      expiresAt: Date.now() + 3600000,
    },
    request,
    (url) => {
      expect(url).not.toContain('private-token');
      expect(url).toContain('orchestrationProtocol=2');
      socket = new Socket();
      return socket as any;
    },
  );
  return { rpc, request, socket: () => socket! };
}
const tick = () => new Promise((resolve) => setImmediate(resolve));
test('only authenticated loopback servers are accepted', () => {
  expect(t3LocalOrigin('http://127.0.0.1:3773')).toBe('http://127.0.0.1:3773');
  for (const url of [
    'http://evil.test',
    'http://user:password@localhost',
    'http://localhost/path',
    'file:///tmp/server',
  ])
    expect(() => t3LocalOrigin(url)).toThrow();
});
test('ticket authentication, batched JSON-RPC replies and streamed chunks use one connection', async () => {
  const f = fixture();
  await f.rpc.connect();
  const values: any[] = [];
  const first = f.rpc.call('server.getConfig', {});
  const stream = f.rpc.call(
    'orchestration.subscribeThread',
    { threadId: 'owned' },
    undefined,
    (v) => values.push(v),
  );
  await tick();
  const requests = f.socket().sent.filter((v) => v._tag === 'Request');
  f.socket().receive([
    {
      _tag: 'Chunk',
      requestId: requests[1].id,
      values: [{ kind: 'snapshot' }],
    },
    {
      _tag: 'Exit',
      requestId: requests[0].id,
      exit: { _tag: 'Success', value: { providers: [] } },
    },
  ]);
  expect(await first).toEqual({ providers: [] });
  expect(values).toEqual([{ kind: 'snapshot' }]);
  expect(f.socket().sent.some((v) => v._tag === 'Ack')).toBe(true);
  f.socket().receive({
    _tag: 'Exit',
    requestId: requests[1].id,
    exit: { _tag: 'Success', value: null },
  });
  await stream;
  expect(f.request).toHaveBeenCalledTimes(1);
  f.rpc.dispose();
});
test('Stop interrupts only its RPC request and removes pending callbacks', async () => {
  const f = fixture();
  await f.rpc.connect();
  const controller = new AbortController();
  const pending = f.rpc.call(
    'orchestration.subscribeThread',
    {},
    controller.signal,
    () => {},
  );
  await tick();
  controller.abort();
  await expect(pending).rejects.toThrow('stopped');
  expect(f.socket().sent.filter((v) => v._tag === 'Interrupt')).toHaveLength(1);
  f.rpc.dispose();
});
test('broken and oversized frames fail promptly without exposing the payload', async () => {
  const f = fixture();
  await f.rpc.connect();
  const pending = f.rpc.call('server.getConfig', {});
  await tick();
  f.socket().dispatchEvent(
    new MessageEvent('message', { data: 'secret '.repeat(1200000) }),
  );
  await expect(pending).rejects.toThrow('incompatible');
  f.rpc.dispose();
});
