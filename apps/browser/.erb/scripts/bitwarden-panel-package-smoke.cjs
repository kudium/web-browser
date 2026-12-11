// Check an installed package in a disposable signed-out profile, without vault data.
const { app, session, BrowserWindow } = require('electron');
const { ElectronChromeExtensions } = require('electron-chrome-extensions');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const packagePath = process.argv[2];
assert(packagePath, 'Supply the installed Bitwarden package directory');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-panel-package-'));
app.setPath('userData', root);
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
  attachExtensionSidePanels,
  openExtensionSidePanel,
} = require('../../src/main/extensionSidePanels.ts');
const {
  attachExtensionBrowserAPIs,
} = require('../../src/main/extensionBrowserAPIs.ts');
const {
  registerSidebarPanelWindow,
  setSidebarPanelSession,
  sidebarPanelsFor,
} = require('../../src/main/sidebarPanels.ts');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.on('window-all-closed', () => {});
const deadline = setTimeout(() => {
  console.error('Bitwarden panel package timed out');
  app.exit(1);
}, 45000);
app
  .whenReady()
  .then(async () => {
    const target = session.fromPartition('persist:panel-package');
    const api = new ElectronChromeExtensions({ session: target });
    attachExtensionSidePanels(api, 'panel-package');
    attachExtensionBrowserAPIs(api);
    const extension = await target.extensions.loadExtension(packagePath);
    assert.equal(extension.id, 'nngceckbapebfimnlniiiahkandclblb');
    const owner = new BrowserWindow({
      show: false,
      webPreferences: {
        session: target,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    registerSidebarPanelWindow(owner);
    setSidebarPanelSession(owner, target);
    api.addTab(owner.webContents, owner);
    await owner.loadURL('about:blank');
    openExtensionSidePanel(api, owner, extension.id);
    const host = sidebarPanelsFor(owner);
    host.layout(host.state().activeId, { x: 0, y: 0, width: 320, height: 600 });
    const view = owner.contentView.children.find((child) => child.webContents);
    assert(view, 'The shared host must create a native extension panel');
    let text = '';
    for (let attempt = 0; attempt < 100; attempt++) {
      await delay(200);
      text = await view.webContents.executeJavaScript(
        'document.body?.innerText || ""',
      );
      if (/Security, prioritized|Log in|Email address/i.test(text)) break;
    }
    assert.match(
      view.webContents.getURL(),
      /popup\/index\.html\?uilocation=sidebar/,
    );
    assert.match(text, /Security, prioritized|Log in|Email address/i);
    const activeId = host.state().activeId;
    host.close(activeId);
    openExtensionSidePanel(api, owner, extension.id);
    assert(
      owner.contentView.children.includes(view),
      'Reopening must retain the panel document',
    );
    owner.destroy();
    target.extensions.removeExtension(extension.id);
    clearTimeout(deadline);
    console.log(
      `PASS: Bitwarden ${extension.manifest.version}, registered panel, real signed-out UI and retained document`,
    );
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
app.on('will-quit', () => {
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
});
