import { app, Notification, session } from 'electron';
import type { Session, ServiceWorkerMain, WebContents } from 'electron';
import path from 'path';
import { randomUUID } from 'crypto';
import { profilePartition } from '../utils/groups';
import {
  siteOrigin,
  getSiteSettings,
  onSiteSettingsChanged,
} from './siteSettings';
import {
  certificateErrorFor,
  untrustedCertificate,
} from './websiteCertificates';
import { atomicStorageWrite } from './storageFiles';
import type { SynchronousSecureStorage } from './secureStorage';
import {
  PushTransport,
  PushOwner,
  PushScope,
  Subscription,
} from './webPushTransport';
import { webPushPreload } from './webPushPreload';

type Options = {
  storage: SynchronousSecureStorage;
  ready: Promise<void>;
  allowed: (owner: PushOwner) => boolean;
  network: (target: Session, profile: string) => Promise<void>;
  service?: string;
};
type Alert = {
  title: string;
  body: string;
  tag: string;
  silent: boolean;
  data?: unknown;
};
type Task = {
  sub: Subscription;
  worker: ServiceWorkerMain;
  shown: boolean;
  finish: () => void;
  open?: (url: string) => void;
};
const channel = 'kudium-web-push';
const denied = { error: 'NotAllowedError' };
const unavailable = { error: 'AbortError' };
const validScope = (scope: unknown): scope is string =>
  typeof scope === 'string' &&
  scope.length <= 4096 &&
  scope.startsWith('https://') &&
  !!siteOrigin(scope);

async function bounded<T>(work: Promise<T>, milliseconds: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(Error('Worker unavailable')), milliseconds);
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
}

export class WebsitePush {
  private readonly transport: PushTransport;
  private readonly profiles = new WeakMap<Session, string>();
  private readonly workers = new WeakSet<ServiceWorkerMain>();
  private readonly jobs = new Map<string, Task>();
  private readonly alerts = new Map<
    Notification,
    { sub: Subscription; tag: string }
  >();
  private readonly removeSettings: () => void;
  private readonly preload = path.join(
    app.getPath('userData'),
    'web-push-preload.cjs',
  );
  private readonly ready: Promise<void>;
  private disposed = false;
  onOpen?: (owner: PushOwner, url: string) => void;

  constructor(private readonly options: Options) {
    atomicStorageWrite(this.preload, webPushPreload());
    this.transport = new PushTransport(
      options.storage,
      path.join(app.getPath('userData'), 'web-push.bin'),
      (sub, payload) => this.dispatch(sub, { type: 'push', payload }),
      options.service,
    );
    this.ready = options.ready
      .then(() => this.transport.start())
      .catch(() => {
        console.warn(
          'Website push storage unavailable. Existing subscriptions were preserved.',
        );
      });
    this.removeSettings = onSiteSettingsChanged((profile, origin) => {
      if (
        getSiteSettings(profile, origin).permissions.notifications !== 'allow'
      )
        this.revoke(
          (sub) => sub.profile === profile && siteOrigin(sub.scope) === origin,
        );
    });
  }

  private allowed(sub: Subscription) {
    const origin = siteOrigin(sub.scope);
    return (
      !this.disposed &&
      !!origin &&
      this.options.allowed(sub) &&
      getSiteSettings(sub.profile, origin).permissions.notifications ===
        'allow' &&
      this.transport.get(sub.profile, sub.scope) === sub
    );
  }

  private configure(target: Session, profile: string) {
    if (this.profiles.has(target)) return;
    this.profiles.set(target, profile);
    for (const type of ['frame', 'service-worker'] as const)
      target.registerPreloadScript({
        type,
        filePath: this.preload,
        matches: ['https://*/*'],
      });
    target.serviceWorkers.on('running-status-changed', (event) => {
      if (event.runningStatus !== 'starting') return;
      const worker = target.serviceWorkers.getWorkerFromVersionID(
        event.versionId,
      );
      if (worker) this.bindWorker(worker, profile);
    });
  }

  bindPage(page: WebContents, owner: PushOwner, current: () => boolean) {
    this.configure(page.session, owner.profile);
    page.ipc.handle(channel, async (event, scope, action, arg) => {
      const frame = event.senderFrame;
      const valid = () =>
        !this.disposed &&
        !page.isDestroyed() &&
        current() &&
        this.options.allowed(owner) &&
        frame &&
        !frame.isDestroyed() &&
        frame === page.mainFrame &&
        validScope(scope) &&
        siteOrigin(frame.url) === siteOrigin(scope) &&
        !untrustedCertificate(page);
      if (!valid()) return action === 'permission' ? 'denied' : null;
      const granted = () =>
        !!valid() &&
        getSiteSettings(owner.profile, siteOrigin(scope)!).permissions
          .notifications === 'allow';
      if (action === 'permission') {
        const choice = getSiteSettings(owner.profile, siteOrigin(scope)!)
          .permissions.notifications;
        return choice === 'allow'
          ? 'granted'
          : choice === 'block'
            ? 'denied'
            : 'prompt';
      }
      await this.ready;
      if (!granted()) return action === 'subscribe' ? denied : null;
      if (action !== 'subscribe')
        return this.lookup(owner.profile, scope, action, arg);
      if (typeof arg !== 'string' || !/^[\w-]{87}$/.test(arg))
        return { error: 'InvalidAccessError' };
      try {
        const worker = await bounded(
          page.session.serviceWorkers.startWorkerForScope(scope),
          8000,
        );
        if (!granted() || worker.isDestroyed() || worker.scope !== scope)
          return denied;
        this.bindWorker(worker, owner.profile);
        const sub = await this.transport.subscribe(owner, scope, arg, granted);
        if (!granted() || !this.allowed(sub)) return denied;
        return sub.applicationKey === arg
          ? this.transport.publicData(sub)
          : { error: 'InvalidStateError' };
      } catch {
        return unavailable;
      }
    });
  }

  private lookup(profile: string, scope: string, action: string, arg: unknown) {
    if (action === 'unregister') {
      // Also cancel registrations that are still waiting for an endpoint.
      this.revoke((item) => item.profile === profile && item.scope === scope);
      return true;
    }
    const sub = this.transport.get(profile, scope);
    if (!sub || !this.allowed(sub))
      return action === 'unsubscribe' ? false : null;
    const data = this.transport.publicData(sub);
    if (action === 'get') return data;
    if (action === 'unsubscribe' && arg === data.endpoint) {
      this.revoke((item) => item === sub);
      return true;
    }
    return false;
  }

  private bindWorker(worker: ServiceWorkerMain, profile: string) {
    if (this.workers.has(worker) || !validScope(worker.scope)) return;
    this.workers.add(worker);
    worker.ipc.handle(channel, async (event, scope, action, arg) => {
      if (
        worker.isDestroyed() ||
        event.serviceWorker !== worker ||
        scope !== worker.scope ||
        this.profiles.get(event.session) !== profile
      )
        return false;
      await this.ready;
      if (action === 'unregister')
        return this.lookup(profile, scope, action, arg);
      const sub = this.transport.get(profile, scope);
      if (!sub)
        return action === 'show'
          ? 'native'
          : action === 'permission'
            ? 'denied'
            : null;
      if (
        !this.allowed(sub) ||
        certificateErrorFor(event.session, siteOrigin(scope)!)
      )
        return false;
      if (action === 'permission') return 'granted';
      if (action === 'subscribe')
        return arg === sub.applicationKey
          ? this.transport.publicData(sub)
          : { error: 'InvalidStateError' };
      if (action === 'done') {
        const task = this.jobs.get(arg);
        if (task?.worker === worker && task.sub === sub) task.finish();
        return true;
      }
      if (action === 'open' && typeof arg === 'string' && arg.length <= 8192) {
        const task = [...this.jobs.values()].find(
          (job) => job.worker === worker && job.sub === sub && job.open,
        );
        if (!task?.open || siteOrigin(arg) !== siteOrigin(scope)) return false;
        task.open(arg);
        task.open = undefined;
        return true;
      }
      if (action === 'show') {
        if (typeof arg !== 'string' || arg.length > 16384) return false;
        const value = JSON.parse(arg) as Alert;
        if (
          typeof value?.title !== 'string' ||
          typeof value.body !== 'string' ||
          typeof value.tag !== 'string'
        )
          return false;
        this.notify(sub, value);
        this.jobs.forEach((job) => {
          if (job.worker === worker && job.sub === sub) job.shown = true;
        });
        return true;
      }
      return this.lookup(profile, scope, action, arg);
    });
  }

  private notify(sub: Subscription, value: Alert) {
    if (!this.allowed(sub) || !Notification.isSupported()) return;
    const site = new URL(sub.scope).host;
    const notification = new Notification({
      title: value.title.slice(0, 180) || site,
      subtitle: site,
      body: value.body.slice(0, 2000),
      silent: value.silent === true,
    });
    this.alerts.forEach((entry, old) => {
      if (
        (value.tag && entry.tag === value.tag && entry.sub === sub) ||
        this.alerts.size >= 64
      ) {
        this.alerts.delete(old);
        old.close();
      }
    });
    this.alerts.set(notification, { sub, tag: value.tag });
    const release = () => this.alerts.delete(notification);
    notification.once('close', release);
    notification.once('failed', release);
    notification.once('click', () => {
      release();
      if (this.allowed(sub))
        void this.dispatch(sub, {
          type: 'notificationclick',
          notification: value,
        }).catch(() => {});
    });
    notification.show();
  }

  private async dispatch(
    sub: Subscription,
    message:
      | { type: 'push'; payload: string }
      | { type: 'notificationclick'; notification: Alert },
  ) {
    if (!this.allowed(sub)) return;
    const target = session.fromPartition(profilePartition(sub.profile));
    if (certificateErrorFor(target, siteOrigin(sub.scope)!)) return;
    if (!this.profiles.has(target)) {
      // A restored profile can receive a push before its first tab opens.
      target.setPermissionCheckHandler((_page, permission, origin, details) => {
        const requested = siteOrigin(details?.securityOrigin ?? origin);
        return (
          permission === 'notifications' &&
          !!requested &&
          !certificateErrorFor(target, requested) &&
          this.transport.has(sub.profile, requested, (item) =>
            this.allowed(item),
          )
        );
      });
      target.setPermissionRequestHandler((_page, _permission, answer) =>
        answer(false),
      );
      this.configure(target, sub.profile);
    }
    await this.options.network(target, sub.profile);
    if (!this.allowed(sub)) return;
    const worker = await bounded(
      target.serviceWorkers.startWorkerForScope(sub.scope),
      10000,
    ).catch(() => undefined);
    if (
      !worker ||
      worker.isDestroyed() ||
      worker.scope !== sub.scope ||
      !this.allowed(sub)
    )
      return;
    this.bindWorker(worker, sub.profile);
    const nativeTask = worker.startTask();
    const id = randomUUID();
    let finish!: () => void;
    const completed = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const job: Task = { sub, worker, shown: false, finish };
    if (message.type === 'notificationclick')
      job.open = (url) => this.onOpen?.(sub, url);
    this.jobs.set(id, job);
    try {
      worker.send('kudium-web-push-event', { ...message, id });
      await bounded(completed, 20000).catch(() => undefined);
      if (!this.allowed(sub)) return;
      if (message.type === 'push' && !job.shown)
        this.notify(sub, {
          title: new URL(sub.scope).host,
          body: 'New activity',
          tag: '',
          silent: false,
        });
      else if (message.type === 'notificationclick') job.open?.(sub.scope);
    } finally {
      this.jobs.delete(id);
      if (!worker.isDestroyed()) nativeTask.end();
    }
  }

  recheck() {
    this.jobs.forEach((job) => {
      if (!this.allowed(job.sub)) job.finish();
    });
    this.alerts.forEach(({ sub }, notification) => {
      if (!this.allowed(sub)) {
        this.alerts.delete(notification);
        notification.close();
      }
    });
  }

  has(profile: string, origin: string) {
    return this.transport.has(profile, origin);
  }

  revoke(predicate: (sub: PushScope) => boolean) {
    this.transport.remove(predicate);
    this.recheck();
  }

  clear(target: Session) {
    const profile = this.profiles.get(target);
    this.revoke((sub) =>
      profile
        ? sub.profile === profile
        : session.fromPartition(profilePartition(sub.profile)) === target,
    );
  }

  dispose() {
    this.disposed = true;
    this.removeSettings();
    this.transport.dispose();
    this.recheck();
  }
}

export let websitePush: WebsitePush | undefined;
export function registerWebsitePush(options: Options) {
  websitePush = new WebsitePush(options);
  app.once('before-quit', () => websitePush?.dispose());
}
