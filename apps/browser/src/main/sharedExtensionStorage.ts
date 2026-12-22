import { app, session, webContents } from 'electron';
import type { Extension, Session, WebContents, WebPreferences } from 'electron';
import type { ElectronChromeExtensions } from 'electron-chrome-extensions';
import fs from 'node:fs';
import path from 'node:path';
import { BITWARDEN_EXTENSION } from '../browser/extensionRecommendations';
import { hasRequestRules } from './extensionHostPermissions';

type Area = 'local' | 'session' | 'sync';
type Values = Record<string, unknown>;
interface StorageDocument {
  webContents: WebContents;
}
interface Context {
  session: Session;
  router: {
    apiHandler(): (
      name: string,
      callback: (
        event: { extension?: Extension },
        area: unknown,
        method: unknown,
        args: unknown,
      ) => Promise<unknown>,
      options: { permission: string },
    ) => void;
    sendEvent(extensionId: string, name: string, ...args: unknown[]): void;
  };
}
interface Client {
  ctx: Context;
  policy: () => 'shared' | 'profile' | undefined;
  view?: StorageDocument;
  ready?: Promise<void>;
  observed?: boolean;
}
const accountKey = 'global_account_accounts';
/** Bitwarden wraps its persisted state in a JSON envelope. Do not inspect vault items. */
export function hasBitwardenAccounts(values: Values): boolean {
  let accounts = values[accountKey];
  if (accounts && typeof accounts === 'object' && '__json__' in accounts) {
    const envelope = accounts as { __json__?: boolean; value?: unknown };
    if (envelope.__json__ && typeof envelope.value === 'string') {
      try {
        accounts = JSON.parse(envelope.value);
      } catch {
        return false;
      }
    }
  }
  return Boolean(
    accounts &&
    typeof accounts === 'object' &&
    !Array.isArray(accounts) &&
    Object.keys(accounts).length,
  );
}

function createStorage(extensionId: string) {
  const clients = new Map<Session, Client>();
  const documentsBySession = new Map<Session, Promise<StorageDocument>>();
  let store: StorageDocument | undefined;
  let storeReady: Promise<void> | undefined;
  let queue: Promise<unknown> = Promise.resolve();
  let quitting = false;
  const cleanup = () => {
    if (quitting) return;
    quitting = true;
    const documents = [
      store,
      ...[...clients.values()].map((client) => client.view),
    ];
    for (const document of documents) {
      const contents = document?.webContents as
        (WebContents & { destroy?: () => void }) | undefined;
      if (!contents || contents.isDestroyed()) continue;
      if (contents.destroy) contents.destroy();
      else contents.close({ waitForBeforeUnload: false });
    }
    store = undefined;
    clients.clear();
    documentsBySession.forEach((_, target) => release(target));
  };
  const accessLevels: Partial<Record<Area, string>> = {};
  const methods = new Set([
    'get',
    'getKeys',
    'getBytesInUse',
    'set',
    'remove',
    'clear',
    'setAccessLevel',
  ]);
  const mutations = new Set(['set', 'remove', 'clear']);
  const symbol = 'kudium.nativeExtensionStorage';
  let migrationComplete: boolean | undefined;
  const metadataPath = () =>
    path.join(
      app.getPath('userData'),
      'shared-extension-storage',
      extensionId,
      'migration.json',
    );
  function migrated() {
    if (migrationComplete === undefined) {
      try {
        migrationComplete =
          JSON.parse(fs.readFileSync(metadataPath(), 'utf8')).completed ===
          true;
      } catch {
        migrationComplete = false;
      }
    }
    return migrationComplete;
  }
  function finishMigration() {
    fs.writeFileSync(
      metadataPath() + '.tmp',
      JSON.stringify({ completed: true }),
      { mode: 0o600 },
    );
    fs.renameSync(metadataPath() + '.tmp', metadataPath());
    migrationComplete = true;
  }

  function serial<T>(run: () => Promise<T>): Promise<T> {
    const next = queue.then(run, run);
    queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
  async function native(
    view: StorageDocument,
    area: Area,
    method: string,
    args: unknown[] = [],
  ): Promise<any> {
    if (view.webContents.isDestroyed())
      throw new Error('Extension storage is unavailable');
    // Arguments are serialized into JavaScript, never into a shell or a log.
    const operation = view.webContents.executeJavaScript(`(async () => {
    const storage = globalThis[Symbol.for(${JSON.stringify(symbol)})] || chrome.storage;
    return await storage[${JSON.stringify(area)}][${JSON.stringify(method)}](...${JSON.stringify(args)});
  })()`);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        operation,
        new Promise((_resolve, reject) => {
          timer = setTimeout(() => {
            const contents = view.webContents as WebContents & {
              destroy?: () => void;
            };
            if (!contents.isDestroyed()) {
              if (contents.destroy) contents.destroy();
              else contents.close({ waitForBeforeUnload: false });
            }
            if (store === view) {
              store = undefined;
              storeReady = undefined;
            }
            for (const client of clients.values())
              if (client.view === view) {
                client.view = undefined;
                client.ready = undefined;
                client.observed = false;
              }
            reject(new Error('Extension storage did not respond. Try again.'));
          }, 8000);
        }),
      ]);
    } catch {
      throw new Error('Extension storage did not respond. Try again.');
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  async function document(
    target: Session,
    extension: Extension,
    resource = extensionId === BITWARDEN_EXTENSION.id
      ? 'sidepanel-disabled.html'
      : 'manifest.json',
  ) {
    const create = (
      webContents as unknown as {
        create?: (
          options: WebPreferences & { type: 'offscreen' },
        ) => WebContents;
      }
    ).create;
    if (!create) throw new Error('Native extension storage is unavailable');
    // Offscreen native documents have no window or input surface. They must not
    // register a second background page for a manifest-v3 service worker.
    const view: StorageDocument = {
      webContents: create({
        type: 'offscreen',
        offscreen: true,
        session: target,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webSecurity: true,
      }),
    };
    // This reviewed package resource is a plaintext document, not a second vault UI.
    // Native Chrome storage owns persistence, quotas, encryption and access levels.
    try {
      await view.webContents.loadURL(
        `chrome-extension://${extension.id}/${resource}`,
      );
      return view;
    } catch {
      if (!view.webContents.isDestroyed())
        view.webContents.close({ waitForBeforeUnload: false });
      throw new Error('Extension storage could not be opened');
    }
  }
  // Share the script-free manifest document with the profile's rule matcher.
  // Never use the separate shared storage session to evaluate browsing requests.
  function profileDocument(target: Session, extension: Extension) {
    if (!hasRequestRules(extension)) return document(target, extension);
    const existing = documentsBySession.get(target);
    if (existing) return existing;
    const forget = () => {
      if (documentsBySession.get(target) === pending) documentsBySession.delete(target);
    };
    const pending = document(target, extension, 'manifest.json').then(view => {
      view.webContents.on('will-navigate', event => event.preventDefault());
      view.webContents.once('destroyed', forget);
      return view;
    }).catch(error => {
      forget();
      throw error;
    });
    documentsBySession.set(target, pending);
    return pending;
  }
  async function ensureStore(extension: Extension) {
    if (!storeReady) {
      storeReady = (async () => {
        const target = session.fromPartition(
          extensionId === BITWARDEN_EXTENSION.id
            ? 'persist:kudium-bitwarden-vault'
            : `persist:kudium-extension-${extensionId}`,
        );
        let loaded = target.extensions.getExtension(extension.id);
        if (loaded?.manifest.background) {
          target.extensions.removeExtension(extension.id);
          loaded = null;
        }
        if (!loaded) {
          // A resource-only native storage identity, derived from the installed
          // package's public key. It cannot run another Bitwarden worker or script.
          const root = path.join(
            app.getPath('userData'),
            'shared-extension-storage',
            extension.id,
          );
          fs.mkdirSync(root, { recursive: true, mode: 0o700 });
          fs.writeFileSync(
            path.join(root, 'manifest.json'),
            JSON.stringify({
              manifest_version: 3,
              name: 'Kudium shared vault storage',
              version: '1.0',
              key: extension.manifest.key,
              permissions: ['storage'],
            }),
            { mode: 0o600 },
          );
          fs.writeFileSync(
            path.join(root, 'storage.html'),
            '<!doctype html><title>Native vault storage</title>',
            { mode: 0o600 },
          );
          const identity = await target.extensions.loadExtension(root);
          if (identity.id !== extension.id) {
            target.extensions.removeExtension(identity.id);
            throw new Error('Shared vault storage identity did not match');
          }
        }
        store = await document(target, extension, 'storage.html');
        // The shared document has native storage and no compatibility router. All
        // mutations enter through the authenticated adapters in permitted profiles.
      })().catch((error) => {
        storeReady = undefined;
        throw error;
      });
    }
    await storeReady;
    return store!;
  }
  async function synchronize(client: Client, area: Area, values: Values) {
    const before: Values = await native(client.view!, area, 'get', [null]);
    const remove = Object.keys(before).filter(
      (key) => !Object.hasOwn(values, key),
    );
    if (remove.length) await native(client.view!, area, 'remove', [remove]);
    const changed = Object.fromEntries(
      Object.entries(values).filter(
        ([key, value]) => JSON.stringify(before[key]) !== JSON.stringify(value),
      ),
    );
    if (Object.keys(changed).length)
      await native(client.view!, area, 'set', [changed]);
  }
  async function observe(client: Client, extension: Extension) {
    if (client.observed) return;
    const contents = client.view!.webContents;
    client.observed = true;
    contents.ipc.on(
      'kudium-extension-native-storage-changed',
      (event, area: unknown, changes: unknown) => {
        if (
          event.sender !== contents ||
          event.senderFrame !== contents.mainFrame ||
          (area !== 'local' && area !== 'session' && area !== 'sync') ||
          !changes ||
          typeof changes !== 'object' ||
          Array.isArray(changes)
        )
          return;
        void serial(async () => {
          if (
            !client.policy() ||
            !client.view ||
            client.view.webContents !== contents ||
            contents.isDestroyed() ||
            !client.ctx.session.extensions.getExtension(extension.id)
          )
            return;
          const keys = Object.keys(changes);
          if (!keys.length) return;
          const current: Values = await native(client.view, area, 'get', [
            keys,
          ]);
          const fresh = Object.fromEntries(
            Object.entries(changes as Record<string, any>).filter(
              ([key, value]) =>
                value &&
                typeof value === 'object' &&
                JSON.stringify(current[key]) === JSON.stringify(value.newValue),
            ),
          );
          if (!Object.keys(fresh).length) return;
          if (client.policy() === 'profile') {
            client.ctx.router.sendEvent(
              extension.id,
              'kudium.extensionStorage.onChanged',
              fresh,
              area,
            );
            client.ctx.router.sendEvent(
              extension.id,
              `kudium.extensionStorage.${area}.onChanged`,
              fresh,
            );
            return;
          }
          const shared = await ensureStore(extension);
          const saved: Values = await native(shared, area, 'get', [
            Object.keys(fresh),
          ]);
          const delta = Object.fromEntries(
            Object.entries(fresh).filter(
              ([key]) =>
                JSON.stringify(saved[key]) !== JSON.stringify(current[key]),
            ),
          );
          if (!Object.keys(delta).length) return; // Echo from our own native mirrors.
          const removed = Object.keys(delta).filter(
            (key) => !Object.hasOwn(current, key),
          );
          const updated = Object.fromEntries(
            Object.keys(delta)
              .filter((key) => Object.hasOwn(current, key))
              .map((key) => [key, current[key]]),
          );
          if (removed.length) await native(shared, area, 'remove', [removed]);
          if (Object.keys(updated).length)
            await native(shared, area, 'set', [updated]);
          if (
            area === 'local' &&
            extensionId === BITWARDEN_EXTENSION.id &&
            !migrated() &&
            hasBitwardenAccounts(updated)
          )
            finishMigration();
          for (const other of clients.values()) {
            if (
              !other.view ||
              other.policy() !== 'shared' ||
              !other.ctx.session.extensions.getExtension(extension.id)
            )
              continue;
            if (other !== client) {
              if (removed.length)
                await native(other.view, area, 'remove', [removed]);
              if (Object.keys(updated).length)
                await native(other.view, area, 'set', [updated]);
            }
            other.ctx.router.sendEvent(
              extension.id,
              'kudium.extensionStorage.onChanged',
              delta,
              area,
            );
            other.ctx.router.sendEvent(
              extension.id,
              `kudium.extensionStorage.${area}.onChanged`,
              delta,
            );
          }
        }).catch(() => {
          /* An unloaded/retired native document cannot deliver stale data. */
        });
      },
    );
    await contents.executeJavaScript(`(() => {
    const storage = globalThis[Symbol.for(${JSON.stringify(symbol)})];
    storage.onChanged.addListener((changes, area) => {
      if (area === 'local' || area === 'session' || area === 'sync') kudiumNativeStorageEvents.changed(area, changes);
    });
  })()`);
  }
  async function prepare(client: Client, extension: Extension) {
    if (!client.ready) {
      client.ready = serial(async () => {
        client.view = await profileDocument(client.ctx.session, extension);
        const shared = await ensureStore(extension);
        const saved: Values = await native(shared, 'local', 'get', [null]);
        const legacy: Values = await native(client.view, 'local', 'get', [
          null,
        ]);
        // Adopt the first existing signed-in vault. Never combine independent
        // accounts, overwrite a shared account, or persist transient unlock keys.
        if (
          !migrated() &&
          (extensionId === BITWARDEN_EXTENSION.id
            ? !hasBitwardenAccounts(saved) && hasBitwardenAccounts(legacy)
            : !Object.keys(saved).length && Object.keys(legacy).length > 0)
        ) {
          await native(shared, 'local', 'clear');
          await native(shared, 'local', 'set', [legacy]);
          finishMigration();
          const changes = Object.fromEntries(
            [...new Set([...Object.keys(saved), ...Object.keys(legacy)])]
              .filter(
                (key) =>
                  JSON.stringify(saved[key]) !== JSON.stringify(legacy[key]),
              )
              .map((key) => [
                key,
                {
                  ...(Object.hasOwn(saved, key) && { oldValue: saved[key] }),
                  ...(Object.hasOwn(legacy, key) && { newValue: legacy[key] }),
                },
              ]),
          );
          for (const other of clients.values()) {
            if (other === client || !other.view || other.policy() !== 'shared')
              continue;
            await synchronize(other, 'local', legacy);
            other.ctx.router.sendEvent(
              extension.id,
              'kudium.extensionStorage.onChanged',
              changes,
              'local',
            );
            other.ctx.router.sendEvent(
              extension.id,
              'kudium.extensionStorage.local.onChanged',
              changes,
            );
          }
        }
        if (
          !migrated() &&
          (extensionId !== BITWARDEN_EXTENSION.id ||
            hasBitwardenAccounts(saved))
        )
          finishMigration();
        for (const area of ['local', 'session'] as const) {
          const values = await native(shared, area, 'get', [null]);
          if (accessLevels[area])
            await native(client.view, area, 'setAccessLevel', [
              { accessLevel: accessLevels[area] },
            ]);
          await synchronize(client, area, values);
        }
        await observe(client, extension);
      }).catch((error) => {
        if (client.view && !client.view.webContents.isDestroyed())
          client.view.webContents.close({ waitForBeforeUnload: false });
        client.view = undefined;
        client.ready = undefined;
        client.observed = false;
        throw error;
      });
    }
    await client.ready;
  }

  /** One app-wide vault, with native website/content-script storage mirrored per session. */
  async function request(
    api: ElectronChromeExtensions,
    policy: Client['policy'],
    event: { extension?: Extension },
    area: unknown,
    method: unknown,
    args: unknown,
  ) {
    const ctx = (api as unknown as { ctx: Context }).ctx;
    let client = clients.get(ctx.session);
    if (!client) {
      client = { ctx, policy };
      clients.set(ctx.session, client);
    }

    const extension = event.extension;
    if (!extension || extension.id !== extensionId || !client.policy())
      throw new Error(
        'Shared Extension storage is unavailable in this profile',
      );
    if (
      (area !== 'local' && area !== 'session' && area !== 'sync') ||
      typeof method !== 'string' ||
      !methods.has(method) ||
      !Array.isArray(args) ||
      args.length > 1
    )
      throw new Error('Invalid Extension storage request');
    if (client.policy() === 'shared') await prepare(client, extension);
    else if (!client.view) {
      client.view = await profileDocument(ctx.session, extension);
      await observe(client, extension);
    }
    return serial(async () => {
      if (
        !client.policy() ||
        !ctx.session.extensions.getExtension(extension.id)
      )
        throw new Error('Extension is unavailable in this profile');
      const global = client.policy() === 'shared';
      const shared = global ? await ensureStore(extension) : client.view!;
      const keys =
        method === 'set' && args[0] && typeof args[0] === 'object'
          ? Object.keys(args[0])
          : method === 'remove'
            ? args[0]
            : null;
      const before: Values | undefined = mutations.has(method)
        ? await native(shared, area, 'get', [keys])
        : undefined;
      const result = await native(shared, area, method, args);
      if (method === 'setAccessLevel' && global) {
        accessLevels[area] = (args[0] as { accessLevel: string }).accessLevel;
        for (const other of clients.values()) {
          if (other.view && other.policy() === 'shared')
            await native(other.view, area, method, args);
        }
      }
      if (before && global) {
        const after: Values = await native(shared, area, 'get', [keys]);
        if (
          global &&
          area === 'local' &&
          extensionId === BITWARDEN_EXTENSION.id &&
          !migrated() &&
          hasBitwardenAccounts(after)
        )
          finishMigration();
        const changes = Object.fromEntries(
          [...new Set([...Object.keys(before), ...Object.keys(after)])]
            .filter(
              (key) =>
                JSON.stringify(before[key]) !== JSON.stringify(after[key]),
            )
            .map((key) => [
              key,
              {
                ...(Object.hasOwn(before, key) && { oldValue: before[key] }),
                ...(Object.hasOwn(after, key) && { newValue: after[key] }),
              },
            ]),
        );
        if (Object.keys(changes).length) {
          // Native mirrors keep content scripts on Chrome's protected storage.
          // Only initialized, permitted extension profiles receive account data.
          for (const other of clients.values()) {
            if (
              !other.view ||
              (global ? other.policy() !== 'shared' : other !== client) ||
              !other.ctx.session.extensions.getExtension(extension.id)
            )
              continue;
            const removed = Object.keys(changes).filter(
              (key) => !Object.hasOwn(after, key),
            );
            const updated = Object.fromEntries(
              Object.keys(changes)
                .filter((key) => Object.hasOwn(after, key))
                .map((key) => [key, after[key]]),
            );
            if (removed.length)
              await native(other.view, area, 'remove', [removed]);
            if (Object.keys(updated).length)
              await native(other.view, area, 'set', [updated]);
            other.ctx.router.sendEvent(
              extension.id,
              'kudium.extensionStorage.onChanged',
              changes,
              area,
            );
            other.ctx.router.sendEvent(
              extension.id,
              `kudium.extensionStorage.${area}.onChanged`,
              changes,
            );
          }
        }
      }
      return result;
    });
  }
  function release(target: Session) {
    const client = clients.get(target);
    if (!documentsBySession.has(target) && client?.view && !client.view.webContents.isDestroyed())
      client.view.webContents.close({ waitForBeforeUnload: false });
    clients.delete(target);
    const pending = documentsBySession.get(target);
    documentsBySession.delete(target);
    pending?.then(({ webContents: contents }) => {
      if (!contents.isDestroyed()) contents.close({ waitForBeforeUnload: false });
    }).catch(() => {});
  }
  return { request, release, cleanup, profileDocument };
}

const stores = new Map<string, ReturnType<typeof createStorage>>();
function storageFor(id: string) {
  let state = stores.get(id);
  if (!state) {
    state = createStorage(id);
    stores.set(id, state);
  }
  return state;
}
export function extensionManifestDocument(target: Session, extension: Extension) {
  return storageFor(extension.id).profileDocument(target, extension);
}

let cleanupRegistered = false;
/** Installation scope controls account/settings storage, independently of website cookies. */
export function attachSharedExtensionStorage(
  api: ElectronChromeExtensions,
  policy: (extensionId: string) => 'shared' | 'profile' | undefined,
) {
  const ctx = (api as unknown as { ctx: Context }).ctx;
  if (!cleanupRegistered) {
    cleanupRegistered = true;
    app.on('before-quit', () => {
      for (const state of stores.values()) state.cleanup();
      stores.clear();
    });
  }
  ctx.session.extensions.on('extension-unloaded', (_event, extension) =>
    stores.get(extension.id)?.release(ctx.session),
  );
  ctx.router.apiHandler()(
    'kudium.extensionStorage',
    async (event, area, method, args) => {
      const extension = event.extension;
      if (!extension || !policy(extension.id))
        throw new Error('Extension storage is unavailable in this profile');
      return storageFor(extension.id).request(
        api,
        () => policy(extension.id),
        event,
        area,
        method,
        args,
      );
    },
    { permission: 'storage' },
  );
}

const configuredSessions = new WeakSet<Session>();
let preloadPath: string | undefined;
/** Opt in before the compatibility preloads, leaving standalone extension hosts native. */
export function configureSharedExtensionStorageSession(target: Session) {
  if (configuredSessions.has(target)) return;
  configuredSessions.add(target);
  if (!preloadPath) {
    preloadPath = path.join(
      app.getPath('userData'),
      'shared-extension-storage-preload.cjs',
    );
    fs.mkdirSync(path.dirname(preloadPath), { recursive: true });
    fs.writeFileSync(
      preloadPath,
      `const { contextBridge, ipcRenderer } = require('electron');
if (typeof window === 'object') contextBridge.exposeInMainWorld('kudiumNativeStorageEvents', {
  changed: (area, changes) => ipcRenderer.send('kudium-extension-native-storage-changed', area, changes)
});
contextBridge.executeInMainWorld({ func: () => {
  globalThis[Symbol.for('kudium.sharedExtensionStorageEnabled')] = true;
} });`,
      { mode: 0o600 },
    );
  }
  for (const type of ['frame', 'service-worker'] as const)
    target.registerPreloadScript({ type, filePath: preloadPath });
}
