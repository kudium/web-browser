// This function is serialized into both HTTPS contexts. Keep all IPC capabilities
// inside the adapter. The site gets the standard Push API surface only.
export function installWebPush(
  request: (scope: string, action: string, argument?: string) => Promise<any>,
  listen: (handler: (message: any) => Promise<void>) => void,
) {
  if (
    !globalThis.isSecureContext ||
    typeof ServiceWorkerRegistration === 'undefined' ||
    typeof PushManager === 'undefined'
  )
    return;
  const prototype = ServiceWorkerRegistration.prototype;
  const native = Object.getOwnPropertyDescriptor(prototype, 'pushManager')?.get;
  if (!native) return;
  // Electron exposes a binary check. A site with no decision must be able to
  // offer its notification prompt. Never synthesize a grant.
  if (typeof window !== 'undefined' && typeof Notification !== 'undefined') {
    const permission = Object.getOwnPropertyDescriptor(
      Notification,
      'permission',
    );
    if (
      permission?.get &&
      permission.configurable &&
      Notification.permission === 'denied'
    ) {
      void request(location.origin, 'permission')
        .then((state) => {
          if (state !== 'prompt') return undefined;
          const ask = Notification.requestPermission.bind(Notification);
          Object.defineProperty(Notification, 'permission', {
            ...permission,
            get: () =>
              permission.get!.call(Notification) === 'granted'
                ? 'granted'
                : 'default',
          });
          Notification.requestPermission = (callback) => {
            Object.defineProperty(Notification, 'permission', permission);
            Notification.requestPermission = ask;
            return ask(callback);
          };
          return undefined;
        })
        .catch(() => {});
    }
  }
  const registrations = new WeakMap<PushManager, ServiceWorkerRegistration>();
  const unregister = prototype.unregister;
  prototype.unregister = async function unregisterWorker() {
    const removed = await unregister.call(this);
    if (removed) await request(this.scope, 'unregister').catch(() => {});
    return removed;
  };
  Object.defineProperty(prototype, 'pushManager', {
    configurable: true,
    enumerable: true,
    get(this: ServiceWorkerRegistration) {
      const manager = native.call(this);
      registrations.set(manager, this);
      return manager;
    },
  });
  const decode = (text: string) =>
    Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (ch) =>
      ch.charCodeAt(0),
    ).buffer;
  const wrap = (scope: string, value: any) => {
    if (!value) return null;
    const { endpoint, expirationTime, keys, applicationKey } = value;
    return Object.defineProperties(Object.create(PushSubscription.prototype), {
      endpoint: { value: endpoint, enumerable: true },
      expirationTime: { value: expirationTime, enumerable: true },
      options: {
        value: {
          userVisibleOnly: true,
          applicationServerKey: decode(applicationKey),
        },
      },
      getKey: {
        value: (key: string) =>
          key === 'auth' || key === 'p256dh' ? decode(keys[key]) : null,
      },
      unsubscribe: { value: () => request(scope, 'unsubscribe', endpoint) },
      toJSON: {
        value: () => ({ endpoint, expirationTime, keys: { ...keys } }),
      },
    });
  };
  const registration = (manager: PushManager) => {
    const reg = registrations.get(manager);
    if (!reg) throw new TypeError('Illegal invocation');
    return reg;
  };
  PushManager.prototype.getSubscription = async function getSubscription() {
    const { scope } = registration(this);
    return wrap(scope, await request(scope, 'get'));
  };
  PushManager.prototype.permissionState = async function permissionState() {
    return request(registration(this).scope, 'permission');
  };
  PushManager.prototype.subscribe = async function subscribe(options = {}) {
    const reg = registration(this);
    if (!reg.active)
      throw new DOMException('No active service worker.', 'InvalidStateError');
    if (options.userVisibleOnly !== true || !options.applicationServerKey)
      throw new DOMException(
        'A visible notification and application server key are required.',
        'NotSupportedError',
      );
    const key = options.applicationServerKey;
    let bytes: Uint8Array;
    try {
      bytes =
        typeof key === 'string'
          ? new Uint8Array(decode(key))
          : ArrayBuffer.isView(key)
            ? new Uint8Array(key.buffer, key.byteOffset, key.byteLength)
            : new Uint8Array(key);
      if (bytes.length !== 65 || bytes[0] !== 4) throw Error();
    } catch {
      throw new DOMException(
        'Invalid application server key.',
        'InvalidAccessError',
      );
    }
    const encoded = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const state = await request(reg.scope, 'permission');
    if (
      state === 'denied' ||
      (state !== 'granted' &&
        (typeof window === 'undefined' ||
          (await Notification.requestPermission()) !== 'granted'))
    )
      throw new DOMException(
        'Notifications are not allowed.',
        'NotAllowedError',
      );
    const result = await request(reg.scope, 'subscribe', encoded);
    if (!result || result.error)
      throw new DOMException(
        'Push registration failed.',
        result?.error || 'AbortError',
      );
    return wrap(reg.scope, result);
  };

  const worker = globalThis as any;
  if (typeof window !== 'undefined' || !worker.registration) return;
  const scope = worker.registration.scope;
  const openWindow = worker.clients.openWindow.bind(worker.clients);
  let clicked = false;
  worker.clients.openWindow = async (url: string) => {
    if (!clicked) return openWindow(url);
    const target = new URL(url, scope);
    if (
      target.origin !== worker.location.origin ||
      !(await request(scope, 'open', target.href))
    )
      throw new DOMException('Cannot open this address.', 'InvalidAccessError');
    return null;
  };
  const show = prototype.showNotification;
  prototype.showNotification = async function showNotification(
    title: string,
    options: NotificationOptions = {},
  ) {
    const { body, tag, silent, data } = options;
    const value = JSON.stringify({
      title: String(title),
      body: String(body ?? ''),
      tag: String(tag ?? ''),
      silent: !!silent,
      data,
    });
    if (value.length > 16384)
      throw new TypeError('Notification data is too large.');
    const status = await request(this.scope, 'show', value);
    if (status === 'native') return show.call(this, title, options);
    if (!status)
      throw new DOMException(
        'Notifications are not allowed.',
        'NotAllowedError',
      );
  };
  // Electron delivers the payload to the worker preload. Hold its native task
  // until all extendable-event promises (including nested waitUntil calls) finish.
  listen(async (message) => {
    const promises: Promise<unknown>[] = [];
    const event =
      message.type === 'push'
        ? new worker.PushEvent(
            'push',
            message.payload ? { data: decode(message.payload) } : {},
          )
        : new worker.ExtendableEvent('notificationclick');
    if (message.type === 'notificationclick') {
      clicked = true;
      const notification = { ...message.notification, close() {} };
      Object.defineProperties(event, {
        notification: { value: notification },
        action: { value: '' },
      });
    }
    Object.defineProperty(event, 'waitUntil', {
      value: (work: unknown) => {
        promises.push(Promise.resolve(work).catch(() => undefined));
      },
    });
    worker.dispatchEvent(event);
    while (promises.length) {
      // eslint-disable-next-line no-await-in-loop
      await Promise.all(promises.splice(0));
    }
    if (message.type === 'notificationclick') clicked = false;
    await request(scope, 'done', message.id);
  });
}

export function webPushPreload() {
  return `
    const {contextBridge,ipcRenderer}=require('electron');
    if (typeof window === 'undefined' || window === window.top) {
      contextBridge.executeInMainWorld({
        func: ${installWebPush.toString()},
        args: [
          (scope,action,argument) => ipcRenderer.invoke('kudium-web-push',scope,action,argument),
          listen => ipcRenderer.on('kudium-web-push-event', (_, data) => listen(data))
        ],
      });
    }
  `;
}
