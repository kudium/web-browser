import { WebContentsView, type Session } from 'electron';
import { Worker } from 'worker_threads';
import { randomUUID } from 'crypto';
import {
  websiteOrigin,
  type StorageProfile,
  type StorageSite,
} from '../browser/siteStorage';

// Metadata-only SQLite reads and bounded file accounting stay off the main thread.
const metadataProgram = String.raw`
const {parentPort,workerData}=require('worker_threads');
const fs=require('fs'),path=require('path');
let partial=false, bytes=0, visited=0;const origins=new Set();const deadline=Date.now()+5000;
function add(value){try{const u=new URL(String(value).split('^')[0]);if(/^https?:$/.test(u.protocol))origins.add(u.origin)}catch{}}
function walk(directory){
  if(Date.now()>deadline||visited>50000){partial=true;return}
  let entries;try{entries=fs.readdirSync(directory,{withFileTypes:true})}catch{partial=true;return}
  for(const entry of entries){
    if(Date.now()>deadline||++visited>50000){partial=true;return}
    if(entry.isSymbolicLink())continue;
    const file=path.join(directory,entry.name);
    if(entry.isDirectory())walk(file);
    else if(entry.isFile()){try{bytes+=fs.statSync(file).size}catch{partial=true}}
  }
}
if(workerData.directory){
  walk(workerData.directory);
  try{
    const file=path.join(workerData.directory,'QuotaManager');
    if(fs.existsSync(file)){
      const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(file,{readOnly:true,timeout:100});
      try{const rows=db.prepare('SELECT storage_key FROM buckets LIMIT 1001').all();if(rows.length>1000)partial=true;for(const row of rows.slice(0,1000)){if(String(row.storage_key).includes('^'))partial=true;add(row.storage_key)}}finally{db.close()}
    }
  }catch{partial=true}
  // Older Chromium IndexedDB directory names also identify persisted origins.
  try{for(const name of fs.readdirSync(path.join(workerData.directory,'IndexedDB')).slice(0,1000)){const m=/^(https?)_(.+)_([0-9]+)\.indexeddb\./.exec(name);if(m)add(m[1]+'://'+m[2]+(m[3]==='0'?'':':'+m[3]))}}catch{}
}
parentPort.postMessage({diskBytes:workerData.directory?bytes:null,partial,origins:[...origins]});
`;
interface Metadata {
  diskBytes: number | null;
  partial: boolean;
  origins: string[];
}
export function storageMetadata(directory: string | null): Promise<Metadata> {
  return new Promise((resolve) => {
    const worker = new Worker(metadataProgram, {
      eval: true,
      workerData: { directory },
    });
    let settled = false;
    const finish = (value: Metadata) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void worker.terminate();
      resolve(value);
    };
    const timer = setTimeout(
      () => finish({ diskBytes: null, partial: true, origins: [] }),
      6500,
    );
    worker.once('message', finish);
    worker.once('error', () =>
      finish({ diskBytes: null, partial: true, origins: [] }),
    );
    worker.once('exit', () => {
      if (!settled) finish({ diskBytes: null, partial: true, origins: [] });
    });
  });
}
const bound = <T>(work: Promise<T>, milliseconds: number): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Storage measurement timed out.')),
      milliseconds,
    );
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
const bytes = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
const labels: Record<string, string> = {
  indexeddb: 'IndexedDB',
  cache_storage: 'Offline cache',
  service_workers: 'Service workers',
  file_systems: 'File storage',
  local_storage: 'Local storage',
  websql: 'Web SQL',
  other: 'Other site data',
};
const measurements = new WeakMap<
  Session,
  { time: number; context: string; work: Promise<StorageProfile> }
>();
const reviews = new WeakMap<Session, StorageProfile>();
export const storageMutations = new WeakSet<Session>();
export function storageReview(target: Session, id: string) {
  const review = reviews.get(target);
  if (!review || review.reviewId !== id)
    throw new Error('Storage has changed. Refresh and review it again.');
  return review;
}
export function invalidateStorage(target: Session) {
  siteDetails.delete(target);
  measurements.delete(target);
  reviews.delete(target);
}

export async function measureStorage(
  target: Session,
  profile: { id: string; name: string; groups: string[]; origins: string[] },
  context: string,
  assertAccess: () => void,
  refresh = false,
): Promise<StorageProfile> {
  assertAccess();
  if (storageMutations.has(target))
    throw new Error('Storage is being cleared. Try again when it finishes.');
  let entry = measurements.get(target);
  if (
    refresh ||
    !entry ||
    entry.context !== context ||
    Date.now() - entry.time >= 60000
  ) {
    const work = scanStorage(target, profile);
    entry = { time: Date.now(), context, work };
    measurements.set(target, entry);
  }
  const result = await entry.work;
  assertAccess();
  if (storageMutations.has(target) || measurements.get(target) !== entry)
    throw new Error('Storage has changed. Refresh it again.');
  reviews.set(target, result);
  return result;
}

async function scanStorage(
  target: Session,
  profile: { id: string; name: string; groups: string[]; origins: string[] },
): Promise<StorageProfile> {
  const [metadata, cookies, cacheBytes] = await Promise.all([
    storageMetadata(target.getStoragePath()),
    bound(target.cookies.get({}), 4000).catch(() => undefined),
    bound(target.getCacheSize(), 4000).catch(() => null),
  ]);
  const origins = new Set(
    [...profile.origins, ...metadata.origins]
      .map(websiteOrigin)
      .filter((origin): origin is string => !!origin),
  );
  const exactCookies = new Map<string, number>(),
    domainCookies = new Map<string, number>();
  const knownHosts = new Set(
    [...origins].map((origin) => new URL(origin).hostname),
  );
  for (const cookie of (cookies || []).slice(0, 10000)) {
    const host = cookie.domain?.replace(/^\./, '');
    const origin = websiteOrigin(
      `${cookie.secure ? 'https' : 'http'}://${host}`,
    );
    if (origin && !knownHosts.has(new URL(origin).hostname))
      origins.add(origin);
    if (host) {
      const counts = cookie.domain?.startsWith('.')
        ? domainCookies
        : exactCookies;
      counts.set(host, (counts.get(host) || 0) + 1);
    }
  }
  const all = [...origins].sort();
  let partial =
    metadata.partial ||
    !cookies ||
    (cookies?.length || 0) > 10000 ||
    cacheBytes === null ||
    all.length > 500;
  const sites: StorageSite[] = all.slice(0, 500).map((origin) => {
    const host = new URL(origin).hostname,
      parts = host.split('.');
    const count =
      (exactCookies.get(host) || 0) +
      parts.reduce(
        (total, _part, index) =>
          total + (domainCookies.get(parts.slice(index).join('.')) || 0),
        0,
      );
    return { origin, usageBytes: null, cookies: count, breakdown: [] };
  });
  if (sites.length) {
    try {
      await withStorageProbe(target, false, async (contents, deadline) => {
        let index = 0;
        const read = async () => {
          while (
            index < sites.length &&
            Date.now() < deadline &&
            !contents.isDestroyed()
          ) {
            const site = sites[index++];
            try {
              const quota = await bound(
                contents.debugger.sendCommand('Storage.getUsageAndQuota', {
                  origin: site.origin,
                }),
                750,
              );
              if (
                typeof quota.usage !== 'number' ||
                !Number.isFinite(quota.usage) ||
                quota.usage < 0
              )
                throw new Error('Unavailable');
              site.usageBytes = quota.usage;
              site.breakdown = (
                Array.isArray(quota.usageBreakdown) ? quota.usageBreakdown : []
              )
                .filter((item: { usage: number }) => bytes(item.usage) > 0)
                .map((item: { storageType: string; usage: number }) => ({
                  label: labels[item.storageType] || 'Other site data',
                  bytes: bytes(item.usage),
                }));
            } catch {
              partial = true;
            }
          }
        };
        await Promise.all(
          Array.from({ length: Math.min(4, sites.length) }, read),
        );
        if (index < sites.length) partial = true;
      });
    } catch {
      partial = true;
    }
  }
  sites.sort((a, b) => (b.usageBytes ?? -1) - (a.usageBytes ?? -1));
  return {
    id: profile.id,
    name: profile.name,
    groups: profile.groups,
    reviewId: randomUUID(),
    diskBytes: metadata.diskBytes,
    cacheBytes,
    partial: !!partial,
    sites,
  };
}

async function withStorageProbe<T>(
  target: Session,
  local: boolean,
  execute: (contents: Electron.WebContents, deadline: number) => Promise<T>,
): Promise<T> {
  const probe = new WebContentsView({
    webPreferences: {
      session: target,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      javascript: false,
      focusOnNavigation: false,
    },
  });
  const contents = probe.webContents,
    deadline = Date.now() + 6000;
  const close = () => {
    if (!contents.isDestroyed()) contents.close({ waitForBeforeUnload: false });
  };
  const timer = setTimeout(close, 6000);
  try {
    await bound(contents.loadURL('about:blank'), 1000);
    contents.debugger.attach('1.3');
    if (local) {
      await bound(contents.debugger.sendCommand('DOMStorage.enable'), 750);
      await bound(
        contents.debugger.sendCommand('Network.setBypassServiceWorker', {
          bypass: true,
        }),
        750,
      );
      await bound(
        contents.debugger.sendCommand('Network.setCacheDisabled', {
          cacheDisabled: true,
        }),
        750,
      );
      contents.debugger.on('message', (_event, method, parameters) => {
        if (method === 'Fetch.requestPaused')
          void contents.debugger
            .sendCommand('Fetch.fulfillRequest', {
              requestId: parameters.requestId,
              responseCode: 200,
              responseHeaders: [{ name: 'Content-Type', value: 'text/html' }],
              body: Buffer.from(
                '<!doctype html><title>Storage measurement</title>',
              ).toString('base64'),
            })
            .catch(() => {});
      });
      await bound(
        contents.debugger.sendCommand('Fetch.enable', {
          patterns: [{ urlPattern: '*', requestStage: 'Request' }],
        }),
        750,
      );
    }
    return await execute(contents, deadline);
  } finally {
    clearTimeout(timer);
    close();
  }
}
const siteDetails = new WeakMap<Session, Map<string, Promise<StorageSite>>>();
export async function measureStorageSite(
  target: Session,
  reviewId: string,
  origin: string,
): Promise<StorageSite> {
  const profile = storageReview(target, reviewId);
  if (storageMutations.has(target))
    throw new Error('Storage is being cleared.');
  const site = profile.sites.find((item) => item.origin === origin);
  if (!site) throw new Error('Refresh storage before inspecting this website.');
  if (site.detailsLoaded) return site;
  const key = reviewId + '\0' + origin;
  const cache =
    siteDetails.get(target) || new Map<string, Promise<StorageSite>>();
  siteDetails.set(target, cache);
  let work = cache.get(key);
  if (!work) {
    work = withStorageProbe(target, true, async (contents) => {
      await bound(contents.loadURL(origin + '/'), 1000);
      const local = await bound(
        contents.debugger.sendCommand('DOMStorage.getDOMStorageItems', {
          storageId: { securityOrigin: origin, isLocalStorage: true },
        }),
        750,
      );
      const localBytes = (local.entries || []).reduce(
        (total: number, item: string[]) =>
          total + (item[0].length + item[1].length) * 2,
        0,
      );
      const existing = site.breakdown
        .filter((item) => item.label.startsWith('Local storage'))
        .reduce((total, item) => total + item.bytes, 0);
      return {
        ...site,
        detailsLoaded: true,
        usageBytes:
          site.usageBytes === null
            ? null
            : site.usageBytes + Math.max(0, localBytes - existing),
        breakdown: [
          ...site.breakdown.filter(
            (item) => !item.label.startsWith('Local storage'),
          ),
          ...(localBytes
            ? [{ label: 'Local storage (estimate)', bytes: localBytes }]
            : []),
        ],
      };
    });
    if (cache.size >= 100) cache.delete(cache.keys().next().value!);
    cache.set(key, work);
  }
  try {
    const result = await work;
    storageReview(target, reviewId);
    if (storageMutations.has(target))
      throw new Error('Storage is being cleared.');
    Object.assign(site, result);
    return result;
  } catch (error) {
    cache.delete(key);
    throw error;
  }
}
