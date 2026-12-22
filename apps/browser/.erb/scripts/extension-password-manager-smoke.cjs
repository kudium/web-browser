// Optional live Bitwarden package/worker/popup acceptance; never logs into a vault.
const { app, session, BrowserWindow } = require('electron');
const ts = require('typescript');
const http = require('http');
const verifyWebAuthn = require('./webauthn-fixture.cjs');
const { ElectronChromeExtensions } = require('electron-chrome-extensions');
const { downloadExtension } = require('electron-chrome-web-store');
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  crypto = require('crypto'),
  assert = require('assert/strict');
const root = fs.mkdtempSync(
  path.join(os.tmpdir(), 'kudium-password-extension-')
);
const server = http.createServer((_request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end('<!doctype html><title>Disposable password manager test</title><form><input autocomplete="username"><input type="password" autocomplete="current-password"></form>');
});
app.setPath('userData', root);
require.extensions['.ts'] = (module, file) => module._compile(
  ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }, fileName: file,
  }).outputText, file,
);
const { attachExtensionSidePanels } = require('../../src/main/extensionSidePanels.ts');
const { attachExtensionBrowserAPIs } = require('../../src/main/extensionBrowserAPIs.ts');
app.on('window-all-closed', () => {});
const deadline = setTimeout(() => {
  console.error('Password extension timed out');
  app.exit(1);
}, 90000);
app
  .whenReady()
  .then(async () => {
    const id = 'nngceckbapebfimnlniiiahkandclblb';
    const dir =
      (process.argv.includes(__filename) && process.argv[process.argv.indexOf(__filename) + 1]) ||
      (await downloadExtension(id, path.join(root, 'packages')));
    const manifest = JSON.parse(
      fs.readFileSync(path.join(dir, 'manifest.json'))
    );
    const target = session.fromPartition('persist:bitwarden-fixture');
    const errors = [];
    const laterErrors = [];
    let workerReady = false;
    target.serviceWorkers.on('console-message', (_event, details) => {
      if (details.level >= 3) {
        errors.push(details.message);
        if (workerReady) laterErrors.push(details.message);
      }
    });
    const api = new ElectronChromeExtensions({
      session: target,
      createTab: async (details) => {
        const window = new BrowserWindow({
          show: false,
          webPreferences: {
            session: target,
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            backgroundThrottling: false,
          },
        });
        await window.loadURL(details.url || 'about:blank');
        return [window.webContents, window];
      },
    });
    attachExtensionSidePanels(api, 'bitwarden-fixture');
    attachExtensionBrowserAPIs(api);
    const extension = await target.extensions.loadExtension(dir);
    assert.equal(extension.id, id);
    const popup = new BrowserWindow({
      show: false,
      webPreferences: {
        session: target,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });
    api.addTab(popup.webContents, popup);
    const popupErrors = [];
    popup.webContents.on('console-message', (event) => {
      if (event.level === 'error') popupErrors.push(event.message);
    });
    await popup.loadURL(
      `chrome-extension://${id}/${manifest.action.default_popup}`
    );
    let text = '';
    for (let attempt = 0; attempt < 100; attempt++) {
      text = await popup.webContents.executeJavaScript(
        'document.body.innerText'
      );
      if (/log in|login|create.*account|email address/i.test(text)) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert(
      /log in|login|create.*account|email address/i.test(text),
      'Actual password-manager onboarding must render'
    );
    assert(
      Object.values(target.serviceWorkers.getAllRunning()).some(
        (worker) => worker.scope === `chrome-extension://${id}/`
      ),
      'Actual password-manager worker must run'
    );
    const settings = await popup.webContents.executeJavaScript('chrome.runtime.sendMessage({command:"getBitwardenAutofillAttributeSettings"})');
    assert.equal(typeof settings?.result?.honorBitwardenIgnoreAttribute, 'boolean', 'The actual worker must respond to autofill requests');
    assert.equal(typeof settings?.result?.honorBitwardenAutofillAttribute, 'boolean');
    workerReady = true;
    const premium = await popup.webContents.executeJavaScript('chrome.runtime.sendMessage({command:"getUserPremiumStatus"})');
    assert.equal(premium?.error?.message, 'You cannot build a user key without a valid UserId, building for key billing_accountProfile', 'The actual worker must reject account queries without a signed-in user');
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const origin = `http://localhost:${server.address().port}`;
    const page = new BrowserWindow({ show: false, webPreferences: {
      session: target, sandbox: true, contextIsolation: true, nodeIntegration: false,
      backgroundThrottling: false,
    }});
    api.addTab(page.webContents, page);
    await verifyWebAuthn(page.webContents, origin, 'usb');
    assert.equal(await page.webContents.executeJavaScript('typeof chrome.runtime'), 'undefined', 'Ordinary pages must not receive privileged extension APIs');
    // Bitwarden currently self-messages before its listener is installed. The
    // native comparison proves sender exclusion has identical behavior without
    // our adapter. Keep the warning visible and fail on every other error.
    const startupMessage = 'Uncaught (in promise) Error: Could not establish connection. Receiving end does not exist.';
    const nativeComparison = JSON.parse(fs.readFileSync(path.join(process.env.KUDIUM_EXTENSION_REPORT_DIR || 'docs/benchmarks', 'extension-runtime-messaging.json'), 'utf8'));
    assert.equal(nativeComparison.runtime.electron, process.versions.electron, 'Native comparison must use the same Electron runtime');
    assert.deepEqual(nativeComparison.results.map((result) => result.mode), ['native', 'adapter']);
    assert(nativeComparison.results.every((result) => result.startup.message === 'Could not establish connection. Receiving end does not exist.'));
    const startupWarnings = errors.filter((message) => message === startupMessage);
    assert(startupWarnings.length <= 1, 'Repeated messaging failures must not be classified as startup');
    const unexpectedErrors = errors.filter((message) => message !== startupMessage);
    assert.deepEqual(laterErrors, [], 'Failures after worker initialization must not be classified as startup warnings');
    const report = {
      runtime: {
        electron: process.versions.electron,
        chromium: process.versions.chrome,
        arch: process.arch,
      },
      extension: {
        id,
        version: manifest.version,
        manifestVersion: manifest.manifest_version,
      },
      outcome: unexpectedErrors.length || popupErrors.length ? 'incomplete' : 'passed-integration-checks',
      workerErrors: unexpectedErrors,
      nativeStartupWarnings: startupWarnings,
      popupErrors,
      verified: [
        'authenticated CRX package',
        'actual background worker runs',
        'real onboarding popup',
        'real worker responds to autofill settings and signed-out account requests',
        'native WebAuthn registration and signed assertion with Bitwarden installed and signed out',
        'RP, origin, challenge, cancellation and iframe policy checks',
        'ordinary website does not receive privileged extension APIs',
      ],
      scope:
        'No real vault sign-in, unlock, autofill, OTP or vendor desktop pairing tested.',
      probeSha256: crypto
        .createHash('sha256')
        .update(fs.readFileSync(__filename))
        .digest('hex'),
    };
    fs.writeFileSync(
      path.join(process.env.KUDIUM_EXTENSION_REPORT_DIR || 'docs/benchmarks', 'extension-password-manager.json'),
      JSON.stringify(report, null, 2) + '\n'
    );
    assert.deepEqual(unexpectedErrors, [], 'Worker must initialize without unexpected errors');
    assert.deepEqual(popupErrors, [], 'Popup must initialize without errors');
    target.extensions.removeExtension(id);
    BrowserWindow.getAllWindows().forEach((window) => window.destroy());
    server.closeAllConnections();
    server.close();
    clearTimeout(deadline);
    try {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      console.warn(`Disposable test files retained for cleanup: ${root}`);
    }
    console.log('PASS: actual Bitwarden package, production adapters, worker responses, onboarding and signed-out native WebAuthn fallback');
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
