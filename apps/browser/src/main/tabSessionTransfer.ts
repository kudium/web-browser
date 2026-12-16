import { ipcMain, session, WebContentsView } from 'electron';
import type { Cookie, CookiesSetDetails, IpcMainInvokeEvent, Session, WebContents } from 'electron';
import type { TabSessionTransferReply } from '../browser/contracts';
import { tabSessionFailureReasons } from '../browser/tabSessionTransfer';

const MAX_BYTES = 8 * 1024 * 1024;
const DEADLINE_MS = 5000;
export type TabSessionTransferResult = 'copied' | 'existing' | 'shared' | 'empty';

/** Native storage errors can contain stored values; only our own messages leave main. */
export function tabSessionTransferError(error: unknown) {
  const message = error instanceof Error ? error.message : '';
  const safe = new Set([
    ...Object.values(tabSessionFailureReasons),
    'This site contains storage that cannot be transferred safely.',
    'This site has too much storage to transfer safely.',
    'Destination site storage changed during the move.',
    'The tab or group changed. Try the move again.',
    'Site session transfer timed out. The tab was not moved.',
  ]);
  return new Error(safe.has(message) ? message : 'The website session could not be copied. The tab was not moved.');
}

// Destination writes run in a blank, sandboxed document with the site's origin.
// Live source reads run in an isolated world, with independent storage APIs.
// No website scripts, requests or workspace preload are invoked by this script.
const storageScript = String.raw`async (action, payload) => {
  const request = r => new Promise((resolve,reject) => { r.onsuccess=()=>resolve(r.result); r.onerror=()=>reject(r.error); });
  const bytes = buffer => { let s=''; for(const b of new Uint8Array(buffer)) s+=String.fromCharCode(b); return btoa(s); };
  const encode = async (value, ancestors = new Set()) => {
    if(value !== null && typeof value === 'object' && ancestors.has(value))
      throw new Error('This site contains storage that cannot be transferred safely.');
    const next = new Set(ancestors);
    if(value !== null && typeof value === 'object') next.add(value);
    const child = value => encode(value,next);
    if(value === undefined) return ['undefined'];
    if(value === null || typeof value === 'string' || typeof value === 'boolean') return ['value',value];
    if(typeof value === 'number') return ['number',Object.is(value,-0)?'-0':String(value)];
    if(typeof value === 'bigint') return ['bigint',String(value)];
    if(value instanceof Date) return ['date',value.toISOString()];
    if(value instanceof ArrayBuffer) return ['buffer',bytes(value)];
    if(ArrayBuffer.isView(value)) return ['view',value.constructor.name,bytes(value.buffer.slice(value.byteOffset,value.byteOffset+value.byteLength))];
    if(value instanceof File) {
      if(value.size>8388608) throw new Error('This site has too much storage to transfer safely.');
      return ['file',value.name,value.type,value.lastModified,bytes(await value.arrayBuffer())];
    }
    if(value instanceof Blob) {
      if(value.size>8388608) throw new Error('This site has too much storage to transfer safely.');
      return ['blob',value.type,bytes(await value.arrayBuffer())];
    }
    if(Array.isArray(value)) return ['array',await Promise.all(value.map(child))];
    if(value instanceof Map) return ['map',await Promise.all([...value].map(async ([k,v])=>[await child(k),await child(v)]))];
    if(value instanceof Set) return ['set',await Promise.all([...value].map(child))];
    if(Object.getPrototypeOf(value)===Object.prototype || Object.getPrototypeOf(value)===null)
      return ['object',await Promise.all(Object.entries(value).map(async ([k,v])=>[k,await child(v)]))];
    throw new Error('This site contains storage that cannot be transferred safely.');
  };
  const decode = node => {
    const buffer=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;
    switch(node[0]) {
      case 'undefined': return undefined;
      case 'value': return node[1];
      case 'number': return Number(node[1]);
      case 'bigint': return BigInt(node[1]);
      case 'date': return new Date(node[1]);
      case 'buffer': return buffer(node[1]);
      case 'view': {
        const constructors={Int8Array,Uint8Array,Uint8ClampedArray,Int16Array,Uint16Array,Int32Array,Uint32Array,Float32Array,Float64Array,BigInt64Array,BigUint64Array,DataView};
        if(!constructors[node[1]]) throw new Error('Unsupported stored value.');
        return new constructors[node[1]](buffer(node[2]));
      }
      case 'blob': return new Blob([buffer(node[2])],{type:node[1]});
      case 'file': return new File([buffer(node[4])],node[1],{type:node[2],lastModified:node[3]});
      case 'array': return node[1].map(decode);
      case 'map': return new Map(node[1].map(([k,v])=>[decode(k),decode(v)]));
      case 'set': return new Set(node[1].map(decode));
      case 'object': return Object.fromEntries(node[1].map(([k,v])=>[k,decode(v)]));
      default: throw new Error('Unsupported stored value.');
    }
  };
  const databases=await indexedDB.databases();
  if(action==='exists') return localStorage.length>0 || databases.length>0;
  if(action==='read') {
    const snapshot={local:Object.entries(localStorage),databases:[]};
    let records=0;
    let estimated=new TextEncoder().encode(JSON.stringify(snapshot.local)).byteLength;
    const measure=(value,seen=new WeakSet())=>{
      if(value===undefined) return 32;
      if(value===null || typeof value==='string' || typeof value==='boolean' || typeof value==='number') return new TextEncoder().encode(JSON.stringify(value)).byteLength+32;
      if(typeof value==='bigint') return String(value).length+32;
      if(seen.has(value)) return 0;
      seen.add(value);
      if(value instanceof Blob) return Math.ceil(value.size/3)*4+64;
      if(value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return Math.ceil(value.byteLength/3)*4+64;
      if(value instanceof Date) return 64;
      if(value instanceof Map) return [...value].reduce((n,[k,v])=>n+measure(k,seen)+measure(v,seen),32);
      if(value instanceof Set || Array.isArray(value)) return [...value].reduce((n,v)=>n+measure(v,seen),32);
      return Object.entries(value).reduce((n,[k,v])=>n+measure(k,seen)+measure(v,seen),32);
    };
    if(estimated>8388608 || databases.length>1000) throw new Error('This site has too much storage to transfer safely.');
    for(const metadata of databases) {
      const db=await request(indexedDB.open(metadata.name,metadata.version));
      try {
        const stores=[];
        for(const name of db.objectStoreNames) {
          const store=db.transaction(name,'readonly').objectStore(name);
          const indexes=[...store.indexNames].map(name=>{const i=store.index(name);return {name,keyPath:i.keyPath,unique:i.unique,multiEntry:i.multiEntry};});
          const [keys,values]=await new Promise((resolve,reject)=>{
            const keys=[],values=[];
            const cursorRequest=store.openCursor();
            cursorRequest.onerror=()=>reject(cursorRequest.error);
            cursorRequest.onsuccess=()=>{
              const cursor=cursorRequest.result;
              if(!cursor) {resolve([keys,values]);return;}
              try {
                const value=cursor.value,key=cursor.key;
                records++;estimated+=measure(key)+measure(value);
                if(records>10000 || estimated>8388608) throw new Error('This site has too much storage to transfer safely.');
                keys.push(key);values.push(value);cursor.continue();
              } catch(error) {reject(error);}
            };
          });
          stores.push({name,keyPath:store.keyPath,autoIncrement:store.autoIncrement,indexes,records:await Promise.all(keys.map(async (key,i)=>[await encode(key),await encode(values[i])]))});
        }
        snapshot.databases.push({name:db.name,version:db.version,stores});
      } finally { db.close(); }
    }
    const result=JSON.stringify(snapshot);
    if(result.length>8388608) throw new Error('This site has too much storage to transfer safely.');
    return result;
  }
  if(action==='write') {
    if(localStorage.length || databases.length) return false;
    const snapshot=JSON.parse(payload);
    const created=[];
    const localWritten=[];
    try {
      for(const metadata of snapshot.databases) {
        const opening=indexedDB.open(metadata.name,metadata.version);
        opening.onupgradeneeded=event=>{
          if(event.oldVersion!==0) { opening.transaction.abort(); return; }
          const db=opening.result;
          created.push(db.name);
          for(const s of metadata.stores) {
            const store=db.createObjectStore(s.name,{keyPath:s.keyPath,autoIncrement:s.autoIncrement});
            for(const i of s.indexes) store.createIndex(i.name,i.keyPath,{unique:i.unique,multiEntry:i.multiEntry});
          }
        };
        const db=await request(opening);
        try {
          if(!created.includes(db.name)) throw new Error('Destination site storage changed during the move.');
          if(metadata.stores.length) await new Promise((resolve,reject)=>{
            const tx=db.transaction(metadata.stores.map(s=>s.name),'readwrite');
            tx.oncomplete=resolve; tx.onabort=()=>reject(tx.error); tx.onerror=()=>{};
            try {
              for(const s of metadata.stores) for(const [key,value] of s.records) {
                const store=tx.objectStore(s.name);
                if(s.keyPath===null) store.put(decode(value),decode(key)); else store.put(decode(value));
              }
            } catch(error) { tx.abort(); reject(error); }
          });
        } finally { db.close(); }
      }
      if(localStorage.length) throw new Error('Destination site storage changed during the move.');
      for(const [key,value] of snapshot.local) { localStorage.setItem(key,value); localWritten.push([key,value]); }
      return true;
    } catch(error) {
      for(const [key,value] of localWritten) if(localStorage.getItem(key)===value) localStorage.removeItem(key);
      for(const name of created) await request(indexedDB.deleteDatabase(name));
      throw error;
    }
  }
  throw new Error('Invalid storage operation.');
}`;

export function cookieBelongsToHost(cookie: Cookie, host: string) {
  const domain = (cookie.domain || '').replace(/^\./, '').toLowerCase();
  return !!domain && (host === domain || (!cookie.hostOnly && host.endsWith(`.${domain}`)));
}

export function transferredCookie(cookie: Cookie): CookiesSetDetails {
  const domain = cookie.domain!.replace(/^\./, '');
  return {
    url: `${cookie.secure ? 'https' : 'http'}://${domain}${cookie.path || '/'}`,
    name: cookie.name, value: cookie.value,
    ...(!cookie.hostOnly && { domain: cookie.domain }),
    path: cookie.path || '/', secure: cookie.secure, httpOnly: cookie.httpOnly,
    sameSite: cookie.sameSite,
    ...(!cookie.session && cookie.expirationDate !== undefined && { expirationDate: cookie.expirationDate }),
  };
}

const queues = new WeakMap<Session, Promise<unknown>>();

/** Copy just the moved site's persistent state, never the whole login partition. */
export async function copyTabSiteSession(source: Session, destination: Session, url: string, current = () => true, sourcePage?: WebContents): Promise<TabSessionTransferResult> {
  if (source === destination) return 'shared';
  const page = new URL(url);
  if (!['http:', 'https:'].includes(page.protocol)) return 'empty';
  const previous = queues.get(destination) || Promise.resolve();
  const probes: WebContentsView[] = [];
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout>;
  const closeProbes = () => probes.forEach(view => { const contents = view.webContents; if (contents && !contents.isDestroyed()) contents.close(); });
  const deadline = new Promise<never>((_, reject) => { timer = setTimeout(() => {
    cancelled = true;
    closeProbes();
    reject(new Error('Site session transfer timed out. The tab was not moved.'));
  }, DEADLINE_MS); });
  const task = previous.catch(() => {}).then(async () => {
    let phase: keyof typeof tabSessionFailureReasons = 'destinationCookies';
    const check = () => { if (cancelled || !current()) throw new Error('The tab or group changed. Try the move again.'); };
    const storage = (contents: WebContents, isolated = false) => async (action: string, payload?: string) => {
      check();
      const code = `(${storageScript})(${JSON.stringify(action)},${JSON.stringify(payload)}).catch(error => ({transferError: String(error.message || error)}))`;
      const result = isolated
        ? await contents.executeJavaScriptInIsolatedWorld(1004, [{code}])
        : await contents.executeJavaScript(code);
      check();
      if (result && typeof result === 'object' && typeof result.transferError === 'string') throw new Error(result.transferError);
      return result;
    };
    const probe = async (target: Session) => {
      check();
      const view = new WebContentsView({ webPreferences: { session: target, sandbox: true, contextIsolation: true, nodeIntegration: false, focusOnNavigation: false } });
      probes.push(view);
      const contents = view.webContents;
      await contents.loadURL('data:text/html,<meta http-equiv="Content-Security-Policy" content="default-src \'none\'">', { baseURLForDataURL: `${page.origin}/` });
      check();
      return storage(contents);
    };
    const transfer = async (): Promise<TabSessionTransferResult> => {
      const cookiesFor = async (target: Session) => (await target.cookies.get({})).filter(c => cookieBelongsToHost(c, page.hostname));
      if ((await cookiesFor(destination)).length) return 'existing';
      phase = 'destinationStorage';
      const destinationStorage = await probe(destination);
      if (await destinationStorage('exists')) return 'existing';
      phase = 'sourceStorage';
      // Only reuse a native-owned source page in this exact session and origin.
      // Website JavaScript cannot replace storage APIs in the isolated world.
      // Deadline cleanup closes auxiliary probes, never the user's live page.
      const liveSource = sourcePage && !sourcePage.isDestroyed() &&
        sourcePage.session === source && sourcePage.getURL() &&
        new URL(sourcePage.getURL()).origin === page.origin;
      const sourceStorage = liveSource ? storage(sourcePage!, true) : await probe(source);
      const snapshot: string = await sourceStorage('read');
      phase = 'sourceCookies';
      const cookies = await cookiesFor(source);
      if (Buffer.byteLength(snapshot) + Buffer.byteLength(JSON.stringify(cookies)) > MAX_BYTES) throw new Error('This site has too much storage to transfer safely.');
      check();
      phase = 'destinationCookies';
      if ((await cookiesFor(destination)).length) return 'existing';
      const written: Cookie[] = [];
      const rollback = async () => {
        const currentCookies = await cookiesFor(destination);
        for (const cookie of written) {
          if (currentCookies.some(c => c.name === cookie.name && c.domain === cookie.domain && c.path === cookie.path && c.value === cookie.value)) {
            const details = transferredCookie(cookie);
            await destination.cookies.remove(details.url, cookie.name);
          }
        }
        await destination.cookies.flushStore();
      };
      try {
        phase = 'writeCookies';
        for (const cookie of cookies) { check(); await destination.cookies.set(transferredCookie(cookie)); written.push(cookie); }
        check();
        phase = 'writeStorage';
        if (!(await destinationStorage('write', snapshot))) { await rollback(); return 'existing'; }
        phase = 'writeCookies';
        await destination.cookies.flushStore();
      } catch (error) { await rollback(); throw error; }
      check();
      const state = JSON.parse(snapshot);
      return cookies.length || state.local.length || state.databases.length ? 'copied' : 'empty';
    };
    try {
      return await transfer();
    } catch (error) {
      // Native storage errors can contain session values. Only a fixed phase
      // label or an already approved safety/deadline reason leaves main.
      const safe = tabSessionTransferError(error);
      if (safe.message !== 'The website session could not be copied. The tab was not moved.') throw safe;
      throw new Error(tabSessionFailureReasons[phase]);
    } finally {
      closeProbes();
    }
  });
  queues.set(destination, task);
  const release = () => { if (queues.get(destination) === task) queues.delete(destination); };
  task.then(release, release);
  try { return await Promise.race([task, deadline]); } finally { clearTimeout(timer!); }
}

const handlers = new Set<(event: IpcMainInvokeEvent, sourceId: string, targetId?: string, copySession?: boolean) => Promise<TabSessionTransferReply> | undefined>();
export function registerTabSessionTransfer(handler: typeof handlers extends Set<infer T> ? T : never) {
  if (!handlers.size) ipcMain.handle('browser-transfer-tab-session', (event, sourceId: unknown, targetId: unknown, copySession: unknown) => {
    if (typeof sourceId !== 'string' || (targetId !== undefined && typeof targetId !== 'string') || (copySession !== undefined && typeof copySession !== 'boolean')) throw new Error('Invalid tab move.');
    for (const candidate of handlers) { const result = candidate(event, sourceId, targetId, copySession); if (result) return result; }
    throw new Error('Untrusted tab move.');
  });
  handlers.add(handler);
  return () => { handlers.delete(handler); if (!handlers.size) ipcMain.removeHandler('browser-transfer-tab-session'); };
}

export const sessionForTabProfile = (partition: string) => session.fromPartition(partition);
