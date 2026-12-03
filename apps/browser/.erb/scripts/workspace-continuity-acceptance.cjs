// Two encrypted desktop clients and the real renderer/preload, all disposable.
module.exports = async ({ main, evaluate, runtimeDir, out, url }) => {
  const fs = require('fs'), path = require('path'), assert = require('assert');
  const { ipcMain } = require('electron');
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async expression => {
    for (let i = 0; i < 100; i++) { if (await evaluate(main, expression)) return; await wait(50); }
    throw new Error('Workspace continuity did not reach: ' + expression);
  };
  require('esbuild').buildSync({ entryPoints: { accountClient: 'src/main/sync/accountClient.ts', encryption: 'src/main/sync/encryption.ts', preferences: 'src/browser/preferences.ts' },
    bundle: true, platform: 'node', outdir: path.join(runtimeDir, 'continuity') });
  const { AccountSyncClient } = require(path.join(runtimeDir, 'continuity/accountClient.js'));
  const { encryptSyncRecord, decryptSyncRecord } = require(path.join(runtimeDir, 'continuity/encryption.js'));
  const { defaultPreferences } = require(path.join(runtimeDir, 'continuity/preferences.js'));
  const key = Buffer.alloc(32, 29), records = new Map(), changes = [];
  let revision = 0;
  const root = { recordId: 'account_key_check_v1', revision: ++revision,
    envelope: encryptSyncRecord({ kind: 'kudium-sync-key', accountId: 'fixture' }, key, 'account_key_check_v1') };
  records.set(root.recordId, root); changes.push(root);
  const request = async (route, _token, body, headers = {}, method) => {
    if (route.startsWith('/v1/sync/changes')) {
      const cursor = Number(new URL('https://fixture' + route).searchParams.get('cursor') || 0);
      const page = changes.filter(record => record.revision > cursor);
      return { body: { changes: structuredClone(page), cursor: String(revision), hasMore: false } };
    }
    const id = route.split('/').at(-1);
    if (method === 'PUT') {
      assert.equal(records.get(id)?.revision || 0, headers['If-Match'] ? Number(headers['If-Match'].replaceAll('"', '')) : 0);
      const record = { recordId: id, revision: ++revision, envelope: body };
      records.set(id, record); changes.push(record); return { body: { revision } };
    }
    assert(records.has(id), 'Encrypted record exists'); return { body: structuredClone(records.get(id)) };
  };
  const device = (id, changed = () => {}) => {
    const preferences = structuredClone(defaultPreferences);
    preferences.cloudSync = { enabled: true, provider: 'kudiumbrowser', categories: { workspace: true, openTabs: true, preferences: false } };
    let saved = { credential: { token: 'test-only', email: 'fixture@example.com', accountId: 'fixture', deviceId: id,
      key: key.toString('base64url'), enrolled: true } };
    const client = new AccountSyncClient({ load: () => saved, save: next => { saved = structuredClone(next); },
      preferences: () => preferences, enable: () => {}, open: async () => {}, request, workspaceChanged: changed });
    return client;
  };
  const a = device('source');
  const workspace = { apps: [{ id: 'shared-one', sessionId: 'shared-group', spaceId: 'sync-work', name: 'Shared research',
    customName: 'Customer research', sessionSlug: 'research-customer', url: url + '/forms', icon: '', sessionProfileId: 'SOURCE-LOCAL-PROFILE' }],
    spaces: [{ id: 'sync-work', name: 'Synced work', color: 'blue', folders: [] }] };
  a.snapshot(workspace); assert(await a.sync(true));
  let snapshots = 0, applied = 0;
  const b = device('target', () => main.webContents.send('account-sync-workspace-changed'));
  ipcMain.removeHandler('account-sync');
  ipcMain.handle('account-sync', (_event, action, input) => {
    if (action === 'snapshot') { snapshots++; b.snapshot(input); return b.continuedWorkspace() || b.status(); }
    if (action === 'workspace-applied') { b.workspaceApplied(input.syncToken); applied++; }
    if (action === 'workspace-apply-failed') throw new Error('Renderer failed to apply synced workspace');
    return b.status();
  });
  await evaluate(main, `localStorage.setItem('kudiumbrowser-spaces',JSON.stringify([{id:'default',name:'Personal',color:'iris',folders:[]}]));undefined`);
  // Use the actual shared storage key, which remains owned by the application.
  const { STORAGE_KEY } = require(path.join(runtimeDir, 'constant.js'));
  await evaluate(main, `window.electron.browser.preferences('update',{setupCompleted:true})`);
  await evaluate(main, `localStorage.setItem(${JSON.stringify(STORAGE_KEY.USER_APPS)},'[]');undefined`);
  main.reload();
  for (let i = 0; i < 100 && !snapshots; i++) await wait(50);
  assert(snapshots, 'Real renderer publishes the target workspace');
  assert(await b.sync(true));
  await until(`JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY.USER_APPS)})||'[]').some(tab=>tab.id==='shared-one')`);
  for (let i = 0; i < 100 && !applied; i++) await wait(50);
  assert(applied, 'Renderer acknowledges after writing shared storage');
  let restored = await evaluate(main, `JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY.USER_APPS)}))`);
  assert.equal(restored.filter(tab => tab.id === 'shared-one').length, 1);
  assert.equal(restored[0].sessionId, 'shared-group');
  assert.equal(restored[0].customName, 'Customer research');
  assert.notEqual(restored[0].sessionProfileId, 'SOURCE-LOCAL-PROFILE');
  await until(`localStorage.getItem('kudiumbrowser-active-space')==='sync-work'`);
  workspace.apps[0].customName = 'Continued on source'; a.snapshot(workspace); assert(await a.sync(true)); assert(await b.sync(true));
  await until(`JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY.USER_APPS)}))[0]?.customName==='Continued on source'`);
  main.reload(); await wait(700); assert(await b.sync(true));
  restored = await evaluate(main, `JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY.USER_APPS)}))`);
  assert.equal(restored.filter(tab => tab.id === 'shared-one').length, 1, 'Reload does not create copies');
  fs.writeFileSync(path.join(out, 'workspace-continuity.png'), (await main.capturePage()).toPNG());
  workspace.apps = []; a.snapshot(workspace); assert(await a.sync(true)); assert(await b.sync(true));
  await until(`JSON.parse(localStorage.getItem(${JSON.stringify(STORAGE_KEY.USER_APPS)})).length===0`);
  assert(!JSON.stringify(decryptSyncRecord(records.get('workspace_source').envelope, key)).includes('SOURCE-LOCAL-PROFILE'));
  console.log('PASS: native workspace continuity: automatic restore, shared identities, local profiles, initial space selection, remote edits, reload without copies, deletion and acknowledged storage.');
};
