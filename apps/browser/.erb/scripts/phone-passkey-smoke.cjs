// Electron check of "Use your phone" with a simulated phone. Set
// KUDIUM_PHONE_PASSKEY_RELAY=live to meet at Google's real relay (random test
// data only). Bluetooth is simulated: a real phone is still needed to test it.
const { app, BrowserWindow, WebContentsView, nativeTheme } = require('electron');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const { createHash, randomBytes, verify } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { WebSocket, WebSocketServer } = require('ws');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-phone-passkey-'));
app.setPath('userData', root);
// Requests also wait while their page is covered by another window.
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
const evidence = process.env.KUDIUM_PHONE_PASSKEY_EVIDENCE;
const live = process.env.KUDIUM_PHONE_PASSKEY_RELAY === 'live';
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
(async () => {
  const stubs = { './extensions': `exports.bitwardenPasskeyAction = () => undefined;`,
    './nearby': `exports.phonePasskeysAvailable = () => true; exports.findNearbyPhone = (match, signal) => global.fixtureNearby(match, signal);` };
  const build = (contents, outfile) => require('esbuild').build({
    stdin: { contents, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, minify: outfile.includes('passkeys'), platform: 'node', external: ['electron'], outfile: path.join(root, outfile),
    plugins: [{ name: 'stubs', setup(b) { b.onResolve({ filter: /^\.\/(extensions|nearby)$/ }, ({ path: name }) => ({ path: name, namespace: 'stub' })); b.onLoad({ filter: /.*/, namespace: 'stub' }, ({ path: name }) => ({ contents: stubs[name] })); } }],
  });
  await build(`export * from './src/main/passkeys'; export { PhonePasskeyError } from './src/main/phonePasskeys/webauthn';`, 'passkeys.cjs');
  await build(`export * from './.erb/scripts/simulated-phone'; export { encodeCbor } from './src/main/phonePasskeys/cbor';`, 'phone.cjs');
  // Read the code from the rendered sheet with macOS, as a phone camera would.
  const decoder = path.join(root, 'decode');
  fs.writeFileSync(`${decoder}.swift`, `import CoreImage
import Foundation
let image = CIImage(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))!
let detector = CIDetector(ofType: CIDetectorTypeQRCode, context: nil, options: [CIDetectorAccuracy: CIDetectorAccuracyHigh])!
for case let code as CIQRCodeFeature in detector.features(in: image) { print(code.messageString ?? "") }`);
  execFileSync('xcrun', ['swiftc', `${decoder}.swift`, '-o', decoder]);
  const scanCode = async (modal) => {
    const file = path.join(root, 'code.png'); fs.writeFileSync(file, (await modal.webContents.capturePage()).toPNG());
    return execFileSync(decoder, [file], { encoding: 'utf8' }).trim();
  };
  await app.whenReady();
  const { registerPasskeys, PhonePasskeyError } = require(path.join(root, 'passkeys.cjs'));
  const { SimulatedPhone, encodeCbor } = require(path.join(root, 'phone.cjs'));
  await registerPasskeys();

  const serve = (phone, socket, ready) => {
    let channel;
    socket.on('message', async (data) => {
      if (!channel) {
        channel = phone.accept(data); socket.send(channel.reply);
        const info = encodeCbor(new Map([[1, ['FIDO_2_0']], [3, new Uint8Array(16)], [4, new Map([['rk', true], ['uv', true]])]]));
        socket.send(channel.write(phone.greeting(info))); return;
      }
      const message = channel.read(data);
      if (message[0] === 0) { phone.finished = true; socket.close(); return; }
      await ready();
      socket.send(channel.write(Buffer.concat([Buffer.from([1]), phone.answer(message.subarray(1))])));
    });
  };
  const relay = new WebSocketServer({ port: 0, host: '127.0.0.1', handleProtocols: () => 'fido.cable' });
  await new Promise((resolve) => relay.once('listening', resolve));
  // The phone joins the relay first, then advertises where to find it.
  const join = async (phone, code, approve) => {
    phone.scan(code);
    if (!live) { relay.once('connection', (socket) => serve(phone, socket, approve)); return `ws://127.0.0.1:${relay.address().port}`; }
    const socket = new WebSocket(`wss://cable.ua5v.com/cable/new/${phone.path().split('/').pop()}`, ['fido.cable']);
    serve(phone, socket, approve);
    const response = await new Promise((resolve, reject) => { socket.once('upgrade', resolve); socket.once('error', reject); });
    phone.eid = Buffer.concat([Buffer.from([0]), randomBytes(10), Buffer.from(response.headers['x-cable-routing-id'], 'hex'), Buffer.from([0, 0])]);
    assert.equal(phone.eid.length, 16);
    return undefined;
  };

  const server = http.createServer((_request, response) => { response.setHeader('Content-Type', 'text/html'); response.end('<meta charset="utf-8"><title>Fixture</title><h1>Sign in</h1>'); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://localhost:${server.address().port}/`;
  const owner = new BrowserWindow({ show: false, width: 760, height: 660 });
  // Sheets wait for an active window. Do not take focus from whoever runs this.
  owner.isFocused = () => true; owner.showInactive();
  const view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true } });
  owner.contentView.addChildView(view); view.setBounds({ x: 0, y: 0, width: 760, height: 660 });
  view.webContents.on('preload-error', (_e, _p, error) => console.error('preload-error', error));
  await view.webContents.loadURL(url);
  const contents = view.webContents;
  contents.debugger.attach('1.3'); await contents.debugger.sendCommand('WebAuthn.enable');
  await contents.debugger.sendCommand('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true } });
  const sheet = async (title) => {
    for (let n = 0; n < 100; n++) {
      const modal = BrowserWindow.getAllWindows().find((w) => w !== owner && !w.isDestroyed() && (w.isVisible() || w.isFocused()));
      if (modal && (await modal.webContents.executeJavaScript(`document.querySelector('h1').textContent`).catch(() => '')) === title) return modal;
      await pause(100);
    }
    const open = await Promise.all(BrowserWindow.getAllWindows().filter((w) => w !== owner).map((w) => w.webContents.executeJavaScript(`document.querySelector('h1')?.textContent`).catch(() => 'closed')));
    throw new Error(`Sheet did not open: ${title} ${JSON.stringify({ open, focused: owner.isFocused(), visibility: await contents.executeJavaScript('document.visibilityState'), answer: await contents.executeJavaScript('window.answer') })}`);
  };
  const press = (modal, label) => modal.webContents.executeJavaScript(`[...document.querySelectorAll('footer button')].find(b=>b.textContent===${JSON.stringify(label)}).click()`).catch(() => {});
  let captures = 0;
  const capture = async (modal, name) => {
    await pause(150);
    const layout = await modal.webContents.executeJavaScript(`(()=>{const f=document.querySelector('footer').getBoundingClientRect(),c=document.querySelector('.content');return {wide:document.documentElement.scrollWidth>innerWidth,footer:f.bottom<=innerHeight+1,clipped:c.scrollHeight>c.clientHeight+1}})()`);
    assert.deepEqual(layout, { wide: false, footer: true, clipped: false }, name);
    if (evidence) { fs.mkdirSync(evidence, { recursive: true }); fs.writeFileSync(path.join(evidence, `${name}.png`), (await modal.webContents.capturePage()).toPNG()); }
    captures++;
  };
  // A person's click allows a new sheet after an earlier one was dismissed.
  const click = async () => { for (const type of ['mouseDown', 'mouseUp']) contents.sendInputEvent({ type, x: 300, y: 300, button: 'left', clickCount: 1 }); await pause(150); };
  const start = (source) => contents.executeJavaScript(`window.answer=undefined;window.pending=(async()=>{try{const c=await ${source};window.answer={json:c.toJSON(),real:c instanceof PublicKeyCredential&&(c.response instanceof AuthenticatorAssertionResponse||c.response instanceof AuthenticatorAttestationResponse),algorithm:c.response.getPublicKeyAlgorithm?.()}}catch(e){window.answer={error:e.name}}})();0`, true);
  const result = () => contents.executeJavaScript('window.pending.then(()=>window.answer)');
  try {
    for (const appearance of ['light', 'dark']) {
      nativeTheme.themeSource = appearance;
      const phone = new SimulatedPhone();
      let approve; const approved = new Promise((resolve) => { approve = resolve; });
      let advertise; const advertised = new Promise((resolve) => { advertise = resolve; });
      global.fixtureNearby = async (match) => { const override = await advertised; const found = match(phone.advert()); assert(found, 'The advert must match the code'); return override ? { ...found, relay: override } : found; };
      const id = `new Uint8Array(${JSON.stringify([...phone.credentialId])})`;
      await start(`navigator.credentials.get({publicKey:{challenge:new Uint8Array([1,2,3]),rpId:'localhost',userVerification:'required',allowCredentials:[{type:'public-key',id:${id},transports:['hybrid','internal']}]}})`);
      const choice = await sheet('Sign in with a passkey');
      assert.deepEqual(await choice.webContents.executeJavaScript(`Array.from(document.querySelectorAll('footer button'), b => b.textContent)`), ['Cancel','Security key','Scan QR Code']);
      await capture(choice, `${appearance}-1-choice`);
      const point = await choice.webContents.executeJavaScript(`(() => {
        const rect = document.querySelector('footer button.primary').getBoundingClientRect();
        return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) };
      })()`);
      choice.webContents.sendInputEvent({type:'mouseMove', ...point});
      await capture(choice, `${appearance}-choice-hover`);
      assert(await choice.webContents.executeJavaScript(`document.querySelector('footer button.primary').matches(':hover')`));
      await press(choice, 'Scan QR Code');
      const scan = await sheet('Scan with your phone'); await capture(scan, `${appearance}-2-scan`);
      const text = await scanCode(scan);
      assert.match(text, /^FIDO:\/\d+$/, 'macOS must read the displayed code');
      advertise(await join(phone, text, () => approved));
      const waiting = await sheet('Continue on your phone'); await capture(waiting, `${appearance}-3-continue`);
      approve();
      const answer = await result(); assert.equal(answer.error, undefined); assert.equal(answer.real, true);
      const part = (name) => Buffer.from(answer.json.response[name], 'base64url');
      assert(verify('sha256', Buffer.concat([part('authenticatorData'), createHash('sha256').update(part('clientDataJSON')).digest()]), phone.keys.publicKey, part('signature')), 'The website can verify the signature');
      assert.equal(JSON.parse(part('clientDataJSON')).origin, new URL(url).origin);
      await pause(live ? 1500 : 300); assert.equal(phone.finished, true, 'The phone is told that the request ended');
      assert.equal(BrowserWindow.getAllWindows().length, 1, 'The sheet closes by itself');

      // Saving a passkey, then failure and cancellation.
      const second = new SimulatedPhone(); let go; const gone = new Promise((resolve) => { go = resolve; });
      global.fixtureNearby = async (match) => { const override = await gone; const found = match(second.advert()); return override ? { ...found, relay: override } : found; };
      await start(`navigator.credentials.create({publicKey:{challenge:new Uint8Array([1]),rp:{id:'localhost',name:'Fixture'},user:{id:new Uint8Array([9]),name:'alice',displayName:'Alice'},pubKeyCredParams:[{type:'public-key',alg:-7}],authenticatorSelection:{authenticatorAttachment:'cross-platform',residentKey:'required'}}})`);
      const save = await sheet('Use a phone or security key'); await capture(save, `${appearance}-4-save`); await press(save, 'Use your phone');
      const scanSave = await sheet('Scan with your phone');
      go(await join(second, await scanCode(scanSave), async () => {}));
      const saved = await result(); assert.equal(saved.real, true, JSON.stringify(saved)); assert.equal(saved.algorithm, -7);
      assert.equal(Buffer.from(saved.json.rawId, 'base64url').equals(second.credentialId), true);

      global.fixtureNearby = async () => { throw new PhonePasskeyError('bluetooth-denied'); };
      await start(`navigator.credentials.get({publicKey:{challenge:new Uint8Array([1]),rpId:'localhost',allowCredentials:[{type:'public-key',id:new Uint8Array(16),transports:['hybrid']}]}})`);
      const remote = await sheet('Sign in with a passkey'); await press(remote, 'Scan QR Code');
      const denied = await sheet('Allow Bluetooth for Kudium'); await capture(denied, `${appearance}-5-bluetooth`); await press(denied, 'Done');
      assert.equal((await result()).error, 'NotAllowedError');

      await contents.loadURL(url); await click(); let stopped = false;
      global.fixtureNearby = (_match, signal) => new Promise((_resolve, reject) => signal.addEventListener('abort', () => { stopped = true; reject(signal.reason); }));
      await start(`navigator.credentials.get({publicKey:{challenge:new Uint8Array([1]),rpId:'localhost'}})`);
      await press(await sheet('Sign in with a passkey'), 'Scan QR Code'); await press(await sheet('Scan with your phone'), 'Cancel');
      assert.equal((await result()).error, 'NotAllowedError'); assert.equal(stopped, true, 'Canceling stops the Bluetooth scan');
      await contents.loadURL(url); await click();

      // The same sheets in the narrowest window.
      owner.setSize(360, 560); await pause(200);
      await start(`navigator.credentials.get({publicKey:{challenge:new Uint8Array([1]),rpId:'localhost'}})`);
      const narrow = await sheet('Sign in with a passkey'); await capture(narrow, `${appearance}-6-narrow-choice`);
      narrow.webContents.focus(); narrow.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' }); narrow.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
      await capture(narrow, `${appearance}-7-narrow-focus`); await press(narrow, 'Scan QR Code');
      const narrowScan = await sheet('Scan with your phone'); await capture(narrowScan, `${appearance}-8-narrow-scan`);
      assert.match(await scanCode(narrowScan), /^FIDO:/, 'The narrow code is readable'); await press(narrowScan, 'Cancel');
      assert.equal((await result()).error, 'NotAllowedError');
      owner.setSize(760, 660); await contents.loadURL(url); await click();
    }
    console.log(JSON.stringify({ result: 'PASS', relay: live ? 'cable.ua5v.com' : 'local', captures }));
  } finally { server.close(); relay.close(); owner.destroy(); fs.rmSync(root, { recursive: true, force: true }); }
})().then(() => app.exit(0), (error) => { console.error(error); app.exit(1); });
