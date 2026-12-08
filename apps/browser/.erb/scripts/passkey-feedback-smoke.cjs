// Disposable Electron check using the production observer, IPC and shared dialog.
const { app, BrowserWindow, WebContentsView, nativeTheme } = require('electron');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-passkey-feedback-'));
app.setPath('userData', root);
const evidence = process.env.KUDIUM_PASSKEY_FEEDBACK_EVIDENCE;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
  const stub = path.join(root, 'extensions.cjs');
  fs.writeFileSync(stub, `exports.bitwardenPasskeyAction = () => ({ label: global.fixtureInstalled ? 'Open Bitwarden' : 'Set up Bitwarden', open: async () => {global.fixtureOpened++} });`);
  await require('esbuild').build({
    entryPoints: ['src/main/passkeys.ts'], bundle: true, platform: 'node', external: ['electron'], outfile: path.join(root, 'passkeys.cjs'),
    plugins: [{ name: 'disposable-provider', setup(build) { build.onResolve({ filter: /^\.\/extensions$/ }, () => ({ path: stub })); } }],
  });
  await app.whenReady();
  const { registerPasskeys, showPasskeyFailure } = require(path.join(root, 'passkeys.cjs'));
  await registerPasskeys(); global.fixtureOpened = 0;

  const server = http.createServer((_request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end(`<meta charset="utf-8"><title>Passkey fixture</title><button id="request" onclick="navigator.credentials.get({publicKey:{challenge:new Uint8Array(32),rpId:'example.com',userVerification:'required',timeout:1000}}).catch(e=>window.result=e.name)">Sign in with a passkey</button>`);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://localhost:${server.address().port}/`;
  const owner = new BrowserWindow({ show: true, width: 760, height: 600 });
  const view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true } });
  owner.contentView.addChildView(view); view.setBounds({ x: 0, y: 0, width: 760, height: 600 });
  view.webContents.on('preload-error', (_e, _p, error) => console.error('preload-error', error));
  await view.webContents.loadURL(url); app.focus({ steal: true }); owner.focus(); view.webContents.focus();
  const sheet = async () => {
    for (let n = 0; n < 80; n++) {
      const modal = BrowserWindow.getAllWindows().find(w => w !== owner);
      if (modal && modal.isVisible() && modal.getOpacity() === 1) return modal;
      await pause(100);
    }
    console.log('fixture-diagnostic', await view.webContents.executeJavaScript(`({result:window.result, secure:isSecureContext, observed:navigator.credentials.get.toString().includes('kudium-passkey-failure'), focused:document.hasFocus()})`));
    throw new Error('Passkey feedback sheet did not open');
  };
  const click = async (dialog, selector) => {
    try { await dialog.webContents.executeJavaScript(selector); }
    catch (error) { if (!dialog.isDestroyed()) throw error; }
  };
  try {
    await pause(200); app.focus({ steal: true }); owner.focus(); view.webContents.focus(); await pause(100);
    view.webContents.debugger.attach('1.3');
    await view.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mousePressed', x: 70, y: 18, button: 'left', clickCount: 1 });
    await view.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 70, y: 18, button: 'left', clickCount: 1 });
    const modal = await sheet();
    assert.equal(await view.webContents.executeJavaScript('window.result'), 'SecurityError', 'Native RP validation still reaches the website');
    assert.equal(await modal.webContents.executeJavaScript(`document.body.textContent.includes('This website could not request a passkey')`), true);
    await click(modal, `document.querySelector('footer button').click()`);
    assert.equal(global.fixtureOpened, 0, 'Dismissal does not open or install an extension');
    let captures = 0;
    if (evidence) fs.mkdirSync(evidence, { recursive: true });
    for (const appearance of ['light', 'dark']) for (const width of [760, 360]) {
      nativeTheme.themeSource = appearance; owner.setContentSize(width, 600); view.setBounds({ x: 0, y: 0, width, height: 600 });
      for (const [error, operation, installed] of [ ['NotAllowedError', 'get', true], ['NotSupportedError', 'create', false], ['SecurityError', 'get', false], ['InvalidStateError', 'create', false] ]) {
        await pause(3100); await view.webContents.loadURL(url); global.fixtureInstalled = installed;
        app.focus({ steal: true }); owner.focus(); view.webContents.focus(); await pause(100);
        const pending = showPasskeyFailure({ sender: view.webContents, senderFrame: view.webContents.mainFrame }, { error, operation });
        const dialog = await sheet();
        const bounds = await dialog.webContents.executeJavaScript(`(() => { const footer=document.querySelector('footer').getBoundingClientRect(); return { overflow:document.documentElement.scrollWidth>innerWidth, footerVisible:footer.bottom<=innerHeight+1, text:document.body.textContent }; })()`);
        assert.equal(bounds.overflow, false); assert.equal(bounds.footerVisible, true);
        if (installed) assert(bounds.text.includes('Open Bitwarden'));
        if (error === 'NotSupportedError') assert(bounds.text.includes('Set up Bitwarden'));
        if (evidence) fs.writeFileSync(path.join(evidence, `${appearance}-${width}-${error}.png`), (await dialog.webContents.capturePage()).toPNG()); captures++;
        await dialog.webContents.executeJavaScript(`document.querySelector('footer button').focus()`);
        if (evidence && error === 'NotAllowedError') fs.writeFileSync(path.join(evidence, `${appearance}-${width}-focus.png`), (await dialog.webContents.capturePage()).toPNG());
        await click(dialog, `document.querySelector('footer button').click()`); await pending;
      }
    }
    await pause(3100); await view.webContents.loadURL(url); app.focus({ steal: true }); owner.focus(); view.webContents.focus(); await pause(100);
    const pending = showPasskeyFailure({ sender: view.webContents, senderFrame: view.webContents.mainFrame }, { operation: 'get', error: 'NotAllowedError' });
    const dialog = await sheet(); await click(dialog, `document.querySelectorAll('footer button')[1].click()`); await pending;
    assert.equal(global.fixtureOpened, 1);
    console.log(JSON.stringify({ nativeFailureObserved: true, captures, providerActionRequiresChoice: true, physicalPasskeyCeremony: 'not performed' }));
  } finally { owner.destroy(); server.close(); fs.rmSync(root, { recursive: true, force: true }); }
  app.quit();
})().catch(error => { console.error(error); app.exit(1); });
