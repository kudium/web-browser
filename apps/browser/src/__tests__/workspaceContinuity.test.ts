/** @jest-environment node */
import { AccountSyncClient } from '../main/sync/accountClient';
import { SyncHTTPError } from '../main/sync/transport';
import { encryptSyncRecord, decryptSyncRecord } from '../main/sync/encryption';
import { defaultPreferences } from '../browser/preferences';
import type { AccountSyncInput } from '../browser/accountSync';
import { mergeWorkspaceEntries, validateWorkspaceDocument, workspaceEntries, workspaceSnapshot } from '../main/sync/workspace';
import { validateIncomingSnapshot } from '../main/sync/snapshot';

function fixture() {
  const key = Buffer.alloc(32, 23);
  const records = new Map<string, { recordId: string; revision: number; envelope: any }>();
  const changes: any[] = [];
  let revision = 0;
  const write = (id: string, value: unknown) => {
    const record = { recordId: id, revision: ++revision, envelope: encryptSyncRecord(value, key, id) };
    records.set(id, record); changes.push(record);
  };
  write('account_key_check_v1', { kind: 'kudium-sync-key', accountId: 'account' });
  const request = jest.fn(async (path: string, _token?: string, body?: unknown, headers: Record<string, string> = {}, method?: string) => {
    if (path.startsWith('/v1/sync/changes')) {
      const after = Number(new URL(`https://fixture${path}`).searchParams.get('cursor') || 0);
      const page = changes.filter((record) => record.revision > after).slice(0, 3);
      return { status: 200, headers: new Headers(), body: { changes: structuredClone(page),
        cursor: String(page.at(-1)?.revision || after), hasMore: changes.some((record) => record.revision > (page.at(-1)?.revision || after)) } };
    }
    const id = path.split('/').at(-1)!;
    if (method === 'PUT') {
      const prior = records.get(id)?.revision || 0;
      const expected = headers['If-Match'] ? Number(headers['If-Match'].replaceAll('"', '')) : 0;
      if (prior !== expected) throw new SyncHTTPError(409, 'revision_conflict', prior);
      const record = { recordId: id, revision: ++revision, envelope: body };
      records.set(id, record); changes.push(record);
      return { status: 200, headers: new Headers(), body: { revision } };
    }
    const record = records.get(id);
    if (!record) throw new SyncHTTPError(404, 'record_not_found');
    return { status: 200, headers: new Headers(), body: structuredClone(record) };
  });
  function device(id: string, input: AccountSyncInput = { apps: [], spaces: [] }) {
    let saved: any = { credential: { token: 'test-only', email: 'fixture@example.com', accountId: 'account',
      deviceId: id, key: key.toString('base64url'), enrolled: true } };
    const preferences = structuredClone(defaultPreferences);
    preferences.cloudSync = { enabled: true, provider: 'kudiumbrowser', categories: { workspace: true, openTabs: true, preferences: false } };
    const notification = jest.fn();
    let client: AccountSyncClient;
    const restart = () => {
      client = new AccountSyncClient({ load: () => structuredClone(saved), save: (value) => { saved = structuredClone(value); },
        preferences: () => preferences, enable: () => {}, open: async () => {}, request, workspaceChanged: notification,
        applyPreferences: (patch) => { Object.assign(preferences, patch); } });
      client.snapshot(input);
    };
    const edit = (value: AccountSyncInput) => { input = structuredClone(value); client.snapshot(input); };
    const apply = () => {
      const result = client.continuedWorkspace();
      if (result) {
        input = { apps: result.apps, spaces: result.spaces, currentUrls: Object.fromEntries(result.apps.map((tab) => [tab.id, tab.url])) };
        client.workspaceApplied(result.syncToken!);
        client.snapshot(input);
      }
      return result;
    };
    const sync = async () => { expect(await client.sync(true)).toBe(true); apply(); };
    restart();
    return { get client() { return client; }, get input() { return input; }, preferences, notification, edit, apply, sync, restart };
  }
  return { key, records, request, write, device };
}
const initial: AccountSyncInput = {
  apps: [{ id: 'one', sessionId: 'group', spaceId: 'work', folderId: 'collection', name: 'Research',
    url: 'https://example.com', icon: '', sessionProfileId: 'LOCAL-SECRET-PROFILE', customName: 'Customer research', tabPinned: true, sessionSlug: 'research' },
  { id: 'two', sessionId: 'group', spaceId: 'work', name: 'Docs', url: 'https://example.org', icon: '' }],
  spaces: [{ id: 'work', name: 'Work', color: 'blue', folders: [{ id: 'collection', name: 'Research' }] }],
};

test('a second device automatically continues the same identities, metadata and URLs with local login profiles', async () => {
  const f = fixture();
  const a = f.device('a', structuredClone(initial));
  await a.sync();
  const b = f.device('b');
  await b.sync();
  expect(b.input.apps?.map((tab) => tab.id)).toEqual(['one', 'two']);
  expect(b.input.spaces?.[0]).toMatchObject({ id: 'work', name: 'Work', folders: [{ id: 'collection', name: 'Research' }] });
  expect(b.input.apps?.[0]).toMatchObject({ sessionId: 'group', customName: 'Customer research', tabPinned: true, sessionSlug: 'research' });
  expect(b.input.apps?.[0].sessionProfileId).not.toBe('LOCAL-SECRET-PROFILE');
  expect(b.input.apps?.[0].sessionProfileId).toBe(b.input.apps?.[1].sessionProfileId);
  expect(b.notification).toHaveBeenCalled();
  const doc = decryptSyncRecord(f.records.get('workspace_a')!.envelope, f.key);
  expect(JSON.stringify(doc)).not.toContain('LOCAL-SECRET-PROFILE');
  await b.sync(); await a.sync();
  expect(a.input.apps).toHaveLength(2); expect(b.input.apps).toHaveLength(2);
  const uploads = f.request.mock.calls.filter((call) => call[4] === 'PUT').length;
  await a.sync(); await b.sync();
  expect(f.request.mock.calls.filter((call) => call[4] === 'PUT')).toHaveLength(uploads);
});

test('nested tabs, detached tabs and collapsed containers survive sync and a device restart', async () => {
  const f = fixture();
  const input = structuredClone(initial);
  input.apps![0].tabLinksCollapsed = true;
  input.apps![1].parentTabId = 'one';
  input.apps![1].openerTabId = 'one';
  const a = f.device('a', input);
  await a.sync();
  const b = f.device('b');
  await b.sync();
  expect(b.input.apps![0].tabLinksCollapsed).toBe(true);
  expect(b.input.apps![1].parentTabId).toBe('one');
  expect(b.input.apps![1].openerTabId).toBeUndefined();
  b.restart();
  await b.sync();
  expect(b.input.apps![1].parentTabId).toBe('one');
  b.edit({ ...b.input, apps: b.input.apps!.map(tab => tab.id === 'two' ? { ...tab, parentTabId: null } : tab) });
  await b.sync();
  await a.sync();
  expect(a.input.apps![1].parentTabId).toBeNull();
  // Detachment is visual; the original device's native opener is untouched.
  expect(a.input.apps![1].openerTabId).toBe('one');
});

test('independent offline edits and deletions converge and deleted tabs do not return after restart', async () => {
  const f = fixture(); const a = f.device('a', structuredClone(initial)); await a.sync();
  const b = f.device('b'); await b.sync();
  a.edit({ ...a.input, apps: a.input.apps!.map((tab) => tab.id === 'two' ? { ...tab, customName: 'Edited offline' } : tab) });
  b.edit({ ...b.input, apps: b.input.apps!.filter((tab) => tab.id !== 'one') });
  await b.sync(); await a.sync(); await b.sync();
  expect(a.input.apps?.map((tab) => tab.id)).toEqual(['two']);
  expect(b.input.apps?.[0].customName).toBe('Edited offline');
  a.restart(); await a.sync();
  expect(a.input.apps?.map((tab) => tab.id)).toEqual(['two']);
  // A stale legacy backup from an already-migrated device cannot resurrect a deletion.
  f.write('device_b', { version: 1, deviceId: 'b', createdAt: Date.now() + 100000,
    workspace: { spaces: [], apps: [{ id: 'one', sessionId: 'group', spaceId: 'work', name: 'Stale',
      homeUrl: 'https://example.com', favorite: false, pinned: true, archived: false }] } });
  await a.sync(); expect(a.input.apps?.map((tab) => tab.id)).toEqual(['two']);
});

test('offline changes persist before upload and a fresh device imports old encrypted backups without copies', async () => {
  const f = fixture();
  f.write('device_legacy', { version: 1, deviceId: 'legacy', createdAt: 10,
    workspace: { spaces: [{ id: 'old', name: 'Old workspace', color: 'iris', folders: [] }],
      apps: [{ id: 'old-tab', sessionId: 'old-group', spaceId: 'old', name: 'Legacy', homeUrl: 'https://example.com',
        favorite: false, pinned: true, archived: false }] } });
  const a = f.device('a'); await a.sync();
  expect(a.input.apps?.[0]).toMatchObject({ id: 'old-tab', sessionId: 'old-group' });
  a.edit({ ...a.input, apps: a.input.apps!.map((tab) => ({ ...tab, customName: 'Survives restart' })) });
  a.restart(); await a.sync();
  const b = f.device('b'); await b.sync();
  expect(b.input.apps?.[0].customName).toBe('Survives restart');
  expect(b.input.spaces?.[0].name).toBe('Old workspace');
});

test('concurrent same-item edits resolve deterministically, including a delete versus an edit', () => {
  const one = workspaceEntries(validateIncomingSnapshot({ version: 1, deviceId: 'a', createdAt: 1,
    workspace: { spaces: [{ id: 'space', name: 'First', color: 'iris', folders: [] }], apps: [] } }))[0];
  const a = { ...one, clock: 2, actor: 'a', value: { ...one.value, name: 'A' } };
  const b = { ...one, clock: 2, actor: 'b', value: undefined };
  expect(mergeWorkspaceEntries([a], [b])).toEqual(mergeWorkspaceEntries([b], [a]));
  expect(mergeWorkspaceEntries([a], [b])[0].value).toBeUndefined();
});

test('an automatic title update and a user alias edit on different devices both survive', async () => {
  const f = fixture(); const a = f.device('a', structuredClone(initial)); await a.sync();
  const b = f.device('b'); await b.sync();
  a.edit({ ...a.input, apps: a.input.apps!.map((tab) => tab.id === 'one' ? { ...tab, sessionSlug: 'new-ai-alias' } : tab) });
  b.edit({ ...b.input, apps: b.input.apps!.map((tab) => tab.id === 'one' ? { ...tab, name: 'Automatic website title' } : tab) });
  await b.sync(); await a.sync(); await b.sync();
  expect(a.input.apps?.[0]).toMatchObject({ name: 'Automatic website title', sessionSlug: 'new-ai-alias' });
  expect(b.input.apps?.[0]).toMatchObject({ name: 'Automatic website title', sessionSlug: 'new-ai-alias' });
});

test('selected portable preferences continue automatically and fresh defaults do not replace synced choices', async () => {
  const f = fixture(); const a = f.device('a', structuredClone(initial));
  a.preferences.cloudSync.categories.preferences = true;
  a.preferences.defaultFontSize = 20;
  a.preferences.searchEngine = 'google';
  await a.sync();
  const b = f.device('b'); b.preferences.cloudSync.categories.preferences = true;
  await b.sync();
  expect(b.preferences.defaultFontSize).toBe(20);
  expect(b.preferences.searchEngine).toBe('google');
  b.preferences.zoom = 1.25; b.edit(b.input); await b.sync(); await a.sync();
  expect(a.preferences.zoom).toBe(1.25);
  expect(a.preferences.defaultFontSize).toBe(20);
  expect(b.preferences.cloudSync).toMatchObject({ enabled: true, provider: 'kudiumbrowser' });
});

test('workspace records reject secrets, unsafe URLs, mismatched identities and duplicate registers', () => {
  const entries = workspaceEntries(validateIncomingSnapshot({ version: 1, deviceId: 'a', createdAt: 1,
    openTabs: [{ id: 'one', sessionId: 'group', spaceId: 'work', title: 'Safe', url: 'https://example.com' }] }));
  const document = { kind: 'kudium-workspace', version: 1, deviceId: 'a', entries };
  expect(validateWorkspaceDocument(document)).toEqual(document);
  expect(() => validateWorkspaceDocument({ ...document, entries: [...entries, ...entries] })).toThrow();
  expect(() => validateWorkspaceDocument({ ...document, entries: [{ ...entries[0], value: { ...entries[0].value, url: 'javascript:alert(1)' } }] })).toThrow();
  expect(() => validateWorkspaceDocument({ ...document, entries: [{ ...entries[0], value: { ...entries[0].value, cookies: 'SECRET' } }] })).toThrow();
  expect(() => validateWorkspaceDocument({ ...document, entries: [{ ...entries[0], id: 'different' }] })).toThrow();
  expect(() => validateWorkspaceDocument({ ...document, entries: [{ ...entries[0], value: null }] })).toThrow();
  expect(workspaceSnapshot(entries, 'a', { workspace: false, openTabs: false, preferences: false }).openTabs).toBeUndefined();
});

test('disabling a category never uploads its contents or treats opt-out as deletion', async () => {
  const f = fixture(); const a = f.device('a', structuredClone(initial)); await a.sync();
  a.preferences.cloudSync.categories.workspace = false; a.client.pause();
  a.edit({ apps: [], spaces: [] }); await a.sync();
  const doc = decryptSyncRecord(f.records.get('workspace_a')!.envelope, f.key) as any;
  expect(doc.entries.every((entry: any) => entry.kind === 'open')).toBe(true);
  const b = f.device('b'); await b.sync();
  expect(b.input.apps?.map((tab) => tab.id)).toEqual(['one', 'two']);
});
