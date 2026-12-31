import { createECDH, randomBytes } from 'crypto';
import fs from 'fs';
import { decrypt } from 'http_ece';
import type { SynchronousSecureStorage } from './secureStorage';
import { atomicStorageWrite, readStorageFile } from './storageFiles';

export type PushOwner = {
  profile: string;
  group: string;
  space: string;
  protectionGroup?: string;
};
export type PushScope = PushOwner & { scope: string };
export type Subscription = PushScope & {
  id: string;
  expires: number;
  applicationKey: string;
  privateKey: string;
  auth: string;
};
type Delivery = { id: string; subscription: string; payload: string };
const opaque = /^[A-Za-z0-9_-]{43}$/;
const service = 'https://browser.kudium.com';
const randomToken = () => randomBytes(32).toString('base64url');

export function decryptPush(sub: Subscription, payload: string) {
  if (!payload) return '';
  const bytes = Buffer.from(payload, 'base64url');
  if (bytes.length > 4096 || bytes.length < 103 || bytes[20] !== 65)
    throw Error('Invalid Web Push message');
  const privateKey = createECDH('prime256v1');
  privateKey.setPrivateKey(Buffer.from(sub.privateKey, 'base64url'));
  return decrypt(bytes, {
    version: 'aes128gcm',
    privateKey,
    authSecret: Buffer.from(sub.auth, 'base64url'),
  }).toString('base64url');
}

/** A single authenticated receive loop, regardless of tab count. Neither the
 * receiver token nor the message decryption key crosses into a website. */
export class PushTransport {
  private token = randomToken();
  private subscriptions: Subscription[] = [];
  private pending = new Map<
    string,
    { target: PushScope; task: Promise<Subscription> }
  >();
  private controller?: AbortController;
  private retry?: ReturnType<typeof setTimeout>;
  private backoff = 1000;
  private closed = false;
  private loaded = false;
  private seen = new Set<string>();

  constructor(
    private readonly storage: SynchronousSecureStorage,
    private readonly file: string,
    private readonly deliver: (
      sub: Subscription,
      payload: string,
    ) => Promise<void>,
    private readonly origin = service,
  ) {
    if (origin !== service && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
      throw Error('Invalid push service');
  }

  start() {
    if (
      this.loaded ||
      this.closed ||
      !this.storage.isEncryptionAvailable() ||
      this.storage.getSelectedStorageBackend?.() === 'basic_text'
    )
      return;
    if (fs.existsSync(this.file)) {
      const data = JSON.parse(
        this.storage.decryptString(readStorageFile(this.file, 2_000_000)),
      );
      if (
        data.version !== 1 ||
        !opaque.test(data.token) ||
        !Array.isArray(data.subscriptions)
      )
        throw Error('Invalid push settings');
      this.token = data.token;
      this.subscriptions = data.subscriptions.filter(
        (sub: Subscription) => sub.expires > Date.now(),
      );
    }
    this.loaded = true;
    this.receive();
  }

  private save(next: Subscription[]) {
    const data = JSON.stringify({
      version: 1,
      token: this.token,
      subscriptions: next,
    });
    atomicStorageWrite(this.file, this.storage.encryptString(data));
    this.subscriptions = next;
  }

  private async fetch(
    path: string,
    method: string,
    body?: string,
    signal?: AbortSignal,
  ) {
    return fetch(this.origin + '/v1/push/' + path, {
      method,
      body,
      redirect: 'error',
      credentials: 'omit',
      headers: { Authorization: 'Bearer ' + this.token },
      signal: signal || AbortSignal.timeout(10000),
    });
  }

  get(profile: string, scope: string) {
    return this.subscriptions.find(
      (sub) =>
        sub.profile === profile &&
        sub.scope === scope &&
        sub.expires > Date.now(),
    );
  }

  has(
    profile: string,
    origin: string,
    allowed?: (sub: Subscription) => boolean,
  ) {
    return this.subscriptions.some(
      (sub) =>
        sub.profile === profile &&
        sub.expires > Date.now() &&
        new URL(sub.scope).origin === origin &&
        (!allowed || allowed(sub)),
    );
  }

  publicData(sub: Subscription) {
    const pair = createECDH('prime256v1');
    pair.setPrivateKey(Buffer.from(sub.privateKey, 'base64url'));
    return {
      endpoint: this.origin + '/v1/push/send/' + sub.id,
      expirationTime: sub.expires,
      applicationKey: sub.applicationKey,
      keys: {
        auth: sub.auth,
        p256dh: pair.getPublicKey().toString('base64url'),
      },
    };
  }

  async subscribe(
    owner: PushOwner,
    scope: string,
    applicationKey: string,
    valid: () => boolean,
  ) {
    if (!this.loaded || this.closed || !valid())
      throw Error('Push unavailable');
    const key = JSON.stringify([owner.profile, scope]);
    const old = this.get(owner.profile, scope);
    if (old) return old;
    const pending = this.pending.get(key);
    if (pending) return pending.task;
    const target = { ...owner, scope };
    const create = async () => {
      const active = this.subscriptions.filter(
        (sub) => sub.expires > Date.now(),
      );
      if (active.length + this.pending.size >= 128)
        throw Error('Subscription limit');
      const response = await this.fetch(
        'subscriptions',
        'POST',
        applicationKey,
      );
      if (response.status !== 201) throw Error('Registration unavailable');
      const { id, expires } = (await response.json()) as {
        id: string;
        expires: number;
      };
      if (
        !opaque.test(id) ||
        !Number.isSafeInteger(expires) ||
        expires <= Date.now()
      )
        throw Error('Invalid subscription');
      try {
        if (!valid() || this.closed || this.pending.get(key)?.target !== target)
          throw Error('Website changed');
        const pair = createECDH('prime256v1');
        pair.generateKeys();
        const next = {
          ...owner,
          scope,
          applicationKey,
          id,
          expires,
          auth: randomBytes(16).toString('base64url'),
          privateKey: pair.getPrivateKey().toString('base64url'),
        };
        this.save([
          ...this.subscriptions.filter((sub) => sub.expires > Date.now()),
          next,
        ]);
        this.receive();
        return next;
      } catch (error) {
        this.forget(id);
        throw error;
      }
    };
    const task = create();
    this.pending.set(key, { target, task });
    try {
      return await task;
    } finally {
      if (this.pending.get(key)?.task === task) this.pending.delete(key);
    }
  }

  private forget(id: string) {
    void this.fetch('subscriptions/' + id, 'DELETE').catch(() => {});
  }

  remove(matches: (sub: PushScope) => boolean) {
    this.pending.forEach(({ target }, key) => {
      if (matches(target)) this.pending.delete(key);
    });
    const removed = this.subscriptions.filter(matches);
    if (!removed.length) return;
    const keep = this.subscriptions.filter((sub) => !removed.includes(sub));
    try {
      this.save(keep);
    } catch {
      // A failed local write must not interrupt site-data clearing or leave
      // the revoked subscription running. Still invalidate it on the server.
      this.subscriptions = keep;
      console.warn('Could not persist Web Push revocation.');
    }
    removed.forEach((sub) => this.forget(sub.id));
    if (!this.subscriptions.length) {
      this.controller?.abort();
      clearTimeout(this.retry);
      this.retry = undefined;
    }
  }

  private receive() {
    if (
      this.closed ||
      this.retry ||
      this.controller ||
      !this.subscriptions.length
    )
      return;
    const controller = new AbortController();
    this.controller = controller;
    const run = async () => {
      const existing = new Set<PushScope>(this.subscriptions);
      const signal = AbortSignal.any([
        controller.signal,
        AbortSignal.timeout(40000),
      ]);
      const response = await this.fetch('inbox', 'POST', undefined, signal);
      if (response.status === 410) {
        // The server has no unexpired subscriptions for this receiver. Leave
        // any new registrations made during the outstanding request alone.
        this.remove((sub) => existing.has(sub));
        throw Error('No active receiver');
      }
      if (!response.ok) throw Error('Push service unavailable');
      const batch = (await response.json()) as Delivery[];
      if (!Array.isArray(batch) || batch.length > 16)
        throw Error('Invalid push batch');
      for (const message of batch) {
        if (this.closed || controller.signal.aborted) return;
        if (
          !/^[a-f0-9-]{36}$/.test(message.id) ||
          !opaque.test(message.subscription)
        )
          throw Error('Invalid push id');
        const sub = this.subscriptions.find(
          (item) =>
            item.id === message.subscription && item.expires > Date.now(),
        );
        if (sub && !this.seen.has(message.id)) {
          // Unauthenticated payloads are discarded before waking any worker.
          let payload: string | undefined;
          try {
            payload = decryptPush(sub, message.payload);
          } catch {
            /* discard */
          }
          if (payload !== undefined) await this.deliver(sub, payload);
          this.seen.add(message.id);
        }
        const ack = await this.fetch('messages/' + message.id, 'DELETE');
        if (!ack.ok) throw Error('Push acknowledgement failed');
        this.seen.delete(message.id);
      }
    };
    const schedule = (delay: number) => {
      this.controller = undefined;
      if (!this.closed && this.subscriptions.length) {
        this.retry = setTimeout(() => {
          this.retry = undefined;
          this.receive();
        }, delay);
        this.retry.unref();
      }
    };
    void run()
      .then(() => {
        this.backoff = 1000;
        return schedule(0);
      })
      .catch(() => {
        schedule(this.backoff);
        this.backoff = Math.min(60000, this.backoff * 2);
      });
  }

  dispose() {
    this.closed = true;
    this.controller?.abort();
    clearTimeout(this.retry);
    this.pending.clear();
  }
}
