import fs from 'fs';
import {createHash} from 'crypto';
import {isPrivateSession} from './privateSessions';
import { app, shell, type Session } from 'electron';
import type { ElectronChromeExtensions } from 'electron-chrome-extensions';
import { getExtensionDownloads, onDownloadsChanged, performDownloadAction, registerExtensionDownloadProfile, startExtensionDownload } from './downloads';
import type { DownloadRecord } from '../browser/downloads';

interface Context {
  session: Session;
  router: {
    apiHandler(): (name: string, handler: (...args: any[]) => unknown, options: {permission: string}) => void;
    sendEvent(extension: string | undefined, name: string, ...args: unknown[]): void;
  };
}
// Derive the id from the saved record so it survives a browser restart.
function chromeId(id: string) { return Number.parseInt(createHash('sha256').update(id).digest('hex').slice(0,12),16); }
export function chromeDownload(record: DownloadRecord & {url: string}) {
  let exists = false;
  try { exists = fs.lstatSync(record.path).isFile(); } catch {}
  return {
    id: chromeId(record.id), url: record.url, finalUrl: record.url, filename: record.path,
    mime: record.mime, startTime: new Date(record.startedAt).toISOString(),
    ...(record.endedAt && {endTime: new Date(record.endedAt).toISOString()}),
    bytesReceived: record.receivedBytes, totalBytes: record.totalBytes, fileSize: record.totalBytes,
    state: record.state === 'completed' ? 'complete' : record.state === 'progressing' ? 'in_progress' : 'interrupted',
    paused: record.paused, canResume: !!record.resumable, exists,
    danger: 'safe', incognito: false,
    ...(record.state === 'cancelled' && {error: 'USER_CANCELED'}),
    ...(record.state === 'interrupted' && {error: 'NETWORK_FAILED'}),
  };
}
export function filterDownloads(records: ReturnType<typeof chromeDownload>[], query: any = {}) {
  if (!query || typeof query !== 'object' || Array.isArray(query)) throw new Error('Invalid download query.');
  if (query.limit !== undefined && (!Number.isInteger(query.limit) || query.limit < 0 || query.limit > 10000)) throw new Error('Invalid download limit.');
  const allowed = new Set(['id','url','finalUrl','filename','mime','state','paused','exists','danger','incognito','query','limit','orderBy','startedBefore','startedAfter','endedBefore','endedAfter','totalBytesGreater','totalBytesLess','filenameRegex','urlRegex']);
  if (Object.keys(query).some(key => !allowed.has(key))) throw new Error('Unsupported download query.');
  if (query.query !== undefined && (!Array.isArray(query.query) || query.query.some((value: unknown) => typeof value !== 'string'))) throw new Error('Invalid download search.');
  const patterns: [string, RegExp][] = [];
  // Bound patterns and input. Chromium regex syntax is not exactly JavaScript's.
  for (const [key, field] of [['filenameRegex','filename'], ['urlRegex','url']]) {
    if (query[key] !== undefined) {
      if (typeof query[key] !== 'string' || query[key].length > 128 || /[()*+{}\\]/.test(query[key])) throw new Error('Unsupported download regular expression.');
      patterns.push([field, new RegExp(query[key])]);
    }
  }
  const result = records.filter(record => {
    for (const key of ['id','url','finalUrl','filename','mime','state','paused','exists','danger','incognito']) if (query[key] !== undefined && (record as any)[key] !== query[key]) return false;
    if (query.query?.some((term: string) => { const negative = term.startsWith('-'); const found = `${record.filename} ${record.url}`.toLowerCase().includes((negative ? term.slice(1) : term).toLowerCase()); return negative ? found : !found; })) return false;
    if (patterns.some(([field, pattern]) => !pattern.test((record as any)[field]))) return false;
    for (const [key, field, before] of [['startedBefore','startTime',true],['startedAfter','startTime',false],['endedBefore','endTime',true],['endedAfter','endTime',false]] as const) {
      if (query[key] !== undefined) { const time = Date.parse(query[key]); if (!Number.isFinite(time)) throw new Error('Invalid download date.'); const actual = Date.parse((record as any)[field]); if (!Number.isFinite(actual) || (before ? actual >= time : actual <= time)) return false; }
    }
    return !(query.totalBytesGreater !== undefined && record.totalBytes <= query.totalBytesGreater || query.totalBytesLess !== undefined && record.totalBytes >= query.totalBytesLess);
  });
  const order = query.orderBy || ['-startTime'];
  if (!Array.isArray(order) || order.some(key => typeof key !== 'string' || !['id','startTime','endTime','filename','totalBytes','bytesReceived','state'].includes(key.replace(/^-/,'')))) throw new Error('Invalid download ordering.');
  result.sort((a,b) => { for (const raw of order) { const key = raw.replace(/^-/,''); const av = (a as any)[key], bv = (b as any)[key]; const delta = typeof av === 'number' ? av-bv : String(av || '').localeCompare(String(bv || '')); if (delta) return raw.startsWith('-') ? -delta : delta; } return 0; });
  return query.limit ? result.slice(0,query.limit) : result;
}
export function attachExtensionDownloads(api: ElectronChromeExtensions, profile: string) {
  const ctx = (api as unknown as {ctx: Context}).ctx;
  registerExtensionDownloadProfile(ctx.session, profile);
  const handle = ctx.router.apiHandler();
  const register = (name: string, callback: (...args: any[]) => unknown, permission = 'downloads') => handle(`downloads.${name}`, callback, {permission});
  const records = () => getExtensionDownloads(ctx.session);
  const find = (id: number) => { if (!Number.isInteger(id)) throw new Error('Invalid download id.'); const record = records().find(record => chromeId(record.id) === id); if (!record) throw new Error('Download is unavailable in this profile.'); return record; };
  const list = () => records().map(record => ({...chromeDownload(record), incognito: isPrivateSession(ctx.session)}));
  register('search', (_event, query) => filterDownloads(list(), query));
  register('download', async (_event, options) => {
    if (!options || typeof options !== 'object' || Array.isArray(options) || Object.keys(options).some(key => !['url','filename','saveAs','headers','conflictAction'].includes(key))) throw new Error('Unsupported download options.');
    if (options.conflictAction !== undefined && options.conflictAction !== 'uniquify' && options.conflictAction !== 'prompt') throw new Error('Overwriting files is not supported.');
    const id = await startExtensionDownload(ctx.session, {...options, ...(options.conflictAction === 'prompt' && {saveAs: true})});
    return chromeId(id);
  });
  for (const [name, action] of [['pause','pause'],['resume','resume'],['cancel','cancel'],['open','open-file'],['show','reveal']] as const) register(name, async (_event, id) => { await performDownloadAction(action, find(id).id, ctx.session); }, name === 'open' ? 'downloads.open' : 'downloads');
  register('erase', async (_event, query) => {
    const selected = filterDownloads(list(),query); const erased: number[] = [];
    for (const item of selected) { await performDownloadAction('remove', find(item.id).id, ctx.session); erased.push(item.id); }
    return erased;
  });
  register('removeFile', async (_event, id) => {
    const record = find(id);
    if (record.state !== 'completed') throw new Error('Download has not completed.');
    const stat = await fs.promises.lstat(record.path);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Downloaded file is unavailable.');
    await fs.promises.unlink(record.path);
    notify();
  });
  register('getFileIcon', async (_event,id,options = {}) => {
    const record = find(id);
    if (![16,32].includes(options.size || 32)) throw new Error('Invalid icon size.');
    return (await app.getFileIcon(record.path,{size: options.size === 16 ? 'small' : 'normal'})).toDataURL();
  });
  register('showDefaultFolder', () => shell.openPath(app.getPath('downloads')));
  register('acceptDanger', () => { throw new Error('Dangerous download approval is unavailable.'); });
  register('setUiOptions', () => { throw new Error('Kudium uses its download library instead of the Chrome download shelf.'); });
  let previous = new Map(list().map(item => [item.id,item]));
  function notify() {
    const next = new Map(list().map(item => [item.id,item]));
    for (const [id,item] of next) {
      const old = previous.get(id);
      if (!old) ctx.router.sendEvent(undefined,'downloads.onCreated',item);
      else {
        const delta: Record<string,unknown> = {id};
        for (const key of Object.keys(item)) if ((item as any)[key] !== (old as any)[key]) delta[key] = {previous:(old as any)[key],current:(item as any)[key]};
        if (Object.keys(delta).length > 1) ctx.router.sendEvent(undefined,'downloads.onChanged',delta);
      }
    }
    for (const id of previous.keys()) if (!next.has(id)) ctx.router.sendEvent(undefined,'downloads.onErased',id);
    previous = next;
  }
  onDownloadsChanged(target => { if (!target || target === ctx.session) notify(); });
}
