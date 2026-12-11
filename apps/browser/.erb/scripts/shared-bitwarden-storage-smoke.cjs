const { app, session, BrowserWindow } = require('electron');
const { ElectronChromeExtensions } = require('electron-chrome-extensions');
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict'),
  ts = require('typescript');
const root = process.env.KUDIUM_SHARED_VAULT_FIXTURE;
assert(root && path.basename(root).startsWith('kudium-shared-vault-'));
app.setPath('userData', path.join(root, 'profile'));
require.extensions['.ts'] = (module, file) =>
  module._compile(
    ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: file,
    }).outputText,
    file,
  );
const {
  attachSharedExtensionStorage,
  configureSharedExtensionStorageSession,
} = require('../../src/main/sharedExtensionStorage.ts');
const id = 'nngceckbapebfimnlniiiahkandclblb';
const account = {
  __json__: true,
  value: JSON.stringify({ 'dummy-account': { email: 'dummy@example.test' } }),
};
const restored = process.argv.includes('--restored');
const timeout = setTimeout(() => app.exit(1), 45000);
app
  .whenReady()
  .then(async () => {
    async function client(
      name,
      policy = () => 'shared',
      packageName = 'package',
    ) {
      const target = session.fromPartition(`persist:${name}`);
      configureSharedExtensionStorageSession(target);
      const api = new ElectronChromeExtensions({ session: target });
      const loaded = await target.extensions.loadExtension(
        path.join(root, packageName),
      );
      const window = new BrowserWindow({
        show: false,
        webPreferences: {
          session: target,
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      api.addTab(window.webContents, window);
      await window.loadURL(`chrome-extension://${loaded.id}/page.html`);
      return {
        target,
        api,
        window,
        policy,
        run: (script) =>
          window.webContents.executeJavaScript(`(async()=>{${script}})()`),
      };
    }
    const a = await client('group-a');
    if (!restored)
      await a.run(
        `await globalThis[Symbol.for('kudium.nativeExtensionStorage')].local.set({global_account_accounts:${JSON.stringify(account)}, accountFixture:'dummy-vault'});`,
      );
    attachSharedExtensionStorage(a.api, a.policy);
    assert.deepEqual(
      await a.run("return await chrome.storage.local.get('accountFixture')"),
      { accountFixture: 'dummy-vault' },
    );
    if (!restored)
      await a.run(
        "await chrome.storage.session.set({unlockFixture:'dummy-memory-key'});",
      );
    const b = await client('group-b');
    attachSharedExtensionStorage(b.api, b.policy);
    if (!restored) await a.run("await chrome.storage.sync.set({syncOnly:'sync-value'});");
    assert.deepEqual(await b.run("return await chrome.storage.sync.get('syncOnly');"),{syncOnly:'sync-value'});
    assert.deepEqual(await a.run("return await chrome.storage.local.get('syncOnly');"),{});
    assert.equal(await a.run("return chrome.storage.local === chrome.storage.sync;"),false);

    assert.deepEqual(
      await b.run("return await chrome.storage.local.get('accountFixture')"),
      { accountFixture: 'dummy-vault' },
    );
    assert.deepEqual(
      await b.run("return await chrome.storage.session.get('unlockFixture')"),
      restored ? {} : { unlockFixture: 'dummy-memory-key' },
    );
    await b.run(
      'window.storageEvents=[]; chrome.storage.onChanged.addListener((changes,area)=>window.storageEvents.push({changes,area}));',
    );
    await a.run("await chrome.storage.local.remove('settingsFixture');");
    await a.run(
      "await chrome.storage.local.set({settingsFixture:'shared-setting'});",
    );
    assert.deepEqual(
      await b.run(
        "return await globalThis[Symbol.for('kudium.nativeExtensionStorage')].local.get('settingsFixture')",
      ),
      { settingsFixture: 'shared-setting' },
    );
    assert.equal(
      await b.run(
        "return window.storageEvents.some(e=>e.area==='local'&&e.changes.settingsFixture.newValue==='shared-setting')",
      ),
      true,
    );
    await b.run(
      "window.nativeChange = new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('native storage change missing')),3000);chrome.storage.onChanged.addListener(changes=>{if(changes.nativeWriterFixture?.newValue){clearTimeout(timer);resolve(changes.nativeWriterFixture.newValue)}})});",
    );
    await a.run("await chrome.storage.local.remove('nativeWriterFixture');");
    await a.run(
      "await globalThis[Symbol.for('kudium.nativeExtensionStorage')].local.set({nativeWriterFixture:'content-script-style-write'});",
    );
    assert.equal(
      await b.run('return await window.nativeChange'),
      'content-script-style-write',
    );
    assert.deepEqual(
      await a.run(
        "return await chrome.storage.local.get('nativeWriterFixture')",
      ),
      { nativeWriterFixture: 'content-script-style-write' },
    );
    assert.deepEqual(
      await b.run('return await chrome.storage.managed.get(null)'),
      {},
    );
    assert.equal(
      await b.run('return await chrome.storage.local.getBytesInUse(null) > 0'),
      true,
    );
    assert.deepEqual(
      await b.run("return await chrome.runtime.sendMessage('check-storage')"),
      { account: 'dummy-vault', unlocked: !restored },
    );
    await a.target.cookies.set({
      url: 'https://example.test',
      name: 'websiteFixture',
      value: 'group-a-only',
    });
    assert.deepEqual(
      await b.target.cookies.get({ url: 'https://example.test' }),
      [],
    );
    const c = await client('selected-group', () => 'profile');
    attachSharedExtensionStorage(c.api, c.policy);
    assert.deepEqual(
      await c.run("return await chrome.storage.local.get('accountFixture')"),
      restored ? { accountFixture: 'selected-vault' } : {},
    );
    await c.run(
      "await chrome.storage.local.set({accountFixture:'selected-vault'});",
    );
    assert.deepEqual(
      await a.run("return await chrome.storage.local.get('accountFixture')"),
      { accountFixture: 'dummy-vault' },
    );
    // A global logout must not resurrect an uninitialized group's old account.
    await a.run(
      "await chrome.storage.local.remove('global_account_accounts');",
    );
    const late = await client('old-uninitialized-group');
    await late.run(
      `await globalThis[Symbol.for('kudium.nativeExtensionStorage')].local.set({global_account_accounts:${JSON.stringify(account)}});`,
    );
    attachSharedExtensionStorage(late.api, late.policy);
    assert.deepEqual(
      await late.run(
        "return await chrome.storage.local.get('global_account_accounts')",
      ),
      {},
    );
    await a.run(
      `await chrome.storage.local.set({global_account_accounts:${JSON.stringify(account)}});`,
    );
    await a.run("await chrome.storage.session.remove('unlockFixture');");
    assert.deepEqual(
      await b.run("return await chrome.storage.session.get('unlockFixture')"),
      {},
    );
    const genericA = await client(
      'generic-a',
      () => 'shared',
      'generic-package',
    );
    if (!restored)
      await genericA.run(
        "await globalThis[Symbol.for('kudium.nativeExtensionStorage')].local.set({genericFixture:'independent-account'});",
      );
    attachSharedExtensionStorage(genericA.api, genericA.policy);
    assert.deepEqual(
      await genericA.run(
        "return await chrome.storage.local.get('genericFixture')",
      ),
      { genericFixture: 'independent-account' },
    );
    const genericB = await client(
      'generic-b',
      () => 'shared',
      'generic-package',
    );
    attachSharedExtensionStorage(genericB.api, genericB.policy);
    assert.deepEqual(
      await genericB.run(
        "return await chrome.storage.local.get('genericFixture')",
      ),
      { genericFixture: 'independent-account' },
    );
    assert.deepEqual(
      await genericB.run(
        "return await chrome.storage.local.get('accountFixture')",
      ),
      {},
    );
    assert.deepEqual(
      await a.run("return await chrome.storage.local.get('genericFixture')"),
      {},
    );
    const callback = await genericB.run(
      "return await new Promise(resolve=>chrome.storage.local.get('genericFixture',resolve))",
    );
    assert.deepEqual(callback, { genericFixture: 'independent-account' });
    assert(
      (
        await genericB.run('return await chrome.storage.local.getKeys()')
      ).includes('genericFixture'),
    );
    console.log(
      `PASS: ${restored ? 'restart retains one account and resets unlock state' : 'existing account migration and shared unlock'}, cross-group settings/events, worker access, native storage mirrors, website cookies, selected-profile isolation and shared lock`,
    );
    clearTimeout(timeout);
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
