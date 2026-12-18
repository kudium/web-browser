// Opt-in real-vault acceptance. Uses only the dedicated sandbox vault and dummy data.
const { app, session, BrowserWindow } = require('electron');
const { ElectronChromeExtensions } = require('electron-chrome-extensions');
const { downloadExtension } = require('electron-chrome-web-store');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const ts = require('typescript');
const credentialFile = path.join(
  os.homedir(),
  'Library/Application Support/Kudium/integration-tests/bitwarden.env',
);
const credentials = Object.fromEntries(
  fs
    .readFileSync(credentialFile, 'utf8')
    .split('\n')
    .filter((line) => /^[A-Z_]+=/.test(line))
    .map((line) => {
      const index = line.indexOf('=');
      return [line.slice(0, index), line.slice(index + 1)];
    }),
);
assert.equal(
  fs.statSync(credentialFile).mode & 0o077,
  0,
  'Credential file must be owner-only',
);
assert(
  /\+bitwarden-kudium@/.test(credentials.BITWARDEN_TEST_EMAIL || ''),
  'Use a dedicated bitwarden-kudium test plus-address only',
);
assert.equal(
  credentials.BITWARDEN_TEST_ACCOUNT_STATUS,
  'registered',
  'Register the dedicated test vault first',
);
assert(
  credentials.BITWARDEN_TEST_MASTER_PASSWORD,
  'Private sandbox credentials required',
);
const root =
  process.env.KUDIUM_BITWARDEN_PROBE_ROOT ||
  fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-vault-fixture-'));
assert(
  /^kudium-vault-fixture-/.test(path.basename(root)) &&
    path.dirname(root) === os.tmpdir(),
  'Only disposable fixture directories may be used',
);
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
  registerSidebarPanelWindow,
  sidebarPanelsFor,
  setSidebarPanelSession,
} = require('../../src/main/sidebarPanels.ts');
const {
  attachExtensionBrowserAPIs,
} = require('../../src/main/extensionBrowserAPIs.ts');
const id = 'nngceckbapebfimnlniiiahkandclblb';
const dummy = {
  username: 'kudium-dummy-user',
  password: 'dummy-only-NotARealPassword-2026!',
};
const server = http.createServer((_request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end(
    '<!doctype html><title>Kudium dummy login and passkey test</title><form><label>Username<input id="username" autocomplete="username"></label><label>Password<input id="password" type="password" autocomplete="current-password"></label></form>',
  );
});
let api, target, owner, popup, extension, origin;
const workerErrors = [];
let phase = 'startup';
const redact = (text) =>
  String(text)
    .split(credentials.BITWARDEN_TEST_MASTER_PASSWORD)
    .join('[redacted]')
    .split(credentials.BITWARDEN_TEST_EMAIL)
    .join('[test-email]')
    .split(verificationCode || '\0')
    .join('[verification-code]');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const verified = [];
let verificationCode;
let startupVaultState;
const sessionPhase = process.argv
  .find((value) => value.startsWith('--session-phase='))
  ?.split('=')[1];
assert(
  !sessionPhase || ['initial', 'restored'].includes(sessionPhase),
  'Invalid session phase',
);
const record = (value) => {
  verified.push(value);
  console.log(`Verified: ${value}`);
};
app.on('window-all-closed', () => {});
const timeout = setTimeout(
  () => {
    console.error('Vault verification timed out');
    app.exit(1);
  },
  5 * 60 * 1000,
);
async function openPopup() {
  if (process.argv.includes('--panel')) {
    openExtensionSidePanel(api, owner, id);
    const host = sidebarPanelsFor(owner);
    host.layout(host.state().activeId, { x: 0, y: 0, width: 500, height: 700 });
    await delay(500);
    const view = owner.contentView.children.find((view) =>
      view.webContents?.getURL().startsWith(`chrome-extension://${id}/`),
    );
    assert(view, 'The registered native panel must own the extension view');
    if (!view.webContents.fixtureConsoleObserved) {
      view.webContents.fixtureConsoleObserved = true;
      view.webContents.on('console-message', (event) => {
        if (event.level === 'error')
          workerErrors.push({ phase, message: redact(event.message) });
      });
    }
    popup = {
      webContents: view.webContents,
      isDestroyed: () => view.webContents.isDestroyed(),
      destroy: () => host.close(host.state().activeId),
    };
    await delay(500);
    assert(
      popup.webContents.getURL().includes('uilocation=sidebar'),
      'Use the reviewed vendor panel mode',
    );
    return popup;
  }
  if (popup && !popup.isDestroyed()) popup.destroy();
  popup = new BrowserWindow({
    show: true,
    width: 500,
    height: 750,
    webPreferences: {
      session: target,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  popup.webContents.on('console-message', (event) => {
    if (event.level === 'error')
      workerErrors.push({ phase, message: redact(event.message) });
  });
  // Match production extension views: retain their owner without listing them as tabs.
  api.ctx.store.tabToWindow.set(popup.webContents, owner);
  await popup.loadURL(
    `chrome-extension://${id}/${extension.manifest.action.default_popup}`,
  );
  await delay(500);
  return popup;
}
async function inspect(wc) {
  return wc.executeJavaScript(
    `({text:document.body.innerText,inputs:Array.from(document.querySelectorAll('input,textarea,select')).map((e,index)=>({index,type:e.type,id:e.id,label:e.labels?.[0]?.innerText})),buttons:Array.from(document.querySelectorAll('button,a')).map((e,index)=>({index,text:e.innerText,label:e.getAttribute('aria-label')}))})`,
  );
}
async function fill(wc, index, value) {
  assert.equal(typeof value, 'string');
  if (value === credentials.BITWARDEN_TEST_MASTER_PASSWORD)
    assert(
      wc.getURL().startsWith(`chrome-extension://${id}/`),
      'Password entry requires the reviewed extension',
    );
  await wc.executeJavaScript(
    `(()=>{const e=document.querySelectorAll('input,textarea,select')[${Number(index)}];if(!e)throw Error('Input not found');e.focus();Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));})()`,
  );
}
async function click(wc, text) {
  const point = await wait(
    () =>
      wc.executeJavaScript(`(()=>{
    for (const e of document.querySelectorAll('button,a')) {
      if (e.innerText.trim()!==${JSON.stringify(text)} && e.getAttribute('aria-label')!==${JSON.stringify(text)}) continue;
      if (!e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) continue;
      const r=e.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
      if (r.width && r.height && x>=0 && y>=0 && x<innerWidth && y<innerHeight && e.contains(document.elementFromPoint(x,y))) return {x:Math.round(x),y:Math.round(y)};
    }
    return null;
  })()`),
    `clickable button: ${text}`,
    10000,
  );
  app.focus({ steal: true });
  const inputOwner = BrowserWindow.fromWebContents(wc) || owner;
  inputOwner.focus();
  wc.focus();
  await wait(
    () => inputOwner.isFocused() && wc.isFocused(),
    'native input focus',
    3000,
  );
  wc.sendInputEvent({ type: 'mouseMove', ...point });
  wc.sendInputEvent({
    type: 'mouseDown',
    ...point,
    button: 'left',
    clickCount: 1,
  });
  wc.sendInputEvent({
    type: 'mouseUp',
    ...point,
    button: 'left',
    clickCount: 1,
  });
  await delay(500);
}

async function startCredential(create) {
  const challenge = crypto.randomBytes(32).toString('base64');
  const options = create
    ? `{challenge:decode(${JSON.stringify(challenge)}),rp:{id:'localhost',name:'Kudium test'},user:{id:new Uint8Array([1,2,3,4]),name:'kudium-dummy-user',displayName:'Kudium dummy user'},pubKeyCredParams:[{type:'public-key',alg:-7}],authenticatorSelection:{residentKey:'required',userVerification:'preferred'},timeout:60000,attestation:'none'}`
    : `{challenge:decode(${JSON.stringify(challenge)}),rpId:'localhost',allowCredentials:[],userVerification:'preferred',timeout:60000}`;
  await owner.webContents.executeJavaScript(
    `(()=>{const encode=b=>b?btoa(String.fromCharCode(...new Uint8Array(b))):null;const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));window.fixtureResult={state:'pending',challenge:${JSON.stringify(challenge)}};window.fixtureController=new AbortController();navigator.credentials.${create ? 'create' : 'get'}({signal:window.fixtureController.signal,publicKey:${options}}).then(c=>{window.fixtureResult={state:'success',challenge:${JSON.stringify(challenge)},id:c.id,rawId:encode(c.rawId),client:encode(c.response.clientDataJSON),publicKey:encode(c.response.getPublicKey?.()),authenticatorData:encode(c.response.authenticatorData||c.response.getAuthenticatorData?.()),signature:encode(c.response.signature)};},e=>{window.fixtureResult={state:'error',name:e.name,message:e.message};});return 'started';})()`,
    true,
  );
  return 'started';
}

async function wait(check, label, budget = 30000) {
  const end = Date.now() + budget;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await delay(100);
  }
  throw Error(`Timed out waiting for ${label}`);
}
async function textMatches(expression) {
  return wait(
    async () =>
      expression.test(
        await popup.webContents.executeJavaScript('document.body.innerText'),
      ),
    expression.source,
  );
}
async function field(label, value) {
  const state = await inspect(popup.webContents);
  const input = state.inputs.find((input) => input.label?.startsWith(label));
  assert(input, `Input required: ${label}`);
  await fill(popup.webContents, input.index, value);
}
async function waitForVault() {
  return wait(
    async () =>
      popup.webContents.executeJavaScript(
        `Array.from(document.querySelectorAll('button,a')).some(e => (e.innerText.trim() === 'Add item' || e.getAttribute('aria-label') === 'Add item') && e.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))`,
      ),
    'visible unlocked vault',
  );
}
async function passkeyPrompt(excluded = new Set()) {
  return wait(async () => {
    for (const window of BrowserWindow.getAllWindows()) {
      if (
        excluded.has(window) ||
        window.isDestroyed() ||
        !window.webContents.getURL().includes('singleActionPopout=')
      )
        continue;
      const text = await window.webContents.executeJavaScript(
        'document.body.innerText',
      );
      if (/Choose a (login|passkey)/.test(text)) return window;
    }
  }, 'Bitwarden passkey confirmation');
}
async function result() {
  const value = await wait(async () => {
    const current = await owner.webContents.executeJavaScript(
      'window.fixtureResult',
    );
    return current?.state !== 'pending' && current;
  }, 'credential response');
  assert.equal(
    value.state,
    'success',
    `Passkey failed: ${value.name || ''} ${value.message || ''}`,
  );
  return value;
}
function validateClient(value, operation) {
  const client = JSON.parse(Buffer.from(value.client, 'base64'));
  assert.equal(client.type, `webauthn.${operation}`);
  assert.equal(client.origin, origin);
  assert.equal(
    client.challenge,
    Buffer.from(value.challenge, 'base64').toString('base64url'),
  );
  assert.equal(client.crossOrigin, false);
  const auth = Buffer.from(value.authenticatorData, 'base64');
  assert.deepEqual(
    auth.subarray(0, 32),
    crypto.createHash('sha256').update('localhost').digest(),
  );
  assert(auth[32] & 1, 'User presence required');
  assert(auth[32] & 4, 'User verification required');
}
async function acceptance() {
  phase = 'sign-in';
  await textMatches(
    /Security, prioritized|Welcome to Bitwarden|Email address|Your vault is locked|Vault loaded/,
  );
  let text = await popup.webContents.executeJavaScript(
    'document.body.innerText',
  );
  startupVaultState = /Your vault is locked/.test(text)
    ? 'locked'
    : /Vault loaded/.test(text)
      ? 'unlocked'
      : 'signed-out';
  if (sessionPhase === 'restored') {
    assert(
      !/Security, prioritized|Welcome to Bitwarden|Email address/.test(text),
      'Restart lost the signed-in account',
    );
    record(
      'restart retains the signed-in account without entering the email again',
    );
    if (startupVaultState === 'locked')
      record(
        'restart requires vault unlock while retaining the account session',
      );
  }
  if (/Security, prioritized|Welcome to Bitwarden/.test(text)) {
    // The welcome page can ignore a click while it is still starting.
    await wait(async () => {
      if (
        (
          await popup.webContents.executeJavaScript('document.body.innerText')
        ).includes('Email address')
      )
        return true;
      await click(popup.webContents, 'Log in').catch(() => {});
      return false;
    }, 'sign-in form');
  }
  text = await popup.webContents.executeJavaScript('document.body.innerText');
  if (/Email address/.test(text)) {
    await field('Email address', credentials.BITWARDEN_TEST_EMAIL);
    await click(popup.webContents, 'Continue');
    await textMatches(/Master password/);
    await field('Master password', credentials.BITWARDEN_TEST_MASTER_PASSWORD);
    await click(popup.webContents, 'Log in');
  } else if (/Your vault is locked/.test(text)) {
    await field('Master password', credentials.BITWARDEN_TEST_MASTER_PASSWORD);
    await click(popup.webContents, 'Unlock');
  }
  await wait(async () => {
    const text = await popup.webContents.executeJavaScript(
      'document.body.innerText',
    );
    return (
      /Vault loaded|Verify your identity/.test(text) &&
      !text.includes('Your vault is locked')
    );
  }, 'sign-in completion or device verification');
  if (
    (
      await popup.webContents.executeJavaScript('document.body.innerText')
    ).includes('Verify your identity')
  ) {
    const codeFile = path.join(root, 'verification-code');
    fs.writeFileSync(path.join(root, 'verification-needed'), 'pending', {
      mode: 0o600,
    });
    console.log('Waiting for the authorized test-vault verification email');
    verificationCode = await wait(
      () => {
        if (!fs.existsSync(codeFile)) return false;
        assert.equal(
          fs.statSync(codeFile).mode & 0o077,
          0,
          'Verification code must be owner-only',
        );
        const code = fs.readFileSync(codeFile, 'utf8').trim();
        return /^\d{6}$/.test(code) && code;
      },
      'test-vault email verification',
      120000,
    );
    fs.unlinkSync(codeFile);
    await field('Verification code', verificationCode);
    await click(popup.webContents, 'Continue logging in');
    await waitForVault();
    fs.unlinkSync(path.join(root, 'verification-needed'));
    record('email device verification completed');
  }
  await waitForVault();
  record('real sandbox vault sign-in');
  if (process.argv.includes('--panel')) {
    const contents = popup.webContents;
    const host = sidebarPanelsFor(owner);
    for (const width of [320, 500]) {
      host.layout(host.state().activeId, { x: 0, y: 0, width, height: 700 });
      await delay(100);
      const metrics = await contents.executeJavaScript(
        '({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})',
      );
      assert.equal(metrics.width, width);
      assert(
        metrics.scrollWidth <= width + 1,
        'The signed-in vault must fit its native viewport',
      );
    }
    host.close(host.state().activeId);
    await openPopup();
    assert.strictEqual(
      popup.webContents,
      contents,
      'Panel close/reopen must retain its signed-in document',
    );
    await waitForVault();
    record(
      'signed-in panel fits 320/500px and retains its document after close/reopen',
    );
  }
  if (sessionPhase && !process.argv.includes('--full-flow')) {
    record('restart verification preserves vendor vault unlock requirements');
    return;
  }
  phase = 'lock-unlock';
  const state = await inspect(popup.webContents);
  const account = state.buttons.find((button) =>
    button.text.startsWith('Bitwarden account '),
  );
  assert(account, 'Signed-in account control required');
  await click(popup.webContents, account.text.trim());
  await click(popup.webContents, 'Lock now');
  await openPopup();
  await textMatches(/Your vault is locked/);
  await field('Master password', credentials.BITWARDEN_TEST_MASTER_PASSWORD);
  await click(popup.webContents, 'Unlock');
  await waitForVault();
  record('vault lock and master-password unlock');
  if (
    !(
      await popup.webContents.executeJavaScript('document.body.innerText')
    ).includes('Kudium integration test login')
  ) {
    await click(popup.webContents, 'Add item');
    await click(popup.webContents, 'Login');
    await field('Item name', 'Kudium integration test login');
    await field('Username', dummy.username);
    await field('Password', dummy.password);
    await field('Website', origin);
    await click(popup.webContents, 'Save');
    await textMatches(/View login/);
  } else {
    await click(
      popup.webContents,
      'Kudium integration test login\nkudium-dummy-user',
    );
    await textMatches(/View login/);
    await click(popup.webContents, 'Edit');
    await textMatches(/Edit login/);
    await field('Website', origin);
    await click(popup.webContents, 'Save');
    await textMatches(/View login/);
  }
  phase = 'autofill';
  await click(popup.webContents, 'Back');
  // Load the test site after initial extension setup, matching normal navigation.
  await owner.loadURL(origin);
  api.selectTab(owner.webContents);
  assert.equal(
    await owner.webContents.executeJavaScript('typeof chrome.runtime'),
    'undefined',
    'Website must not receive privileged extension APIs',
  );
  await delay(1000);
  await openPopup();
  await textMatches(/Autofill suggestions/);
  if (process.argv.includes('--panel'))
    await click(popup.webContents, 'Refresh');
  const suggestions = (await inspect(popup.webContents)).buttons.find(
    (button) => button.text.startsWith('Autofill suggestions'),
  );
  if (
    suggestions &&
    (await popup.webContents.executeJavaScript(
      `Array.from(document.querySelectorAll('button')).some(e=>e.innerText.startsWith('Autofill suggestions') && e.getAttribute('aria-expanded') === 'false')`,
    ))
  )
    await click(popup.webContents, suggestions.text.trim());
  await wait(
    async () =>
      popup.webContents.executeJavaScript(
        `Array.from(document.querySelectorAll('button')).some(e => e.getAttribute('aria-label') === 'Autofill - Kudium integration test login - kudium-dummy-user' && e.checkVisibility())`,
      ),
    'matching autofill suggestion',
  );
  await click(
    popup.webContents,
    'Autofill - Kudium integration test login - kudium-dummy-user',
  );
  await wait(async () => {
    const values = await owner.webContents.executeJavaScript(
      '({username:document.querySelector("#username").value,password:document.querySelector("#password").value})',
    );
    return (
      values.username === dummy.username && values.password === dummy.password
    );
  }, 'real dummy login autofill');
  record('dummy username and password autofill');
  phase = 'passkey-create';
  const beforeCreate = new Set(BrowserWindow.getAllWindows());
  await startCredential(true);
  const create = await passkeyPrompt(beforeCreate);
  await click(
    create.webContents,
    'Passkey Item - Kudium integration test login',
  );
  const next = await wait(async () => {
    if (create.isDestroyed()) return 'done';
    if (
      (
        await create.webContents.executeJavaScript('document.body.innerText')
      ).includes('Overwrite passkey?')
    )
      return 'confirm';
    const current = await owner.webContents.executeJavaScript(
      'window.fixtureResult',
    );
    return current?.state !== 'pending' && 'done';
  }, 'passkey overwrite confirmation or result');
  if (next === 'confirm') await click(create.webContents, 'Yes');
  const registration = await result();
  validateClient(registration, 'create');
  const key = crypto.createPublicKey({
    key: Buffer.from(registration.publicKey, 'base64'),
    format: 'der',
    type: 'spki',
  });
  record('passkey saved in Bitwarden through its confirmation UI');
  await wait(() => create.isDestroyed(), 'passkey window closing after saving');
  record('Bitwarden closes its passkey window after saving');
  const beforeUse = new Set(BrowserWindow.getAllWindows());
  phase = 'passkey-sign-in';
  await startCredential(false);
  const use = await passkeyPrompt(beforeUse);
  await click(use.webContents, 'Passkey Item - Kudium integration test login');
  const assertion = await result();
  assert.equal(assertion.id, registration.id);
  validateClient(assertion, 'get');
  const signed = Buffer.concat([
    Buffer.from(assertion.authenticatorData, 'base64'),
    crypto
      .createHash('sha256')
      .update(Buffer.from(assertion.client, 'base64'))
      .digest(),
  ]);
  const signature = Buffer.from(assertion.signature, 'base64');
  assert(
    crypto.verify('sha256', signed, key, signature),
    'Actual passkey signature must verify',
  );
  const tampered = Buffer.from(signed);
  tampered[0] ^= 1;
  assert(
    !crypto.verify('sha256', tampered, key, signature),
    'Tampered assertion must fail',
  );
  record(
    'same passkey signs in with verified signature, RP, origin, challenge, presence and verification flags',
  );
  await wait(() => use.isDestroyed(), 'passkey window closing after sign-in');
  record('Bitwarden closes its passkey window after signing in');
  const beforeCancel = new Set(BrowserWindow.getAllWindows());
  phase = 'passkey-cancel';
  await startCredential(false);
  const cancel = await passkeyPrompt(beforeCancel);
  const currentWindow = await cancel.webContents.executeJavaScript(
    'chrome.windows.getCurrent()',
  );
  assert.equal(
    currentWindow.id,
    cancel.id,
    'Prompt window identity must not resolve to the workspace',
  );
  try {
    await cancel.webContents.executeJavaScript(
      `chrome.windows.remove(${cancel.id})`,
    );
  } catch (error) {
    if (!cancel.isDestroyed()) throw error;
  }
  await wait(() => cancel.isDestroyed(), 'prompt closing');
  owner.show();
  owner.focus();
  owner.webContents.focus();
  // Closing Bitwarden can fall back to the native provider. Abort the site's
  // pending request as well, matching a cancelled WebAuthn ceremony.
  await owner.webContents.executeJavaScript('window.fixtureController.abort()');
  await wait(
    async () =>
      (await owner.webContents.executeJavaScript('window.fixtureResult'))
        ?.state === 'error',
    'cancellation rejection',
  );
  assert(!owner.isDestroyed(), 'Cancel must preserve the workspace');
  assert.equal(owner.webContents.getURL(), new URL(origin).href);
  record(
    'closing the passkey prompt and aborting the ceremony preserves the workspace',
  );
  const known = new Set([
    'Uncaught (in promise) Error: Could not establish connection. Receiving end does not exist.',
    "Uncaught (in promise) Error: Duplicate script ID 'fido2-page-script-registration'",
  ]);
  const signInWarnings = new Set([
    'Error refreshing access token:  Error: Cannot refresh access token, no refresh token or api keys are stored.',
    'Uncaught (in promise) Error: Cannot refresh access token, no refresh token or api keys are stored.',
  ]);
  assert.deepEqual(
    workerErrors.filter(
      (error) =>
        !known.has(error.message) &&
        !(error.phase === 'sign-in' && signInWarnings.has(error.message)),
    ),
    [],
    'Unexpected vendor errors require investigation',
  );
  const report = {
    runtime: {
      electron: process.versions.electron,
      chromium: process.versions.chrome,
      arch: process.arch,
    },
    extension: { id, version: extension.manifest.version },
    outcome: 'passed-vault-flows',
    sessionPhase: sessionPhase || 'standalone',
    presentation: process.argv.includes('--panel')
      ? 'retained-native-panel'
      : 'popup',
    startupVaultState,
    verified,
    vendorWarnings: workerErrors,
    scope:
      'Dedicated sandbox vault on a disposable Electron profile using production adapters. No iCloud Keychain, vendor desktop pairing, real credentials, or installed-app release verified.',
    probeSha256: crypto
      .createHash('sha256')
      .update(fs.readFileSync(__filename))
      .digest('hex'),
  };
  if (sessionPhase === 'restored' && process.argv.includes('--full-flow')) {
    const initial = JSON.parse(
      fs.readFileSync(path.join(root, 'result-initial.json'), 'utf8'),
    );
    assert.equal(initial.outcome, 'passed-vault-flows');
    assert.equal(
      initial.probeSha256,
      report.probeSha256,
      'Both restart phases must use the same final fixture',
    );
    report.restart = {
      outcome: 'passed-two-process-vault-flows',
      initial,
      restored: { verified, startupVaultState },
    };
  }
  fs.writeFileSync(
    'docs/benchmarks/bitwarden-vault.json',
    JSON.stringify(report, null, 2) + '\n',
  );
  if (sessionPhase)
    fs.writeFileSync(
      path.join(root, `result-${sessionPhase}.json`),
      JSON.stringify(report, null, 2) + '\n',
      { mode: 0o600 },
    );
  console.log(
    'PASS: real Bitwarden sign-in, unlock, autofill, passkey registration, signed assertion and cancellation',
  );
}
function cleanup() {
  BrowserWindow.getAllWindows().forEach((w) => w.destroy());
  target?.extensions.removeExtension(id);
  server.closeAllConnections();
  server.close();
  clearTimeout(timeout);
  if (!sessionPhase)
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
app
  .whenReady()
  .then(async () => {
    target = session.fromPartition('persist:bitwarden-vault');
    target.extensions.on('extension-loaded', (_event, extension) => {
      if (extension.id === id) console.log('Extension lifecycle: loaded');
    });
    target.extensions.on('extension-unloaded', (_event, extension) => {
      if (extension.id === id) console.log('Extension lifecycle: unloaded');
    });
    target.serviceWorkers.on('console-message', (_event, details) => {
      if (details.level >= 3)
        workerErrors.push({ phase, message: redact(details.message) });
    });
    require('../../src/main/sharedExtensionStorage.ts').configureSharedExtensionStorageSession(target);
    api = new ElectronChromeExtensions({
      session: target,
      createTab: async (details) => {
        const window = new BrowserWindow({
          show: false,
          webPreferences: {
            session: target,
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
          },
        });
        await window.loadURL(details.url || 'about:blank');
        return [window.webContents, window];
      },
    });
    attachExtensionSidePanels(api, 'bitwarden-vault-fixture');
    attachExtensionBrowserAPIs(api);
    require('../../src/main/sharedExtensionStorage.ts').attachSharedExtensionStorage(api, () => 'shared');
    const packageRoot = path.join(root, 'packages', id);
    const retained =
      fs.existsSync(packageRoot) &&
      fs
        .readdirSync(packageRoot)
        .find(
          (name) =>
            /^\d+(?:\.\d+){1,3}_0$/.test(name) &&
            fs.existsSync(path.join(packageRoot, name, 'manifest.json')),
        );
    const dir = retained
      ? path.join(packageRoot, retained)
      : await downloadExtension(id, path.join(root, 'packages'));
    extension = await target.extensions.loadExtension(dir);
    assert.equal(extension.id, id);
    const portFile = path.join(root, 'fixture-port');
    const savedPort = fs.existsSync(portFile)
      ? Number(fs.readFileSync(portFile, 'utf8'))
      : 0;
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(savedPort, '127.0.0.1', resolve);
    });
    fs.writeFileSync(portFile, String(server.address().port), { mode: 0o600 });
    origin = `http://localhost:${server.address().port}`;
    owner = new BrowserWindow({
      show: true,
      width: 760,
      height: 800,
      webPreferences: {
        session: target,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });
    if (process.argv.includes('--panel')) {
      registerSidebarPanelWindow(owner);
      setSidebarPanelSession(owner, target);
    }
    api.addTab(owner.webContents, owner);
    await owner.loadURL('about:blank');
    await openPopup();
    if (process.argv.includes('--panel-only')) {
      await textMatches(/Security, prioritized|Welcome to Bitwarden|Email address/);
      if (
        /Security, prioritized|Welcome to Bitwarden/.test(
          await popup.webContents.executeJavaScript('document.body.innerText'),
        )
      )
        await click(popup.webContents, 'Log in');
      await textMatches(/Email address/);
      const evidence = process.env.KUDIUM_BITWARDEN_PANEL_EVIDENCE;
      if (evidence) fs.mkdirSync(evidence, { recursive: true });
      const host = sidebarPanelsFor(owner);
      const contents = popup.webContents;
      await field('Email address', 'fixture@example.invalid');
      for (const width of [320, 500]) {
        host.layout(host.state().activeId, { x: 0, y: 0, width, height: 700 });
        await delay(100);
        const metrics = await contents.executeJavaScript(
          '({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})',
        );
        assert.equal(metrics.width, width);
        assert(
          metrics.scrollWidth <= width + 1,
          'The vendor panel must fit its native viewport',
        );
        if (evidence)
          fs.writeFileSync(
            path.join(evidence, `panel-${width}.png`),
            (await contents.capturePage()).toPNG(),
          );
      }
      host.close(host.state().activeId);
      await openPopup();
      assert.strictEqual(
        popup.webContents,
        contents,
        'Closing must retain the same panel document',
      );
      assert.equal(
        await contents.executeJavaScript(
          'document.querySelector("input[type=email]").value',
        ),
        'fixture@example.invalid',
      );
      console.log(
        'PASS: actual Bitwarden panel, native Log in click, 320/500px layout and retained input after close/reopen',
      );
      cleanup();
      app.quit();
      return;
    }
    assert.equal(
      await owner.webContents.executeJavaScript('typeof chrome.runtime'),
      'undefined',
    );
    await acceptance();
    cleanup();
    app.quit();
  })
  .catch(async (error) => {
    console.error(redact(error.message));
    console.error(
      JSON.stringify(
        workerErrors.map((error) => ({
          phase: error.phase,
          message: redact(error.message),
        })),
      ),
    );
    if (popup && !popup.isDestroyed()) {
      try {
        console.error(
          redact(
            (
              await popup.webContents.executeJavaScript(
                'document.body.innerText',
              )
            ).slice(0, 1000),
          ),
        );
      } catch {}
    }
    if (popup && !popup.isDestroyed()) {
      try {
        fs.writeFileSync(
          path.join(root, 'failure.png'),
          (await popup.webContents.capturePage()).toPNG(),
          { mode: 0o600 },
        );
        console.error(
          redact(
            JSON.stringify(
              await popup.webContents.executeJavaScript(
                `(async()=>({route:location.hash,buttons:Array.from(document.querySelectorAll('button')).filter(e=>e.checkVisibility()).map(e=>({text:e.innerText,label:e.getAttribute('aria-label'),disabled:e.disabled})),passwordEntered:!!document.querySelector('input[type=password]')?.value,tabs:await chrome.tabs.query({active:true,currentWindow:true})}))()`,
              ),
            ),
          ),
        );
      } catch {}
    }
    console.error(`Disposable profile retained for diagnosis: ${root}`);
    app.exit(1);
  });
