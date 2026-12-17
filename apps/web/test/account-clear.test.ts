import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { connect } from '../src/db';
import { createApp } from '../src/app';
import { createAuth, syncAccountId } from '../src/auth';
import { managedSync, type ClearCategory } from '../src/managed-sync';
import { accountKeyRecords, syncStore } from '../src/sync';
import { accounts, authUser, changes, records } from '../src/schema';
import { decryptSyncRecord, encryptSyncRecord } from '../src/sync-protocol/encryption';

const { AccountSyncClient, SyncHTTPError, SYNC_ORIGIN } = await import('../../browser/src/main/sync/accountClient' as string);
const { defaultPreferences } = await import('../../browser/src/browser/preferences' as string);
const url = process.env.TEST_DATABASE_URL;
const testIP = `2001:db8:${randomUUID().slice(0, 4)}::2`;

describe.skipIf(!url)('clearing cloud data', () => {
  const { db, client } = connect(url!);
  const masterKey = randomBytes(32);
  const auth = createAuth(db, { baseURL: SYNC_ORIGIN, secret: 'account-clear-test-secret-32-characters' });
  const app = createApp({ db, auth, assetOrigins: [], syncMasterKey: masterKey });
  const store = syncStore(db), managed = managedSync(store, masterKey);
  const users: { id: string; cookie: string; account: string }[] = [];
  const vaultItem = (id: string, extra: object) => ({ id, title: id, kind: 'profile', origin: '', username: '', password: '', fields: [], ...extra });
  const vault = [
    vaultItem('login', { kind: 'login', origin: 'https://example.com', username: 'alex', password: 'private' }),
    vaultItem('form', { origin: 'https://example.com', fields: [{ name: 'City', value: 'Leeds', secret: false }] }),
    vaultItem('document', { kind: 'knowledge', document: { name: 'a.txt', mime: 'text/plain', content: Buffer.alloc(5 * 1024 * 1024, 65).toString('base64'), text: 'A' } }),
    vaultItem('profile', { fields: [{ name: 'Name', value: 'Alex', secret: false }] }),
  ];
  async function signUp() {
    const response = await app.request(`${SYNC_ORIGIN}/api/auth/sign-up/email`, { method: 'POST', headers: { 'x-forwarded-for': testIP, Origin: SYNC_ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Clear test', email: `clear-${randomUUID()}@example.com`, password: 'clear test account password 123' }) });
    const { id } = (await response.json()).user;
    const user = { id, cookie: response.headers.get('set-cookie')!.split(';')[0], account: syncAccountId(id) };
    users.push(user);
    return user;
  }
  const clear = (user: { cookie: string }, category: string, headers: Record<string, string> = { Origin: SYNC_ORIGIN }) =>
    app.request(`${SYNC_ORIGIN}/api/account-data/clear`, { method: 'POST', headers: { 'x-forwarded-for': testIP, Cookie: user.cookie, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ category }) });
  async function seed(account: string) {
    const key = await managed.key(account);
    const put = async (id: string, value: unknown) => store.write(account, id, await store.get(account, id).then(row => row.revision, () => 0), encryptSyncRecord(value, key, id));
    const deviceId = 'desktop', register = { clock: 1, actor: deviceId, order: 0 };
    await put('notes_desktop', { version: 1, deviceId, items: [{ id: 'one', title: 'First version', notes: '' }] });
    await put('notes_desktop', { version: 1, deviceId, items: [{ id: 'one', title: 'Note', notes: '' }] });
    const tab = { id: 'tab', sessionId: 'group', spaceId: 'space' };
    await put('device_desktop', { version: 1, deviceId, createdAt: 1, workspace: { spaces: [{ id: 'space', name: 'Work', color: 'red', folders: [] }], apps: [{ ...tab, name: 'Example', homeUrl: 'https://example.com', favorite: false, pinned: true, archived: false }], developer: [{ spaceId: 'space', sessionId: 'group', origin: 'https://example.com', config: { enabled: false, before: '', after: '', css: 'a{}' } }] }, openTabs: [{ ...tab, title: 'Example', url: 'https://example.com' }], preferences: { zoom: 1 } });
    await put('workspace_desktop', { kind: 'kudium-workspace', version: 1, deviceId, entries: [{ kind: 'space', id: 'space', ...register, value: { id: 'space', name: 'Work', color: 'red', folders: [] } }, { kind: 'preference', id: 'zoom', ...register, value: { id: 'zoom', setting: 1 } }] });
    await put('passwords_desktop', { version: 1, deviceId, items: [{ title: 'Example', origin: 'https://example.com', username: 'alex', password: 'private' }] });
    const bytes = Buffer.from(JSON.stringify(vault)), chunks: string[] = [];
    const prefix = `personalblob_${createHash('sha256').update(deviceId).digest('hex').slice(0, 16)}_`;
    for (let at = 0; at < bytes.length; at += 4 * 1024 * 1024) {
      const data = bytes.subarray(at, at + 4 * 1024 * 1024).toString('base64'), id = prefix + createHash('sha256').update(data).digest('hex');
      chunks.push(id); await put(id, { data });
    }
    await put('personal_desktop', { version: 1, deviceId, chunks });
    const read = async (id: string) => { const row = await store.get(account, id); return row.envelope && decryptSyncRecord(row.envelope, key) as any; };
    return { key, read, put };
  }
  /** Totals must match what is stored, and cleared versions must not survive in history. */
  async function verifyStorage(account: string) {
    const rows = await db.select().from(records).where(eq(records.accountId, account));
    const events = await db.select().from(changes).where(eq(changes.accountId, account));
    const status = await store.status(account);
    expect(status.usedBytes).toBe(rows.reduce((total, row) => total + row.bytes, 0));
    expect(status.recordCount).toBe(rows.length);
    expect(status.changeCount).toBe(events.length);
    for (const row of rows) expect(events.filter(event => event.recordId === row.id).at(-1)).toMatchObject({ revision: row.revision, envelope: row.envelope });
    return { rows, events };
  }
  beforeAll(async () => { await migrate(db, { migrationsFolder: new URL('../drizzle', import.meta.url).pathname }); });
  afterAll(async () => {
    for (const user of users) { await db.delete(accounts).where(eq(accounts.id, user.account)); await db.delete(authUser).where(eq(authUser.id, user.id)); }
    await client.end();
  });

  test('each page clears only its own data, from current backups and their history', async () => {
    const user = await signUp(), other = await signUp();
    await seed(other.account);
    const { read } = await seed(user.account);
    const items = async () => (await managed.list(user.account)).records.find(record => record.category === 'personal')?.value.items.map((item: any) => item.id);
    const run = async (category: ClearCategory) => { const response = await clear(user, category); expect(response.status).toBe(200); expect(await response.json()).toEqual({ skipped: 0 }); return verifyStorage(user.account); };

    const notes = await run('notes');
    expect(await read('notes_desktop')).toBeNull();
    expect(notes.events.filter(event => event.recordId === 'notes_desktop').map(event => event.envelope)).toEqual([null]);
    expect((await read('device_desktop')).workspace.apps).toHaveLength(1);

    await run('workspace');
    const device = await read('device_desktop');
    expect(device.openTabs).toBeUndefined();
    expect(device.workspace).toMatchObject({ spaces: [], apps: [], developer: [{ origin: 'https://example.com' }] });
    expect(device.preferences).toEqual({ zoom: 1 });
    expect((await read('workspace_desktop')).entries.map((entry: any) => entry.kind)).toEqual(['preference']);
    await run('hooks');
    expect((await read('device_desktop')).workspace.developer).toBeUndefined();

    expect(await items()).toEqual(['login', 'form', 'document', 'profile']);
    await run('forms'); expect(await items()).toEqual(['login', 'document', 'profile']);
    await run('documents'); expect(await items()).toEqual(['login', 'profile']);
    expect(await read('passwords_desktop')).not.toBeNull();
    await run('passwords'); expect(await items()).toEqual(['profile']);
    expect(await read('passwords_desktop')).toBeNull();
    const last = await run('personal'); expect(await items()).toBeUndefined();
    expect(last.rows.filter(row => row.id.startsWith('personal') && row.envelope)).toEqual([]);
    expect(last.events.filter(event => event.recordId.startsWith('personal') && event.envelope)).toEqual([]);
    // Nothing above touched another account.
    expect((await managed.list(other.account)).records).toHaveLength(4);
  }, 30000);

  test('clear all keeps only the account key and works when a backup cannot be read', async () => {
    const user = await signUp();
    const { key } = await seed(user.account);
    await store.write(user.account, 'notes_damaged', 0, encryptSyncRecord({ items: 'damaged' }, randomBytes(32), 'notes_damaged'));
    await store.write(user.account, 'device_damaged', 0, encryptSyncRecord({ version: 1 }, randomBytes(32), 'device_damaged'));
    const listed = await managed.list(user.account);
    expect(listed.unreadable).toBe(2); expect(listed.records).toHaveLength(4);
    expect(await (await clear(user, 'workspace')).json()).toEqual({ skipped: 1 });
    expect((await clear(user, 'all')).status).toBe(200);
    const { rows, events } = await verifyStorage(user.account);
    expect(rows.filter(row => row.envelope).map(row => row.id).sort()).toEqual([...accountKeyRecords].sort());
    expect(events.filter(event => event.envelope && !accountKeyRecords.includes(event.recordId))).toEqual([]);
    expect((await managed.key(user.account)).equals(key)).toBe(true);
    const usage = await app.request(`${SYNC_ORIGIN}/api/account-data/usage`, { headers: { Cookie: user.cookie, 'x-forwarded-for': testIP } });
    expect(await usage.json()).toMatchObject({ used: '0 MB', percent: 0, records: '0 stored records' });
  }, 30000);

  test('clearing needs a signed-in request from the website and a known category', async () => {
    const user = await signUp();
    expect((await clear(user, 'all', { Origin: 'https://attacker.example' })).status).toBe(403);
    expect((await clear(user, 'all', {})).status).toBe(403);
    expect((await clear({ cookie: '' }, 'all')).status).toBe(401);
    expect((await clear(user, 'account_managed_key_v1')).status).toBe(400);
  });

  test('a connected browser keeps its data after a clear and can sync again without reconnecting', async () => {
    const user = await signUp();
    const device = () => {
      let saved: any = {};
      const preferences = structuredClone(defaultPreferences);
      preferences.cloudSync = { enabled: false, provider: 'kudiumbrowser', categories: { workspace: true, openTabs: true, preferences: true, notes: true } };
      const proposals: any[] = [];
      const request = async (path: string, token?: string, body?: unknown, headers: Record<string, string> = {}, method = body ? 'POST' : 'GET') => {
        const response = await app.request(SYNC_ORIGIN + path, { method, headers: { 'x-forwarded-for': testIP, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, ...(body ? { body: JSON.stringify(body) } : {}) });
        const result = await response.json();
        if (!response.ok) throw new SyncHTTPError(response.status, result.error, result.revision);
        return { body: result, headers: response.headers, status: response.status };
      };
      const instance = new AccountSyncClient({ load: () => saved, save: (value: any) => { saved = structuredClone(value); }, preferences: () => preferences, enable: () => { preferences.cloudSync.enabled = true; }, request,
        open: async (target: string) => {
          const code = new URL(target).searchParams.get('user_code');
          const call = (path: string, body?: unknown) => app.request(SYNC_ORIGIN + path, { method: body ? 'POST' : 'GET', headers: { 'x-forwarded-for': testIP, Cookie: user.cookie, Origin: SYNC_ORIGIN, ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
          await call(`/api/auth/device?user_code=${code}`);
          expect((await call('/api/auth/device/approve', { userCode: code })).status).toBe(200);
        } });
      return { instance, preferences, proposals };
    };
    const local = (name: string) => ({ apps: [{ id: 'tab-a', sessionId: 'group-a', spaceId: 'space-a', name, url: 'https://example.com', icon: '' }], spaces: [{ id: 'space-a', name: 'Work', color: 'red', folders: [] }] });
    const laptop = device();
    await laptop.instance.connect(); await laptop.instance.poll();
    if (!laptop.preferences.cloudSync.enabled) await laptop.instance.enable({});
    laptop.instance.snapshot(local('Example')); expect(await laptop.instance.sync(true)).toBe(true);
    await laptop.instance.syncNotes([{ id: 'one', title: 'Note', notes: 'Kept', scope: 'group' }], () => true);
    expect((await managed.list(user.account)).records.map(record => record.category).sort()).toEqual(['notes', 'workspace']);

    expect((await clear(user, 'all')).status).toBe(200);
    expect(await laptop.instance.sync(true)).toBe(true);
    // Nothing to apply locally: the browser was not asked to remove the tab or space.
    const pending = laptop.instance.snapshot(local('Example'));
    if (pending) expect(pending.apps.map((tab: any) => tab.id)).toEqual(['tab-a']);
    expect(laptop.instance.status().phase).toBe('ready');

    // With sync on, the next change uploads everything again, which is what the dialog warns about.
    laptop.instance.snapshot(local('Renamed')); expect(await laptop.instance.sync(true)).toBe(true);
    await laptop.instance.syncNotes([{ id: 'one', title: 'Note', notes: 'Kept', scope: 'group' }], () => true);
    const again = (await managed.list(user.account)).records;
    expect(again.find(record => record.category === 'workspace')!.value.workspace.apps[0].name).toBe('Renamed');
    expect(again.find(record => record.category === 'notes')!.value.items).toHaveLength(1);

    for (const category of ['workspace', 'notes'] as const) expect((await clear(user, category)).status).toBe(200);
    expect(await laptop.instance.sync(true)).toBe(true);
    const fresh = device();
    await fresh.instance.connect(); await fresh.instance.poll();
    if (!fresh.preferences.cloudSync.enabled) await fresh.instance.enable({});
    fresh.instance.snapshot({ apps: [], spaces: [] }); expect(await fresh.instance.sync(true)).toBe(true);
    expect(fresh.instance.status().phase).toBe('ready');
  }, 30000);
});
