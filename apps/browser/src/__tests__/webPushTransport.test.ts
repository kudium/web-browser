/** @jest-environment node */
import { randomBytes } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { PushTransport } from '../main/webPushTransport';

const scope = 'https://notify.test/inbox/';
const owner = { group: 'work', profile: 'alice', space: 'default' };
const token = () => randomBytes(32).toString('base64url');
const endpoint = () => ({ id: token(), expires: Date.now() + 60000 });
const service = 'http://127.0.0.1:4321';
const key = 'application-key';
const storage = {
  isEncryptionAvailable: () => true,
  encryptString: (value: string) => Buffer.from(value),
  decryptString: (value: Buffer) => value.toString(),
};
let root: string;
let push: PushTransport;
let register: jest.Mock;
let requests: jest.SpyInstance;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'push-transport-'));
  register = jest.fn(async () => Response.json(endpoint(), { status: 201 }));
  requests = jest
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (url, options) => {
      const target = String(url);
      if (!target.startsWith(service + '/v1/push/'))
        throw Error('Unexpected service');
      if (options?.method === 'DELETE')
        return new Response(null, { status: 204 });
      if (target.endsWith('/subscriptions')) return register();
      if (target.endsWith('/inbox'))
        return new Promise<Response>((resolve) => {
          options?.signal?.addEventListener(
            'abort',
            () => resolve(Response.json([])),
            { once: true },
          );
        });
      throw Error('Unexpected request');
    });
  push = new PushTransport(
    storage,
    path.join(root, 'test.bin'),
    jest.fn(),
    service,
  );
});
afterEach(() => {
  push.dispose();
  jest.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

test('keeps subscriptions separate by profile and scope and shares a single receiver', async () => {
  push.start();
  const subscribe = () => push.subscribe(owner, scope, key, () => true);
  const [a, b] = await Promise.all([subscribe(), subscribe()]);
  expect(a).toBe(b);
  expect(register).toHaveBeenCalledTimes(1);
  const second = await push.subscribe(
    { ...owner, profile: 'bob' },
    scope,
    key,
    () => true,
  );
  expect(second.id).not.toEqual(a.id);
  expect(push.get(owner.profile, scope + 'more/')).toBeUndefined();
  expect(
    requests.mock.calls.filter(([url]) => url.endsWith('/inbox')),
  ).toHaveLength(1);
  const visible = JSON.stringify(push.publicData(a));
  expect(visible).not.toContain(a.privateKey);
  expect(visible).not.toContain(
    requests.mock.calls[0][1].headers.Authorization.slice(7),
  );
  push.remove((sub) => sub.profile === owner.profile);
  expect(push.get(owner.profile, scope)).toBeUndefined();
  expect(push.get('bob', scope)).toBe(second);
});

test.each(['permission revoked', 'tab changed'])(
  'discards a late registration after %s',
  async (reason) => {
    push.start();
    let finish!: (value: Response) => void;
    register.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
    );
    let valid = true;
    const pending = push.subscribe(owner, scope, key, () => valid);
    if (reason === 'tab changed') valid = false;
    else push.remove((sub) => sub.profile === owner.profile);
    const stale = endpoint();
    finish(Response.json(stale, { status: 201 }));
    await expect(pending).rejects.toThrow('Website changed');
    expect(push.get(owner.profile, scope)).toBeUndefined();
    expect(requests).toHaveBeenCalledWith(
      service + '/v1/push/subscriptions/' + stale.id,
      expect.objectContaining({ method: 'DELETE' }),
    );
    expect(fs.readdirSync(root)).toHaveLength(0);
  },
);

test('makes no requests or plaintext fallback when secure storage is unavailable', async () => {
  jest.spyOn(storage, 'isEncryptionAvailable').mockReturnValue(false);
  push.start();
  await expect(push.subscribe(owner, scope, key, () => true)).rejects.toThrow(
    'Push unavailable',
  );
  expect(requests).not.toHaveBeenCalled();
  expect(fs.readdirSync(root)).toHaveLength(0);
});
