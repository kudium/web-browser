// Disposable Electron check using the production observer, IPC and shared dialog.
const { app, BrowserWindow, WebContentsView, nativeTheme, session } = require('electron');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-passkey-feedback-'));
app.setPath('userData', root);
// Requests also wait while their page is covered by another window.
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
const evidence = process.env.KUDIUM_PASSKEY_FEEDBACK_EVIDENCE;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
  const stub = path.join(root, 'extensions.cjs');
  fs.writeFileSync(stub, `exports.bitwardenPasskeyAction = () => global.fixtureInstalled ? ({ label: 'Open Bitwarden', open: async () => {global.fixtureOpened++} }) : undefined;`);
  await require('esbuild').build({
    stdin: { contents: `export * from './src/main/passkeys'; export { showBrowserDialog } from './src/main/dialogs'; export { passkeyFailureMessage } from './src/browser/passkeyFeedback';`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, minify: true, platform: 'node', external: ['electron'], outfile: path.join(root, 'passkeys.cjs'),
    plugins: [{ name: 'disposable-provider', setup(build) { build.onResolve({ filter: /^\.\/extensions$/ }, () => ({ path: stub })); } }],
  });
  await app.whenReady();
  const { registerPasskeys, showPasskeyFailure, showBrowserDialog, passkeyFailureMessage } = require(path.join(root, 'passkeys.cjs'));
  await registerPasskeys(); global.fixtureOpened = 0;

  // Retries an unanswered request by itself, like Google's sign-in challenge.
  let challenges = 0;
  const server = http.createServer((request, response) => {
    response.setHeader('Content-Type', 'text/html');
    if (request.url.startsWith('/retry')) {
      response.end(`<title>Retry</title><script>location.replace('/challenge')</script>`);
      return;
    }
    if (request.url.startsWith('/challenge')) {
      challenges++;
      response.end(`<title>Challenge</title><button>Continue</button><script>
        navigator.credentials.get({publicKey:{challenge:new Uint8Array(32),rpId:'localhost',timeout:60000,allowCredentials:[{type:'public-key',id:new Uint8Array(32),transports:['internal','hybrid']}]}}).catch(() => location.replace('/retry'));
      </script>`);
      return;
    }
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
    console.log('fixture-diagnostic', await view.webContents.executeJavaScript(`({result:window.result, secure:isSecureContext, observed:navigator.credentials.get.toString().includes('conditional'), focused:document.hasFocus()})`));
    throw new Error('Passkey feedback sheet did not open');
  };
  const click = async (dialog, selector) => {
    try { await dialog.webContents.executeJavaScript(selector); }
    catch (error) { if (!dialog.isDestroyed()) throw error; }
  };
  const authenticator = async contents => {
    // An empty platform authenticator rejects instantly, as Touch ID does.
    contents.debugger.attach('1.3');
    await contents.debugger.sendCommand('WebAuthn.enable');
    await contents.debugger.sendCommand('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true } });
  };
  try {
    // Control: the same page in a session without the adapter.
    const control = new BrowserWindow({ show: false, webPreferences: { session: session.fromPartition('control-' + Date.now()), sandbox: true } });
    for (const script of control.webContents.session.getPreloadScripts()) control.webContents.session.unregisterPreloadScript(script.id);
    await control.loadURL(url); await authenticator(control.webContents);
    challenges = 0; void control.loadURL(url + 'challenge').catch(() => {}); await pause(3000);
    const unpatched = challenges; control.destroy();
    assert(unpatched > 5, `The control must reproduce the redirect loop, saw ${unpatched}`);

    await authenticator(view.webContents);
    challenges = 0; app.focus({ steal: true }); owner.focus(); view.webContents.focus();
    void view.webContents.loadURL(url + 'challenge').catch(() => {});
    const waiting = await sheet(); await pause(2000);
    assert.equal(challenges, 1, 'An unanswered request must not be rejected');
    await click(waiting, `document.querySelector('footer button').click()`);
    await pause(3000);
    assert.equal(challenges, 2, 'An automatic retry waits for the user');
    assert.equal(BrowserWindow.getAllWindows().length, 1, 'An automatic retry does not reopen the sheet');
    const autofill = await view.webContents.executeJavaScript(`(async () => {
      const abort = new AbortController(); const started = performance.now();
      setTimeout(() => abort.abort(), 1000);
      const error = await navigator.credentials.get({ mediation: 'conditional', signal: abort.signal, publicKey: { challenge: new Uint8Array(32), rpId: 'localhost' } }).catch(e => e.name);
      return { error, held: performance.now() - started >= 900, capabilities: await PublicKeyCredential.getClientCapabilities() };
    })()`);
    assert.equal(autofill.error, 'AbortError'); assert.equal(autofill.held, true, 'Autofill requests stay pending');
    // Phone support on macOS depends on the built Bluetooth helper.
    const phones = process.platform === 'win32' || (process.platform === 'darwin' && fs.existsSync('assets/native/kudiumbrowser-passkey-nearby'));
    assert.equal(autofill.capabilities.hybridTransport, phones);
    console.log(JSON.stringify({ redirectLoop: { withoutAdapter: unpatched, withAdapter: challenges, seconds: 3 } }));
    view.webContents.debugger.detach();
    await view.webContents.loadURL(url);
    await pause(200); app.focus({ steal: true }); owner.focus(); view.webContents.focus(); await pause(100);
    const point = await view.webContents.executeJavaScript(`(()=>{const r=document.querySelector('#request').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
    view.webContents.sendInputEvent({type:'mouseDown',...point,button:'left',clickCount:1});
    view.webContents.sendInputEvent({type:'mouseUp',...point,button:'left',clickCount:1});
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
        // Seed presentation directly after the real IPC check above. Native
        // focus may move during screenshot capture; it is not fixture authority.
        const explanation = passkeyFailureMessage(error, operation, { detached: installed && operation === 'get' });
        const pending = showBrowserDialog(owner, {title:'Passkey', eyebrow:'localhost', message:explanation.message, detail:explanation.detail, buttons:['Done', ...(installed ? ['Open Bitwarden'] : [])]});
        const dialog = await sheet();
        const bounds = await dialog.webContents.executeJavaScript(`(() => { const footer=document.querySelector('footer').getBoundingClientRect(); return { overflow:document.documentElement.scrollWidth>innerWidth, footerVisible:footer.bottom<=innerHeight+1, text:document.body.textContent }; })()`);
        assert.equal(bounds.overflow, false); assert.equal(bounds.footerVisible, true);
        if (installed) assert(bounds.text.includes('Open Bitwarden'));
        if (!installed) assert(!bounds.text.includes('Set up Bitwarden'));
        assert(!bounds.text.includes('iCloud Keychain') && !bounds.text.includes('WebAuthn security'));
        if (evidence) fs.writeFileSync(path.join(evidence, `${appearance}-${width}-${error}.png`), (await dialog.webContents.capturePage()).toPNG()); captures++;
        await dialog.webContents.executeJavaScript(`document.querySelector('footer button').focus()`);
        if (evidence && error === 'NotAllowedError') fs.writeFileSync(path.join(evidence, `${appearance}-${width}-focus.png`), (await dialog.webContents.capturePage()).toPNG());
        await click(dialog, `document.querySelector('footer button').click()`); await pending;
      }
    }
    await pause(3100); await view.webContents.loadURL(url); app.focus({ steal: true }); owner.focus(); view.webContents.focus(); await pause(100);
    global.fixtureInstalled = true;
    const pending = showPasskeyFailure({ sender: view.webContents, senderFrame: view.webContents.mainFrame }, { id: 1, hold: true, operation: 'get', error: 'NotAllowedError' });
    const dialog = await sheet(); await click(dialog, `document.querySelectorAll('footer button')[1].click()`); await pending;
    assert.equal(global.fixtureOpened, 1);
    console.log(JSON.stringify({ nativeFailureObserved: true, captures, providerActionRequiresChoice: true, physicalPasskeyCeremony: 'not performed' }));
  } finally { owner.destroy(); server.close(); fs.rmSync(root, { recursive: true, force: true }); }
  app.quit();
})().catch(error => { console.error(error); app.exit(1); });
