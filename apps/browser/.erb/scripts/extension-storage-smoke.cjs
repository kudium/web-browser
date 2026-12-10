// Native extension account persistence, ephemeral sessions and policy isolation.
const { app, session, BrowserWindow } = require('electron');
const { ElectronChromeExtensions } = require('electron-chrome-extensions');
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const root = process.env.KUDIUM_EXTENSION_STORAGE_FIXTURE;
assert(root && path.basename(root).startsWith('kudium-extension-storage-'));
app.setPath('userData', path.join(root, 'profile'));
const restored = process.argv.includes('--restored');
const timeout = setTimeout(() => app.exit(1), 20000);
app
  .whenReady()
  .then(async () => {
    const dir = path.join(root, 'package');
    const target = session.fromPartition('persist:primary');
    const api = new ElectronChromeExtensions({ session: target });
    const extension = await target.extensions.loadExtension(dir);
    const owner = new BrowserWindow({
      show: false,
      webPreferences: {
        session: target,
        sandbox: true,
        contextIsolation: true,
      },
    });
    api.addTab(owner.webContents, owner);
    const load = () =>
      owner.loadURL(`chrome-extension://${extension.id}/page.html`);
    await load();
    const evaluate = (expression) =>
      owner.webContents.executeJavaScript(expression);
    assert.equal(
      await evaluate('chrome.storage.managed === chrome.storage.local'),
      false,
    );
    assert.deepEqual(await evaluate('chrome.storage.managed.get(null)'), {});
    if (restored) {
      assert.deepEqual(
        await evaluate('chrome.storage.local.get("accountFixture")'),
        { accountFixture: 'dummy-signed-in-account' },
      );
      assert.deepEqual(
        await evaluate('chrome.storage.session.get("unlockFixture")'),
        {},
      );
    } else {
      await evaluate(
        'chrome.storage.local.set({accountFixture:"dummy-signed-in-account"})',
      );
      await evaluate(
        'chrome.storage.session.set({unlockFixture:"dummy-session-key"})',
      );
      // A managed-policy read must never see the local account marker.
      assert.deepEqual(await evaluate('chrome.storage.managed.get(null)'), {});
      await owner.loadURL('about:blank');
      await load();
      assert.deepEqual(
        await evaluate('chrome.storage.session.get("unlockFixture")'),
        { unlockFixture: 'dummy-session-key' },
      );
    }
    const worker = await evaluate(
      'chrome.runtime.sendMessage({command:"storage-fixture"})',
    );
    assert.deepEqual(worker, {
      accountRetained: true,
      unlocked: !restored,
      policiesEmpty: true,
    });
    const other = session.fromPartition('persist:other');
    new ElectronChromeExtensions({ session: other });
    await other.extensions.loadExtension(dir);
    const second = new BrowserWindow({
      show: false,
      webPreferences: { session: other, sandbox: true, contextIsolation: true },
    });
    await second.loadURL(`chrome-extension://${extension.id}/page.html`);
    assert.deepEqual(
      await second.webContents.executeJavaScript(
        'chrome.storage.local.get("accountFixture")',
      ),
      {},
    );
    console.log(
      `PASS: ${restored ? 'restart preserves account and resets unlock session' : 'page reopening preserves account and unlock session'}, native worker storage, managed policy isolation and separate profiles`,
    );
    clearTimeout(timeout);
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
