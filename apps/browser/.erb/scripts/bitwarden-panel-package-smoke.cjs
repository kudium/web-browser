// Check an installed package in a disposable signed-out profile, without vault data.
const { app, session, BrowserWindow, WebContentsView } = require('electron');
require('./patch-extension-events.cjs').patchInstalled();
const { ElectronChromeExtensions } = require('electron-chrome-extensions');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');
const packagePath = process.argv.at(-1);
assert(packagePath && fs.existsSync(path.join(packagePath, 'manifest.json')), 'Supply the installed Bitwarden package directory');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-panel-package-'));
app.setPath('userData', root);
app.setPath('sessionData', root);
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
    const login = 'https://example.test/login';
    let release;
    const held = new Promise(resolve => { release = resolve; });
    const next = 'https://example.test/next';
    target.protocol.handle('https', async request => {
      if (request.url === next)
        return new Response('<form><input><img src="/slow.png"></form>', { headers: { 'Content-Type': 'text/html' } });
      if (request.url === 'https://example.test/slow.png') {
        await held;
        return new Response('', {status: 404});
      }
      return new Response(
      request.url === login
        ? '<form><input id="login_field" name="login" autocomplete="username"><input type="password" name="password" autocomplete="current-password"></form>'
        : '<title>Background page</title>',
      { headers: { 'Content-Type': 'text/html' }, status: request.url.startsWith('https://example.test/') ? 200 : 403 },
      );
    });
    let pending;
    const api = new ElectronChromeExtensions({
      session: target,
      createTab: async details => {
        // Reproduce a selection made after the request but before registration.
        api.selectTab(other.webContents);
        pending = new WebContentsView({ webPreferences: { session: target } });
        api.addTab(pending.webContents, owner, false);
        await pending.webContents.loadURL(details.url);
        return [pending.webContents, owner];
      },
    });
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
    await owner.loadURL(login);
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
    // Use the same active-tab query as a panel fill, without accessing a vault.
    const active = () => view.webContents.executeJavaScript(
      'chrome.tabs.query({active:true,currentWindow:true}).then(tabs=>tabs.map(tab=>[tab.id,tab.url]))',
    );
    const expected = [[owner.webContents.id, login]];
    assert.deepEqual(await active(), expected);
    await view.webContents.executeJavaScript(
      'window.testActivations=[];chrome.tabs.onActivated.addListener(({tabId})=>window.testActivations.push(tabId));void 0',
    );
    const other = new WebContentsView({ webPreferences: { session: target } });
    api.addTab(other.webContents, owner, false);
    await other.webContents.loadURL('https://example.test/background');
    assert.deepEqual(await active(), expected);
    assert.deepEqual(await view.webContents.executeJavaScript('window.testActivations'), []);
    api.selectTab(other.webContents);
    assert.deepEqual(await active(), [[other.webContents.id, 'https://example.test/background']]);
    api.selectTab(owner.webContents);
    assert.deepEqual(await active(), expected);
    const dom = new Promise(resolve => owner.webContents.once('dom-ready', resolve));
    const loaded = owner.loadURL(next);
    await dom;
    assert(owner.webContents.isLoading());
    assert.deepEqual(await active(), [[owner.webContents.id, next]]);
    assert.equal(await view.webContents.executeJavaScript(
      `chrome.tabs.get(${owner.webContents.id}).then(tab => tab.url)`), next);
    release();
    await loaded;

    const second = new BrowserWindow({ show: false, webPreferences: { session: target } });
    api.addTab(second.webContents, second, true);
    await second.loadURL('https://example.test/second');
    second.emit('focus');
    assert.deepEqual(await active(), [[owner.webContents.id, next]]);
    assert.deepEqual(await view.webContents.executeJavaScript(
      'chrome.tabs.query({active:true,lastFocusedWindow:true}).then(tabs=>tabs.map(tab=>tab.id))'
    ), [second.webContents.id]);
    owner.emit('focus');
    second.destroy();
    await view.webContents.executeJavaScript(
      "chrome.tabs.create({active:true,url:'https://example.test/pending'}).then(()=>undefined)"
    );
    assert.deepEqual(await active(), [[other.webContents.id, 'https://example.test/background']]);
    pending.webContents.close();
    other.webContents.close();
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
      `PASS: Bitwarden ${extension.manifest.version}, signed-out panel, background tab isolation, explicit tab switching and retained document`,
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
