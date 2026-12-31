import { localDocumentURL } from './localDocuments';
import { isNotificationPage } from './backgroundNotifications';
import { profilePartition } from '../utils/groups';
import fs from 'fs';
import { workspaceOptions } from './kudiumWorkspace';
import { aiDownloadPath, keepAIDownload, deleteAIDownloadFile, forgetAIDownloadText } from './aiDownloadFiles';
import { reportStorageFailure, requestStorageCheck } from './storagePressureEvents';
import { isPrivateSession } from './privateSessions';
import path from 'path';
import { createHash, randomUUID } from 'crypto';
import {
  app,
  BrowserWindow,
  DownloadItem,
  ipcMain,
  IpcMainInvokeEvent,
  MenuItemConstructorOptions,
  Session,
  session,
  screen,
  shell,
  WebContents,
} from 'electron';
import {
  expiredRecord,
  retentionCutoff,
} from '../browser/systemSpaceRetention';
import { nativeMenuLabels } from '../browser/menuLabels';
import {
  DownloadAction,
  DownloadRecord,
  DownloadRecoveryInfo,
  downloadKind,
} from '../browser/downloads';
import { getBrowserPreferences } from './preferences';
import { ThumbnailCache } from './thumbnailCache';
import {
  parseDownloadRecords,
  parseDownloadRetrySource,
} from './downloadRecords';
import { loadDownloadImage } from './localImage';
import { watchIPCRequest } from './ipcRequestBinding';
import { animateDownload } from './downloadAnimation';

const sessions = new WeakSet<Session>();
const items = new Map<string, DownloadItem>();
const owners = new WeakMap<DownloadItem, Session>();
const savePickers = new WeakSet<DownloadItem>();
interface AIDownloadLease {scope?:string | null; owner:string; signal:AbortSignal; current:()=>boolean; cancelled?:boolean}
const aiDownloadOwners = new Map<WebContents, AIDownloadLease>();
const pendingAIDownloads = new Map<WebContents, Map<string, AIDownloadLease & {timer:ReturnType<typeof setTimeout>}>>();
/** Only an approved action on an owned page can redirect its download. */
export function authorizeAIDownloads(contents: WebContents, owner: string, signal: AbortSignal, current: () => boolean, scope: string | null = null) {
  aiDownloadOwners.set(contents, {owner,signal,current,scope});
}
/** An observed link keeps one exact URL authorized while its response arrives. */
export function authorizeAIDownloadURL(contents: WebContents, url: string, owner: string, signal: AbortSignal, current: () => boolean, scope: string | null = null) {
  let pending = pendingAIDownloads.get(contents);
  if (!pending) {
    pending = new Map(); pendingAIDownloads.set(contents,pending);
    contents.once('destroyed', () => { const entries=pendingAIDownloads.get(contents); entries?.forEach(entry=>clearTimeout(entry.timer)); pendingAIDownloads.delete(contents); aiDownloadOwners.delete(contents); });
  }
  if (pending.size >= 8 && !pending.has(url)) throw new Error('Wait for pending file responses before downloading more.');
  clearTimeout(pending.get(url)?.timer);
  const timer = setTimeout(() => { pending!.delete(url); },30000); timer.unref?.();
  pending.set(url,{owner,signal,current,timer,scope});
}
export function releaseAIDownloads(owner: string, cancelPending = false) {
  for (const [contents, lease] of aiDownloadOwners) if (lease.owner === owner) aiDownloadOwners.delete(contents);
  if (cancelPending) for (const entries of pendingAIDownloads.values()) for (const lease of entries.values()) if (lease.owner === owner) lease.cancelled=true;
}
const sourceContents = new Map<string, number>();
const sourceKeys = new WeakMap<WebContents, string>();
const sessionProfiles = new WeakMap<Session, string>();
const recordSessions = new Map<string, Session>();
const downloadListeners = new Set<(target?: Session) => void>();
const extensionRequests = new WeakMap<Session, Map<string, { filename?: string; saveAs?: boolean; resolve: (id: string) => void; reject: (reason: Error) => void; timer: ReturnType<typeof setTimeout> }>>();
export function registerExtensionDownloadProfile(target: Session, profile: string) { sessionProfiles.set(target, profile); trackDownloads(target); }
export function onDownloadsChanged(listener: (target?: Session) => void) { downloadListeners.add(listener); return () => downloadListeners.delete(listener); }
/** Extension access stays inside its loaded profile and the existing download library. */
export function getExtensionDownloads(target: Session) {
  const profile = sessionProfiles.get(target);
  const raw = new Map(recordsFor(isPrivateSession(target) ? target : undefined).map(record => [record.id, record]));
  return getDownloadHistory(target).filter(record => recordSessions.get(record.id) === target || (!!profile && raw.get(record.id)?.retrySource?.profile === profile)).map(record => ({ ...record, url: raw.get(record.id)?.retrySource?.url || '' }));
}
export function startExtensionDownload(target: Session, options: {url: string; filename?: string; saveAs?: boolean; headers?: {name: string; value: string}[]}) {
  const url = new URL(options.url);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error('Downloads require an HTTP(S) URL without embedded credentials.');
  if (options.filename !== undefined && (typeof options.filename !== 'string' || options.filename.length > 512 || !options.filename || options.filename.split(/[\\/]/).some(part => !part || part === '.' || part === '..') || /[\x00-\x1f:]/.test(options.filename))) throw new Error('Invalid relative download filename.');
  if (options.saveAs !== undefined && typeof options.saveAs !== 'boolean') throw new Error('Invalid save dialog option.');
  if (options.headers && (!Array.isArray(options.headers) || options.headers.length > 30 || options.headers.some(header => !header || !/^[A-Za-z0-9-]+$/.test(header.name) || typeof header.value !== 'string' || /[\r\n\0]/.test(header.value)))) throw new Error('Invalid download headers.');
  let pending = extensionRequests.get(target);
  if (!pending) { pending = new Map(); extensionRequests.set(target, pending); }
  if (pending.has(url.href) || pending.size >= 8) throw new Error('Wait for pending downloads.');
  trackDownloads(target);
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => { pending!.delete(url.href); reject(new Error('Download did not start.')); }, 30000); timer.unref();
    pending!.set(url.href, { filename: options.filename?.replace(/\\/g, '/'), saveAs: options.saveAs, resolve, reject, timer });
    try { target.downloadURL(url.href, options.headers ? {headers: Object.fromEntries(options.headers.map(header => [header.name, header.value]))} : {}); }
    catch (error) { clearTimeout(timer); pending!.delete(url.href); reject(error); }
  });
}
interface InterruptedTransfer {
  record: DownloadRecord;
  session: Session;
  options: Electron.CreateInterruptedDownloadOptions;
  file: { dev: number; ino: number; size: number; mtimeMs: number };
}
const interruptedTransfers = new Map<string, InterruptedTransfer>();
const pendingResumeIds = new Set<string>();
const pendingResumes = new WeakMap<Session, InterruptedTransfer & {
  timer: ReturnType<typeof setTimeout>;
}>();
const timedOutResumes = new WeakSet<DownloadRecord>();
const stalled = new WeakSet<DownloadItem>();
const activityTimers = new WeakMap<DownloadItem, ReturnType<typeof setTimeout>>();

function clearPendingResume(owner: Session) {
  const pending = pendingResumes.get(owner);
  if (!pending) return;
  clearTimeout(pending.timer);
  pendingResumes.delete(owner);
  pendingResumeIds.delete(pending.record.id);
}

function checkPartialFile(transfer: InterruptedTransfer) {
  const { record, file: previous } = transfer;
  let file: fs.Stats;
  try {
    file = fs.lstatSync(record.path);
  } catch {
    throw new Error('The partial file was moved or removed. Use Download again.');
  }
  if (!file.isFile() || file.nlink !== 1 || file.dev !== previous.dev ||
      file.ino !== previous.ino || file.size !== previous.size ||
      file.mtimeMs !== previous.mtimeMs) {
    throw new Error('The partial file was changed or replaced. Use Download again.');
  }
}

// Silence the indicator after a gap in bytes without cancelling the transfer.
// Same-byte progress notifications must not keep the animation alive.
function watchProgress(item: DownloadItem, record: DownloadRecord, target?: Session) {
  clearTimeout(activityTimers.get(item));
  activityTimers.delete(item);
  stalled.delete(item);
  if (items.get(record.id) !== item || record.state !== 'progressing' ||
      record.paused || (savePickers.has(item) && !item.getSavePath())) return;
  const deadline = setTimeout(() => {
    activityTimers.delete(item);
    if (items.get(record.id) !== item) return;
    stalled.add(item);
    publish(target);
  }, 30000);
  deadline.unref?.();
  activityTimers.set(item, deadline);
}
export const bindDownloadSource = (
  contents: WebContents,
  sourceKey: string,
  profile?: string,
) => {
  sourceKeys.set(contents, sourceKey);
  if (profile && !isPrivateSession(contents.session))
    sessionProfiles.set(contents.session, profile);
};
const thumbnails = new ThumbnailCache();
const fileDrags = new WeakMap<WebContents, {
  id: string; file: string; dev: number; ino: number; size: number;
  mtimeMs: number; icon: Electron.NativeImage; expires: number;
}>();
let records: DownloadRecord[] | undefined;
const privateRecords = new WeakMap<Session, DownloadRecord[]>();
let recoveryBlocked = false;
let recoveryFile: string | undefined;
let recoveryCleared = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let opener: (() => void) | undefined;
let trusted: ((contents: WebContents) => boolean) | undefined;
const filename = () =>
  path.join(app.getPath('userData'), 'download-history.json');
function history() {
  if (!records) {
    let raw: Buffer | undefined;
    const preserve = () => {
      if (!raw) {
        recoveryBlocked = true;
        return;
      }
      try {
        const digest = createHash('sha256').update(raw).digest('hex');
        let backup = `${filename()}.recovery-${digest}.json`;
        if (fs.existsSync(backup)) {
          const file = fs.lstatSync(backup);
          if (
            file.isFile() &&
            file.size === raw.length &&
            fs.readFileSync(backup).equals(raw)
          ) {
            recoveryFile = backup;
            return;
          }
          backup = `${filename()}.recovery-${digest}-${randomUUID()}.json`;
        }
        fs.writeFileSync(backup, raw, { mode: 0o600, flag: 'wx' });
        recoveryFile = backup;
      } catch {
        recoveryBlocked = true;
      }
    };
    try {
      if (fs.statSync(filename()).size > 16 * 1024 * 1024)
        throw new Error('History too large');
      raw = fs.readFileSync(filename());
      if (raw.length > 16 * 1024 * 1024) {
        raw = undefined;
        throw new Error('History too large');
      }
      const parsed = parseDownloadRecords(JSON.parse(raw.toString('utf8')));
      records = parsed.records;
      if (parsed.damaged) preserve();
    } catch (error) {
      records = [];
      if ((error as { code?: string }).code !== 'ENOENT') preserve();
    }
  }
  return records!;
}
export function getDownloadRecovery(): DownloadRecoveryInfo {
  history();
  let status: DownloadRecoveryInfo['status'] = 'none';
  if (recoveryFile && !recoveryCleared) status = 'recovered';
  if (recoveryBlocked) status = 'blocked';
  const target = recoveryBlocked ? filename() : recoveryFile;
  return {
    status,
    canReveal: status !== 'none' && Boolean(target && fs.existsSync(target)),
  };
}
function completedFile(record: DownloadRecord) {
  if (
    record.state !== 'completed' ||
    !path.isAbsolute(record.path) ||
    record.path.includes('\0')
  )
    return false;
  try {
    return fs.lstatSync(record.path).isFile();
  } catch {
    return false;
  }
}
const recordsFor = (target?: Session) =>
  target && isPrivateSession(target)
    ? privateRecords.get(target) || []
    : history();
export const getDownloadHistory = (target?: Session) =>
  recordsFor(target)
    .map(entry => {
      const { retrySource, ...record } = entry;
      const item = items.get(record.id);
      const resuming = pendingResumeIds.has(record.id);
      return {
        ...record,
        ...(record.aiManaged && record.state === 'completed' && !target && { canKeep: true }),
        active: !!item,
        ...(item && stalled.has(item) && { stalled: true }),
        ...(resuming && { resuming: true }),
        ...(timedOutResumes.has(entry) && { resumeFailed: true }),
        awaitingSaveLocation: !!item && savePickers.has(item) && !item.getSavePath(),
        resumable: !!item?.canResume() || (interruptedTransfers.has(record.id) && !resuming),
        retryable: !item && !resuming &&
          ['interrupted', 'cancelled'].includes(record.state) &&
          !!parseDownloadRetrySource(retrySource, !!target && isPrivateSession(target)),
      };
    })
    .sort((a, b) => b.startedAt - a.startedAt);
export const getDownloadsForContents = (contents: WebContents) =>
  getDownloadHistory(contents.session).filter(
    (record) =>
      sourceContents.get(record.id) === contents.id ||
      (!!record.sourceKey && record.sourceKey === sourceKeys.get(contents)),
  );

function publish(owner?: Session) {
  const target = owner && isPrivateSession(owner) ? owner : undefined;
  let snapshot: DownloadRecord[] | undefined;
  downloadListeners.forEach(listener => { try { listener(target); } catch { /* Extension listeners must not interrupt native downloads. */ } });
  BrowserWindow.getAllWindows().forEach((window) => {
    if (
      !window.isDestroyed() &&
      trusted?.(window.webContents) &&
      (target
        ? window.webContents.session === target
        : !isPrivateSession(window.webContents.session))
    )
      window.webContents.send(
        'browser-downloads-changed',
        snapshot ??= getDownloadHistory(target),
      );
  });
}
function saveRecords(next: DownloadRecord[]) {
  if (recoveryBlocked)
    throw new Error(
      'Download history could not be preserved. Existing history was not changed.',
    );
  try {
    fs.mkdirSync(path.dirname(filename()), { recursive: true });
    fs.writeFileSync(`${filename()}.tmp`, JSON.stringify(next), { mode: 0o600 });
    fs.renameSync(`${filename()}.tmp`, filename());
  } catch (error) {
    reportStorageFailure(error);
    throw error;
  }
}
function commitRecords(next: DownloadRecord[], target?: Session) {
  const previous = recordsFor(target);
  if (target && isPrivateSession(target)) {
    privateRecords.set(target, next);
  } else {
    saveRecords(next);
    records = next;
    if (timer) clearTimeout(timer);
    timer = undefined;
  }
  const retained = new Set(next.map((record) => record.id));
  previous.forEach((record) => {
    if (!retained.has(record.id)) {
      interruptedTransfers.delete(record.id);
      recordSessions.delete(record.id);
      sourceContents.delete(record.id);
      thumbnails.delete(record.id);
    }
  });
  publish(target);
}
// Only remove records present when cleanup started. Downloads may finish or
// start while file operations are pending.
async function cleanDownloads(target?: Session, cutoff?: number) {
  const current = recordsFor(target);
  const privateMode = !!target && isPrivateSession(target);
  if (!privateMode && recoveryBlocked)
    throw new Error('Download history could not be preserved. Existing history was not changed.');
  const idle = (record: DownloadRecord) =>
    !items.has(record.id) && !pendingResumeIds.has(record.id);
  const candidates = current.filter(record => idle(record) &&
    (cutoff === undefined || (record.aiManaged && (record.endedAt ?? record.startedAt) <= cutoff)));
  const removed = new Set<DownloadRecord>();
  const signal = new AbortController().signal;
  let failed = false;
  for (const record of candidates) {
    if (record.aiManaged) {
      try {
        await deleteAIDownloadFile(record, privateMode, signal, () => {
          if (!idle(record) || !recordsFor(target).includes(record))
            throw new Error('Download changed during cleanup.');
        });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          failed = true;
          continue;
        }
        forgetAIDownloadText(record.id);
      }
    }
    removed.add(record);
  }
  const latest = recordsFor(target);
  const next = latest.filter(record => !removed.has(record) || !idle(record));
  if (next.length !== latest.length || cutoff === undefined) commitRecords(next, target);
  if (failed) throw new Error('Some AI files changed or are in use. They remain in Downloads. Try again later.');
}

export function clearWorkspaceDownloads() {
  return cleanDownloads(undefined,Number.POSITIVE_INFINITY);
}
export function expireAIDownloads(now = Date.now()) {
  return cleanDownloads(undefined, now - workspaceOptions().retentionDays * 24 * 60 * 60 * 1000);
}

export function pruneDownloadHistory(days: number, now = Date.now()) {
  const cutoff = retentionCutoff(days, now);
  if (cutoff === undefined) return 0;
  const current = history();
  if (recoveryBlocked) return 0;
  const next = current.filter(
    (record) =>
      record.aiManaged || pendingResumeIds.has(record.id) || items.has(record.id) ||
      !expiredRecord(record.endedAt ?? record.startedAt, cutoff),
  );
  if (next.length === current.length) return 0;
  commitRecords(next);
  return current.length - next.length;
}
function persist() {
  try {
    saveRecords(history());
  } catch {
    // eslint-disable-next-line no-console
    console.error('Unable to save download history');
  }
  publish();
}
function changed(immediate = false, target?: Session) {
  if (target && isPrivateSession(target)) {
    publish(target);
    return;
  }
  if (immediate) {
    if (timer) clearTimeout(timer);
    timer = undefined;
    persist();
  } else if (!timer)
    timer = setTimeout(() => {
      timer = undefined;
      persist();
    }, 250);
}
export const hasActiveDownloads = (browserSession: Session) =>
  [...items.values()].some(
    (item) =>
      owners.get(item) === browserSession && item.getState() === 'progressing',
  );
function occupiedPath(entryPath: string) {
  try {
    fs.lstatSync(entryPath);
    return true;
  } catch {
    return false;
  }
}
export function trackDownloads(browserSession: Session) {
  if (sessions.has(browserSession)) return;
  sessions.add(browserSession);
  browserSession.on('will-download', (event, item, contents) => {
    if (contents && isNotificationPage(contents)) {
      event.preventDefault();
      return;
    }
    const privateMode = isPrivateSession(browserSession);
    // Electron creates a detached, interrupted item for createInterruptedDownload.
    // A late callback must never become a new download or consume a URL request.
    const restored = !contents && item.getState() === 'interrupted' && !!item.getSavePath();
    const resuming = restored ? pendingResumes.get(browserSession) : undefined;
    if (restored) {
      if (!resuming || item.getSavePath() !== resuming.record.path ||
          item.getReceivedBytes() !== resuming.options.offset ||
          item.getTotalBytes() !== resuming.options.length) {
        event.preventDefault();
        return;
      }
      clearPendingResume(browserSession);
      interruptedTransfers.delete(resuming.record.id);
      try {
        checkPartialFile(resuming);
      } catch {
        event.preventDefault();
        publish(privateMode ? browserSession : undefined);
        return;
      }
      delete resuming.record.endedAt;
    }
    const requestURL = resuming ? undefined : item.getURLChain?.()[0];
    const extensionRequest = requestURL ? extensionRequests.get(browserSession)?.get(requestURL) : undefined;
    if (extensionRequest) { clearTimeout(extensionRequest.timer); extensionRequests.get(browserSession)!.delete(requestURL!); }
    if (privateMode && !privateRecords.has(browserSession))
      privateRecords.set(browserSession, []);
    const target = privateMode ? browserSession : undefined;
    const downloadPointer = screen.getCursorScreenPoint();
    let animated = false;
    const animate = () => {
      if (
        animated ||
        !contents ||
        !item.getSavePath() ||
        item.getState() === 'cancelled'
      )
        return;
      animated = true;
      changed(true, target);
      animateDownload(contents, downloadPointer).catch(() => {});
    };
    const id = resuming?.record.id || randomUUID();
    if (contents) sourceContents.set(id, contents.id);
    const preferences = getBrowserPreferences();
    const directory = preferences.downloadDirectory || app.getPath('downloads');
    const suggested = Array.from(path.basename(item.getFilename()))
      .filter(
        (character) =>
          character.charCodeAt(0) > 31 && character.charCodeAt(0) !== 127,
      )
      .join('');
    const name = extensionRequest?.filename ||
      (!suggested || suggested === '.' || suggested === '..' ? 'download' : suggested);
    const pending = contents && pendingAIDownloads.get(contents);
    const pendingURL = item.getURLChain?.()[0];
    const expected = pendingURL && pending?.get(pendingURL);
    if (expected) { clearTimeout(expected.timer); pending?.delete(pendingURL); }
    if (expected && (expected.cancelled || expected.signal.aborted || !expected.current())) { item.cancel(); extensionRequest?.reject(new Error('Download cancelled.')); return; }
    const aiLease = expected || (contents && aiDownloadOwners.get(contents));
    const aiManaged = !!aiLease && !aiLease.signal.aborted && aiLease.current();
    let destination: string;
    try { destination = resuming?.record.path || (aiManaged ? aiDownloadPath(name, privateMode, aiLease?.scope) : path.join(directory, name)); }
    catch { item.cancel(); extensionRequest?.reject(new Error('Download folder is unavailable.')); requestStorageCheck(app.getPath(privateMode ? 'temp' : 'userData')); return; }
    let suffix = 1;
    const activePaths = new Set(
      [...items.values()].map((active) => active.getSavePath()),
    );
    while (
      !resuming &&
      (occupiedPath(destination) || activePaths.has(destination))
    ) {
      const parsed = path.parse(name);
      destination = path.join(
        path.dirname(destination),
        `${parsed.name} (${suffix})${parsed.ext}`,
      );
      suffix += 1;
    }
    if (extensionRequest?.filename) {
      try {
        const root = fs.realpathSync(directory);
        let parent = root;
        for (const segment of path.dirname(name).split('/').filter(part => part !== '.')) {
          parent = path.join(parent, segment);
          if (!fs.existsSync(parent)) fs.mkdirSync(parent);
          const stat = fs.lstatSync(parent);
          if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('Invalid download folder.');
        }
        destination = path.join(parent, path.basename(destination));
      } catch {
        item.cancel(); extensionRequest.reject(new Error('Download folder is unavailable.')); return;
      }
    }
    if (!resuming && !aiManaged && (privateMode || preferences.askDownloadLocation || extensionRequest?.saveAs)) {
      savePickers.add(item);
      item.setSaveDialogOptions({
        defaultPath: destination,
        ...(privateMode && { title: 'Save private download' }),
      });
    } else if (!resuming) item.setSavePath(destination);
    const record: DownloadRecord = resuming?.record || {
      id,
      ...(aiManaged && {aiManaged:true}),
      sourceKey: contents ? sourceKeys.get(contents) : undefined,
      name: path.basename(item.getSavePath() || destination),
      path: item.getSavePath() || destination,
      mime: item.getMimeType(),
      startedAt: Date.now(),
      receivedBytes: 0,
      totalBytes: item.getTotalBytes(),
      state: 'progressing',
      paused: false,
      retrySource: parseDownloadRetrySource(
        {
          url: item.getURLChain?.()[0],
          profile: sessionProfiles.get(browserSession),
        },
        privateMode,
      ),
    };
    if (!resuming) recordsFor(target).push(record);
    items.set(id, item);
    owners.set(item, browserSession);
    recordSessions.set(id, browserSession);
    extensionRequest?.resolve(id);
    const update = () => {
      // A suggested path alone does not mean the Save dialog was accepted.
      if (item.getReceivedBytes() > 0 || item.getState() === 'completed')
        animate();
      record.path = item.getSavePath() || record.path;
      record.name = path.basename(record.path);
      record.receivedBytes = item.getReceivedBytes();
      record.totalBytes = item.getTotalBytes();
      record.state = item.getState();
      record.paused = item.isPaused();
    };
    item.on('updated', () => {
      if (items.get(id) !== item) return;
      const { receivedBytes, paused, state } = record;
      update();
      if (receivedBytes !== record.receivedBytes || paused !== record.paused ||
          state !== record.state || (!activityTimers.has(item) && !stalled.has(item)))
        watchProgress(item, record, target);
      changed(false, target);
    });
    item.once('done', (_event, state) => {
      if (items.get(id) !== item) return;
      clearTimeout(activityTimers.get(item));
      activityTimers.delete(item);
      update();
      record.state = state;
      if (state === 'completed') record.viewed = false;
      if (record.aiManaged && state === 'completed') { try { fs.chmodSync(record.path, 0o600); } catch { /* Folder remains private. */ } }
      record.paused = false;
      record.endedAt = Date.now();
      items.delete(id);
      interruptedTransfers.delete(id);
      if (state === 'interrupted') {
        requestStorageCheck(path.dirname(record.path));
        try {
          const file = fs.lstatSync(record.path);
          const urlChain = item.getURLChain?.();
          const eTag = item.getETag?.() || '';
          const lastModified = item.getLastModifiedTime?.() || '';
          if (
            file.isFile() &&
            file.nlink === 1 &&
            file.size === record.receivedBytes &&
            file.size > 0 &&
            file.size < record.totalBytes &&
            urlChain?.length &&
            urlChain.length <= 20 &&
            urlChain.every(
              (url) => !!parseDownloadRetrySource({ url }, true),
            ) &&
            ((eTag && !eTag.startsWith('W/')) ||
              Number.isFinite(Date.parse(lastModified))) &&
            !/[\r\n\0]/.test(eTag + lastModified) &&
            eTag.length <= 1024 &&
            lastModified.length <= 1024
          ) {
            interruptedTransfers.set(id, {
              record,
              session: browserSession,
              file: {
                dev: file.dev,
                ino: file.ino,
                size: file.size,
                mtimeMs: file.mtimeMs,
              },
              options: {
                path: record.path,
                urlChain,
                mimeType: record.mime,
                offset: file.size,
                length: record.totalBytes,
                eTag,
                lastModified,
                startTime: record.startedAt / 1000,
              },
            });
          }
        } catch {
          /* Missing or modified partial files require Download again. */
        }
      }
      changed(true, target);
    });
    changed(true, target);
    if (!privateMode && !preferences.askDownloadLocation) animate();
    if (resuming) {
      try {
        item.resume();
        if (items.get(id) !== item) return;
        update();
        changed(true, target);
      } catch {
        if (items.get(id) === item) {
          items.delete(id);
          record.state = 'interrupted';
          record.endedAt = Date.now();
          interruptedTransfers.set(id, { record, session: browserSession, options: resuming.options, file: resuming.file });
          event.preventDefault();
          changed(true, target);
        }
        return;
      }
    }
    watchProgress(item, record, target);
  });
}
// Register before browser views load so downloads from native viewers and
// other browser-owned contents use the same library as regular tabs.
export function registerDownloadTracking() {
  app.on('session-created', trackDownloads);
  return app.whenReady().then(() => trackDownloads(session.defaultSession));
}

export async function performDownloadAction(
  action: DownloadAction,
  id?: string,
  target?: Session,
) {
  if (
    ![
      'get',
      'viewed',
      'open',
      'open-file',
      'open-browser',
      'reveal',
      'pause',
      'resume',
      'retry',
      'cancel',
      'keep',
      'remove',
      'clear',
      'reveal-recovery',
    ].includes(action) ||
    (id !== undefined && (typeof id !== 'string' || id.length > 128))
  )
    throw new Error('Invalid download request');
  if (target && isPrivateSession(target) && action === 'reveal-recovery')
    throw new Error('Private downloads have no saved recovery history.');
  if (action === 'reveal-recovery') {
    history();
    const target = recoveryBlocked ? filename() : recoveryFile;
    if (!target || !fs.existsSync(target))
      throw new Error('The recovery file is no longer available.');
    shell.showItemInFolder(target);
    return getDownloadHistory();
  }
  if (action === 'get') return getDownloadHistory(target);
  if (action === 'viewed') {
    const unseen = recordsFor(target).filter(entry => entry.state === 'completed' && !entry.viewed);
    if (unseen.length) {
      unseen.forEach(entry => { entry.viewed = true; });
      changed(true, target);
    }
    return getDownloadHistory(target);
  }
  if (action === 'open') {
    opener?.();
    return getDownloadHistory(target);
  }
  if (action === 'clear') {
    await cleanDownloads(target);
    if (!target) recoveryCleared = true;
    return getDownloadHistory(target);
  }
  const record = recordsFor(target).find((entry) => entry.id === id);
  if (!record) throw new Error('Download is no longer in history');
  const item = items.get(record.id);
  if (action === 'keep') {
    if (target || !record.aiManaged || item || pendingResumeIds.has(record.id))
      throw new Error('Choose a completed AI download in a regular window.');
    await keepAIDownload(record, file => {
      if (!history().includes(record) || items.has(record.id))
        throw new Error('Download changed while saving.');
      const kept = {...record, name:path.basename(file), path:file, aiManaged:false, retrySource:undefined};
      commitRecords(history().map(entry => entry === record ? kept : entry));
    });
    await deleteAIDownloadFile(record,false,new AbortController().signal).catch(() => {
      forgetAIDownloadText(record.id);
      throw new Error('Saved in Files, but the temporary original could not be removed.');
    });
  } else if (action === 'remove') {
    if (item || pendingResumeIds.has(record.id))
      throw new Error('Finish or cancel this download before removing it');
    commitRecords(
      recordsFor(target).filter((entry) => entry.id !== id),
      target,
    );
    thumbnails.delete(record.id);
  } else if (action === 'open-file' || action === 'reveal' || action === 'open-browser') {
    if (!completedFile(record))
      throw new Error('The downloaded file was moved, removed or replaced');
    if (action === 'open-browser') return { url: await localDocumentURL(record.path) };
    if (action === 'reveal') shell.showItemInFolder(record.path);
    else if (await shell.openPath(record.path))
      throw new Error('The file could not be opened');
  } else if (action === 'resume' && !item) {
    const continuation = interruptedTransfers.get(record.id);
    if (
      !continuation ||
      pendingResumeIds.has(record.id) ||
      pendingResumes.has(continuation.session)
    )
      throw new Error('This download cannot be resumed. Use Download again.');
    timedOutResumes.delete(record);
    try {
      checkPartialFile(continuation);
    } catch (error) {
      interruptedTransfers.delete(record.id);
      publish(target);
      throw error;
    }
    const owner = continuation.session;
    const deadline = setTimeout(() => {
      if (pendingResumes.get(owner)?.timer !== deadline) return;
      clearPendingResume(owner);
      timedOutResumes.add(record);
      publish(target);
    }, 15000);
    deadline.unref?.();
    pendingResumes.set(owner, { ...continuation, timer: deadline });
    pendingResumeIds.add(record.id);
    try {
      owner.createInterruptedDownload(continuation.options);
      if (pendingResumeIds.has(record.id)) publish(target);
    } catch (error) {
      clearPendingResume(owner);
      publish(target);
      throw error;
    }
  } else if (action === 'retry') {
    const privateMode = !!target && isPrivateSession(target);
    const source = parseDownloadRetrySource(record.retrySource, privateMode);
    if (
      item ||
      pendingResumeIds.has(record.id) ||
      !['interrupted', 'cancelled'].includes(record.state) ||
      !source
    )
      throw new Error(
        'This download cannot be restarted. Open the website and download it again.',
      );
    if (!privateMode && recoveryBlocked)
      throw new Error(
        'Resolve download history recovery before starting another download.',
      );
    const originalSession = privateMode
      ? target!
      : session.fromPartition(profilePartition(String(source.profile)));
    if (source.profile && !privateMode)
      sessionProfiles.set(originalSession, source.profile);
    trackDownloads(originalSession);
    // Start a fresh transfer through normal collision-safe destination selection.
    originalSession.downloadURL(source.url);
  } else if (['pause', 'resume', 'cancel'].includes(action)) {
    if (!item || !['progressing', 'interrupted'].includes(item.getState()))
      throw new Error('This download is no longer active');
    if (action === 'pause') {
      if (item.getState() !== 'progressing' || (savePickers.has(item) && !item.getSavePath()))
        throw new Error('This download cannot be paused.');
      item.pause();
    }
    if (action === 'resume') {
      if (item.getState() === 'interrupted' && !item.canResume())
        throw new Error('This download cannot be resumed');
      item.resume();
    }
    if (action === 'cancel') item.cancel();
    if (items.get(record.id) !== item) return getDownloadHistory(target);
    record.state = item.getState();
    record.paused = item.isPaused();
    watchProgress(item, record, target);
    changed(true, target);
  } else throw new Error('Unknown download action');
  return getDownloadHistory(target);
}
export async function controlTabDownload(
  contents: WebContents,
  id: string,
  action: 'pause' | 'resume' | 'cancel',
) {
  if (!getDownloadsForContents(contents).some((record) => record.id === id))
    throw new Error('Download does not belong to this tab.');
  await performDownloadAction(
    action,
    id,
    isPrivateSession(contents.session) ? contents.session : undefined,
  );
  return getDownloadsForContents(contents);
}

export function registerDownloadLibrary(
  open: () => void,
  isTrusted: (contents: WebContents) => boolean,
  openDocument?: (url: string) => void,
) {
  opener = open;
  trusted = isTrusted;
  const check = (event: IpcMainInvokeEvent) => {
    if (
      event.senderFrame !== event.sender.mainFrame ||
      !isTrusted(event.sender)
    )
      throw new Error('Untrusted download request');
  };
  ipcMain.handle(
    'browser-downloads',
    async (event, action: DownloadAction, id?: string): Promise<DownloadRecord[]> => {
      check(event);
      const target = isPrivateSession(event.sender.session)
        ? event.sender.session
        : undefined;
      if (action === 'prepare-drag' || action === 'drag') {
        if (typeof id !== 'string' || !id || id.length > 128)
          throw new Error('Invalid download request');
        const binding = watchIPCRequest(event, isTrusted);
        try {
          const currentFile = () => {
            binding.assert();
            check(event);
            const record = recordsFor(target).find(entry => entry.id === id);
            if (!record || record.state !== 'completed' || items.has(id) ||
                !path.isAbsolute(record.path) || record.path.includes('\0'))
              throw new Error('Only completed downloads can be dragged.');
            const stat = fs.lstatSync(record.path, {throwIfNoEntry:false});
            if (!stat?.isFile() || stat.isSymbolicLink() || stat.size !== record.receivedBytes)
              throw new Error('The downloaded file was moved, removed or replaced.');
            return {record, stat, file:fs.realpathSync(record.path)};
          };
          const before = currentFile();
          let prepared = fileDrags.get(event.sender);
          if (!prepared || prepared.id !== id || prepared.expires < Date.now()) {
            const icon = await app.getFileIcon(before.file, {size:'normal'});
            const after = currentFile();
            if (after.file !== before.file || after.stat.dev !== before.stat.dev ||
                after.stat.ino !== before.stat.ino || after.stat.size !== before.stat.size ||
                after.stat.mtimeMs !== before.stat.mtimeMs)
              throw new Error('The downloaded file changed. Try dragging it again.');
            prepared = {id, file:after.file, dev:after.stat.dev, ino:after.stat.ino,
              size:after.stat.size, mtimeMs:after.stat.mtimeMs, icon, expires:Date.now()+30000};
            fileDrags.set(event.sender, prepared);
          }
          const after = currentFile();
          if (after.file !== prepared.file || after.stat.dev !== prepared.dev ||
              after.stat.ino !== prepared.ino || after.stat.size !== prepared.size ||
              after.stat.mtimeMs !== prepared.mtimeMs) {
            fileDrags.delete(event.sender);
            throw new Error('The downloaded file changed. Try dragging it again.');
          }
          if (action === 'drag') {
            fileDrags.delete(event.sender);
            event.sender.startDrag({file:prepared.file, icon:prepared.icon});
          }
          return getDownloadHistory(target);
        } finally { binding.dispose(); }
      }
      if (target && action === 'open') {
        BrowserWindow.fromWebContents(event.sender)?.webContents.send(
          'browser-shortcut',
          'downloads',
        );
        return getDownloadHistory(target);
      }
      const result = await performDownloadAction(action, id, target);
      if (Array.isArray(result)) return result;

      check(event);
      if (target) {
        event.sender.send('browser-tab-request', {
          action: 'open-external',
          url: result.url,
        });
      } else if (openDocument) openDocument(result.url);
      else throw new Error('Browser window unavailable.');
      return getDownloadHistory(target);
    },
  );
  ipcMain.handle('browser-download-recovery', (event) => {
    check(event);
    return isPrivateSession(event.sender.session)
      ? { status: 'none', canReveal: false }
      : getDownloadRecovery();
  });
  ipcMain.handle('browser-download-thumbnail', async (event, id: string) => {
    check(event);
    if (typeof id !== 'string' || !id || id.length > 128)
      throw new Error('Invalid download request');
    const target = isPrivateSession(event.sender.session)
      ? event.sender.session
      : undefined;
    const record = recordsFor(target).find((entry) => entry.id === id);
    if (
      !record ||
      record.state !== 'completed' ||
      !path.isAbsolute(record.path) ||
      record.path.includes('\0')
    )
      return null;
    const binding = watchIPCRequest(event, isTrusted);
    const assertCurrent = () => {
      binding.assert();
      if (!recordsFor(target).includes(record))
        throw new Error('Download was removed.');
    };
    try {
      const file = await fs.promises.lstat(record.path).catch(() => null);
      assertCurrent();
      if (!file?.isFile()) return null;
      const data = await thumbnails.get(id, async () => {
        assertCurrent();
        let preview: string | null = null;
        if (downloadKind(record) === 'Images') {
          try {
            preview = await loadDownloadImage(record.path, assertCurrent);
          } catch {
            assertCurrent();
          }
        }
        // Unsupported/oversized previews still display the OS file-type icon.
        if (preview === null) {
          const icon = await app.getFileIcon(record.path, { size: 'small' });
          assertCurrent();
          preview = icon.toDataURL();
        }
        return preview;
      });
      assertCurrent();
      return data;
    } finally {
      binding.dispose();
    }
  });
}
export function downloadMenu(): MenuItemConstructorOptions[] {
  return [
    { label: 'Download history…', click: () => opener?.() },
    ...getDownloadHistory()
      .slice(0, 15)
      .map((record) => ({
        label: `${record.name} · ${record.state}`,
        submenu: [
          {
            label: nativeMenuLabels.showInFolder,
            enabled: record.state === 'completed',
            click: () => {
              performDownloadAction('reveal', record.id).catch(() => {});
            },
          },
          {
            label: record.paused || record.state === 'interrupted' ? 'Resume' : 'Pause',
            enabled: record.state === 'interrupted' ? !!record.resumable :
              !!record.active && !record.awaitingSaveLocation,
            click: () => {
              performDownloadAction(
                record.paused || record.state === 'interrupted' ? 'resume' : 'pause',
                record.id,
              ).catch(() => {});
            },
          },
          {
            label: 'Cancel',
            enabled: items.has(record.id),
            click: () => {
              performDownloadAction('cancel', record.id).catch(() => {});
            },
          },
        ],
      })),
  ];
}

export function clearPrivateDownloads(target: Session) {
  const current = privateRecords.get(target) || [];
  privateRecords.delete(target);
  clearPendingResume(target);
  current.forEach((record) => {
    const item = items.get(record.id);
    if (item) {
      clearTimeout(activityTimers.get(item));
      items.delete(record.id);
      item.cancel();
    }
    recordSessions.delete(record.id);
    if (record.aiManaged) {
      forgetAIDownloadText(record.id);
      try { fs.unlinkSync(record.path); fs.rmdirSync(path.dirname(record.path)); } catch { /* Missing or still closing file. */ }
    }
    interruptedTransfers.delete(record.id);
    pendingResumeIds.delete(record.id);
    sourceContents.delete(record.id);
    thumbnails.delete(record.id);
  });
}

/** Deletion is limited to validated, inactive outputs in the AI workspace. */
export async function deleteManagedDownload(contents: WebContents, id: string, signal: AbortSignal, check: () => void = () => {}) {
  const current = getDownloadsForContents(contents).find(record => record.id === id);
  if (!current) throw new Error('Download does not belong to this tab.');
  await deleteAIDownloadFile(current, isPrivateSession(contents.session), signal, check);
  const target = isPrivateSession(contents.session) ? contents.session : undefined;
  const records = recordsFor(target);
  const index = records.findIndex(record => record.id === id);
  if (index >= 0) records.splice(index, 1);
  sourceContents.delete(id); thumbnails.delete(id); changed(true, target);
  return {deleted:true,id};
}
