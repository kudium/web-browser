// Only extension package files are used. All storage belongs to a fresh temporary profile.
const { app, session, BrowserWindow } = require('electron');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
const restart = process.argv.includes('--restart');
const setup = process.argv.includes('--setup');
const fixture = process.env.KUDIUM_WALLET_FIXTURE;
if (restart || setup) {
  assert(
    fixture &&
      /^kudium-wallet-restart-[a-zA-Z0-9]{6}$/.test(path.basename(fixture)),
  );
  assert.equal(
    path.dirname(fs.realpathSync(fixture)),
    fs.realpathSync(os.tmpdir()),
  );
  if (setup) fs.mkdirSync(path.join(fixture, 'profile'));
  assert.equal(
    fs.realpathSync(path.join(fixture, 'profile')),
    path.join(fs.realpathSync(fixture), 'profile'),
  );
}
const root =
  restart || setup
    ? path.join(fixture, 'profile')
    : fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-wallet-check-'));
app.setPath('userData', root);
app.setPath('sessionData', root);
const id = 'egjidjbpglichdcondbcbdnbeeppgdph';
const origin = 'chrome-extension://' + id + '/';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const bundle = path.join(root, 'extensions.cjs');
require('esbuild').buildSync({
  stdin: {
    contents:
      "export * from './extensions'; export {registerPasskeySession} from './passkeys'; export {registerSidebarPanelWindow, sidebarPanelsFor} from './sidebarPanels';",
    resolveDir: path.resolve('src/main'),
    loader: 'ts',
  },
  bundle: true,
  platform: 'node',
  external: [
    'electron',
    'electron-chrome-extensions',
    'electron-chrome-web-store',
  ],
  outfile: bundle,
});
process.env.NODE_PATH = path.resolve('node_modules');
require('module').Module._initPaths();
app.on('window-all-closed', () => {});
function finish(code) {
  if ((restart || setup) && !code) return app.quit();
  if (restart || setup) return app.exit(code);
  for (const win of BrowserWindow.getAllWindows()) win.destroy();
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 });
  app.exit(code);
}
setTimeout(() => finish(1), 220000).unref();
app
  .whenReady()
  .then(async () => {
    if (process.argv.includes('--require-extension-webauthn')) {
      assert.equal(
        app.isExtensionWebAuthnSupported?.(),
        true,
        'This check requires a patched extension WebAuthn runtime',
      );
    }
    const extensions = require(bundle);
    // Reopen the very same installed package and profile, even if the store
    // updates between launches. A second download would overwrite the fixture.
    const catalog = path.join(root, 'extensions.json');
    const saved = restart && JSON.parse(fs.readFileSync(catalog, 'utf8'));
    if (restart) assert.equal(saved[0]?.id, id);
    const dir = restart
      ? saved[0].path
      : process.argv.find((arg) => arg.includes('/Extensions/' + id + '/')) ||
        (await require('electron-chrome-web-store').downloadExtension(
          id,
          path.join(root, 'Extensions'),
        ));
    const manifest = JSON.parse(
      fs.readFileSync(path.join(dir, 'manifest.json')),
    );
    console.log('Version', manifest.version);
    if (!restart)
      fs.writeFileSync(
        catalog,
        JSON.stringify([
          {
            id,
            name: 'Trust Wallet',
            path: dir,
            enabled: true,
            scope: 'all',
            profiles: [],
            excluded: [],
          },
        ]),
      );
    const owner = new BrowserWindow({ show: false });
    const target = session.fromPartition('persist:disposable-wallet');
    extensions.registerPasskeySession(target);
    extensions.registerSidebarPanelWindow(owner);
    extensions.sidebarPanelsFor(owner).setSession(target);
    await owner.loadURL('data:text/html,Disposable');
    const windows = [];
    async function open(url) {
      assert(url.startsWith(origin));
      const win = new BrowserWindow({
        show: false,
        width: 900,
        height: 820,
        webPreferences: {
          session: target,
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: false,
        },
      });
      windows.push(win);

      await win.loadURL(url);
      return [win.webContents, owner];
    }
    await extensions.applyExtensions(target, 'fixture', 'Fixture', owner, {
      createTab: ({ url }) => open(url),
    });
    assert(target.extensions.getExtension(id));
    const [initial] = await open(origin + manifest.action.default_popup);
    await wait(1800);
    const password =
      process.env.KUDIUM_FIXTURE_PASSWORD ||
      require('crypto').randomBytes(18).toString('hex') + 'T!9x';
    const run = (w, s) => w.webContents.executeJavaScript(s, true);
    async function until(fn, label) {
      for (let n = 0; n < 120; n++) {
        if (await fn()) return;
        await wait(150);
      }
      throw Error('Stopped at ' + label);
    }
    const find = (label) =>
      `[...document.querySelectorAll('button,a,[role=button]')].find(b=>b.innerText.trim()===${JSON.stringify(label)}&&!b.disabled)`;
    const has = (win, label) => run(win, `!!(${find(label)})`);
    const click = async (win, label) => {
      await until(() => has(win, label), label);
      await run(win, find(label) + '.click()');
      await wait(350);
    };
    const check = (win) =>
      run(
        win,
        `document.querySelectorAll('input[type=checkbox]').forEach(e=>{if(!e.checked&&!e.disabled)e.click()})`,
      );
    const pass = (win) =>
      run(
        win,
        `document.querySelectorAll('input[type=password]').forEach(e=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(password)});e.dispatchEvent(new Event('input',{bubbles:true}))})`,
      );
    const overview = (web) =>
      web.executeJavaScript(
        "!!document.querySelector('[data-testid=wallet-header-settings-button]')",
      );
    let page;
    if (restart) {
      page = initial;
      await until(
        () =>
          page.executeJavaScript(
            "!!document.querySelector('input[type=password]')",
          ),
        'locked after restart',
      );
      console.log('Step locked after process restart');
    } else {
      await until(
        () =>
          windows.find(
            (w) =>
              !w.isDestroyed() &&
              w.webContents.getURL().startsWith(origin + 'home.html'),
          ),
        'onboarding',
      );
      const home = windows.find(
        (w) =>
          !w.isDestroyed() &&
          w.webContents.getURL().startsWith(origin + 'home.html'),
      );
      await until(
        () =>
          run(home, "document.querySelectorAll('input[type=checkbox]').length"),
        'terms',
      );
      await check(home);
      await click(home, 'Create new wallet');
      // Probe the actual runtime's origin validation with a virtual authenticator,
      // never the system keychain or any existing wallet credential.
      const debug = home.webContents.debugger;
      debug.attach('1.3');
      try {
        await debug.sendCommand('WebAuthn.enable');
        await debug.sendCommand('WebAuthn.addVirtualAuthenticator', {
          options: {
            protocol: 'ctap2',
            transport: 'internal',
            hasResidentKey: true,
            hasUserVerification: true,
            isUserVerified: true,
            automaticPresenceSimulation: true,
          },
        });
        const capability = await run(
          home,
          `(async()=>{
      const available=await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
      try {
        const created=await navigator.credentials.create({publicKey:{challenge:crypto.getRandomValues(new Uint8Array(32)),
          rp:{id:location.hostname,name:'Test only'},user:{id:new Uint8Array([1]),name:'Fixture',displayName:'Fixture'},
          authenticatorSelection:{requireResidentKey:true,userVerification:'preferred'},
          pubKeyCredParams:[{type:'public-key',alg:-7}],timeout:3000}});
        const assertion=await navigator.credentials.get({publicKey:{
          challenge:crypto.getRandomValues(new Uint8Array(32)),userVerification:'required',
          allowCredentials:[{type:'public-key',id:created.rawId}],timeout:3000}});
        return {available,registration:'ok',matched:created.id===assertion.id};
      } catch (err) {return {available,registration:err.name};}
    })()`,
        );
        console.log('Step extension WebAuthn', capability);
        if (app.isExtensionWebAuthnSupported?.() === true) {
          assert.deepEqual(capability, {
            available: true,
            registration: 'ok',
            matched: true,
          });
        } else if (process.platform === 'darwin') {
          assert.equal(capability.registration, 'SecurityError');
          assert.equal(
            capability.available,
            false,
            'Do not offer an unsupported platform authenticator',
          );
          assert.equal(
            await run(
              home,
              'PublicKeyCredential.getClientCapabilities().then(c=>c.passkeyPlatformAuthenticator)',
            ),
            false,
          );
        }
      } finally {
        await debug.sendCommand('WebAuthn.disable');
        debug.detach();
      }
      await click(home, 'Password');
      await pass(home);
      await click(home, 'Continue');
      await click(home, 'Show');
      await check(home);
      await click(home, 'Proceed');
      await until(() => has(home, 'Open my wallet'), 'open');
      await wait(650);
      const point = await run(
        home,
        `(()=>{const r=${find('Open my wallet')}.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`,
      );
      for (const type of ['mouseDown', 'mouseUp'])
        home.webContents.sendInputEvent({
          type,
          ...point,
          button: 'left',
          clickCount: 1,
        });
      await wait(1400);
      const host = extensions.sidebarPanelsFor(owner);
      const active = host.state().activeId;
      console.log('Step onboarding, panel active', !!active);
      assert(
        active,
        'Real input from the extension tab must open its side panel',
      );
      if (active) host.layout(active, { x: 0, y: 0, width: 420, height: 600 });
      const [popup] = await open(origin + 'popup.html');
      await until(() => overview(popup), 'wallet overview');
      await wait(900);
      assert.equal(
        await popup.executeJavaScript(
          "document.body.innerText.includes('Chrome is blocking')",
        ),
        false,
      );
      console.log('Step popup rendered and site access recognized');
      const panel =
        active && host.laneFor(active).entries.get(active).view?.webContents;
      if (panel) await until(() => overview(panel), 'side panel overview');
      // Simulate dismissing the toolbar action before continuing in the retained panel.
      popup.close();
      const normal = new BrowserWindow({
        show: false,
        webPreferences: { session: target, sandbox: true },
      });
      await normal.loadURL('about:blank');
      const api = extensions.getExtensionProfile('fixture').api;
      api.addTab(normal.webContents, owner);
      api.selectTab(normal.webContents);
      if (!home.isDestroyed()) home.destroy();
      page = panel;
    }
    await wait(1000);
    const view = { webContents: page };
    const lock = async () => {
      await page.executeJavaScript(
        "document.querySelector('[data-testid=wallet-header-settings-button]').click()",
      );
      await wait(700);
      await page.executeJavaScript(
        `[...document.querySelectorAll('*')].find(b=>b.childElementCount===0&&b.innerText?.trim()==='Lock').click()`,
      );
      await until(
        () =>
          page.executeJavaScript(
            "!!document.querySelector('input[type=password]')",
          ),
        'lock',
      );
    };
    if (!restart) {
      await lock();
      console.log('Step lock');
      page.reload();
      await wait(1100);
      await until(
        () =>
          page.executeJavaScript(
            "!!document.querySelector('input[type=password]')",
          ),
        'locked reload',
      );
    }
    await pass(view);
    await click(view, 'Unlock');
    await until(
      () =>
        page.executeJavaScript(
          "!!document.querySelector('[data-testid=wallet-header-settings-button],[data-testid=settings-app-preferences-row]')",
        ),
      'unlock using generated password',
    );
    if (!(await overview(page)))
      await page.executeJavaScript(
        "document.querySelector('[data-testid=navigation-item-home]').click()",
      );
    await until(() => overview(page), 'wallet overview after unlock');
    console.log('Step unlock');
    await wait(1600);
    await lock();
    if (setup) {
      target.flushStorageData();
      await wait(1200);
      console.log('Step exit with locked wallet');
      return finish(0);
    }
    await click(view, 'Reset wallet');
    await wait(1500);
    await click(view, 'I understand, continue');
    // Trust Wallet can reload the existing extension page or create another
    // one. The success criterion is a real, usable fresh onboarding screen.
    const onboarding = async () => {
      for (const win of [...windows].reverse()) {
        if (
          win.isDestroyed() ||
          win.webContents.isDestroyed() ||
          !win.webContents.getURL().startsWith(origin) ||
          win.webContents.isLoadingMainFrame()
        )
          continue;
        try {
          if (
            await run(
              win,
              "document.body.innerText.includes('Create new wallet') && !!document.querySelector('input[type=checkbox]')",
            )
          )
            return true;
        } catch {
          // The extension may unload this document during the reset.
        }
      }
      return false;
    };
    let automatic = false;
    for (let i = 0; i < 120 && !automatic; i++) {
      automatic = await onboarding();
      if (!automatic) await wait(150);
    }
    if (!automatic) {
      // Never repeat the destructive action. Test the vendor's documented
      // reopen path separately and keep the missing auto-open visible.
      console.log('WARN: wallet required reopening after reset');
      await open(origin + manifest.action.default_popup);
      await until(onboarding, 'fresh onboarding after reopening');
    }
    console.log('Step verified fresh onboarding');
    console.log(
      'PASS: disposable wallet setup, popup, lock, reload, unlock, reset and reopen',
    );
    finish(0);
  })
  .catch((e) => {
    console.error('FAIL', e.message, e.stack?.split('\n').slice(1, 3));
    finish(1);
  });
