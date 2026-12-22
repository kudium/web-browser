// Requires native extension support and a disposable virtual authenticator.
const { app, BrowserWindow, session } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert/strict');
const inputs = require('../../patches/electron/runtime-inputs.json');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-passkey-runtime-'));
app.setPath('userData', root);
app.setPath('sessionData', root);
app.on('window-all-closed', () => {});
app
  .whenReady()
  .then(async () => {
    assert.equal(process.platform, 'darwin');
    assert.equal(process.versions.electron, inputs.electronVersion);
    assert.equal(process.versions.chrome, inputs.chromiumVersion);
    assert.equal(process.versions.node, inputs.nodeVersion.slice(1));
    assert.equal(Number(process.versions.modules), inputs.nodeModuleVersion);
    assert.equal(
      typeof app.isBrowserPasskeySupported,
      'function',
      'Stock Electron cannot pass the custom-runtime gate',
    );
    const supported = app.isBrowserPasskeySupported();
    assert.equal(typeof supported, 'boolean');
    assert.equal(app.isExtensionWebAuthnSupported?.(), true);
    const dir = path.join(root, 'fixture');
    fs.mkdirSync(dir);
    fs.writeFileSync(
      path.join(dir, 'manifest.json'),
      JSON.stringify({
        name: 'Disposable WebAuthn fixture',
        version: '1.0',
        manifest_version: 3,
        host_permissions: ['<all_urls>'],
      }),
    );
    fs.writeFileSync(
      path.join(dir, 'webauthn.html'),
      '<!doctype html><title>Fixture</title>',
    );
    const extension =
      await session.defaultSession.extensions.loadExtension(dir);
    const win = new BrowserWindow({ show: false });
    try {
      await require('./webauthn-fixture.cjs')(
        win.webContents,
        'chrome-extension://' + extension.id,
      );
    } finally {
      win.destroy();
    }
    const result = {
      arch: process.arch,
      electron: process.versions.electron,
      chromium: process.versions.chrome,
      node: process.versions.node,
      modules: process.versions.modules,
      extensionVirtualWebAuthnVerified: true,
      browserPasskeyApiPresent: true,
      browserPasskeyAvailable: supported,
      nativePasskeyAcceptance: 'unverified',
    };
    fs.rmSync(root, { recursive: true, force: true });
    process.stdout.write(
      'KUDIUM_RUNTIME_PROBE:' + JSON.stringify(result) + '\n',
      () => app.exit(0),
    );
  })
  .catch((error) => {
    fs.rmSync(root, { recursive: true, force: true });
    console.error(error.message);
    app.exit(1);
  });
