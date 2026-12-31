// Exercise the production settings renderer and lock preload in a disposable profile.
const {
  app,
  BrowserWindow,
  WebContentsView,
  ipcMain,
  nativeTheme,
  powerMonitor,
  systemPreferences,
} = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-lock-test-'));
const out = process.env.KUDIUMBROWSER_SMOKE_OUTPUT;
app.setPath('userData', root);
const preload = path.resolve('release/app/dist/main/preload.js');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (fn, label) => {
  for (let count = 0; count < 180; count++) {
    if (await fn()) return;
    await wait(45);
  }
  throw new Error('Timed out at ' + label);
};
function cover(win) {
  return win.contentView.children
    .at(-1)
    ?.children.find(
      (child) =>
        child instanceof WebContentsView &&
        !child.webContents.isDestroyed() &&
        child.webContents.getURL().startsWith('data:text/html;charset=utf-8,'),
    );
}
async function capture(win, name) {
  if (!out) return;
  await wait(200);
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(
    path.join(out, name + '.png'),
    (await win.webContents.capturePage()).toPNG(),
  );
}
const idleCheck = process.argv.includes('--idle');
const guard = setTimeout(
  () => {
    console.error('Browser lock test timed out');
    app.exit(1);
  },
  idleCheck ? 100000 : 55000,
);
function bundle(source, name, external = []) {
  require('esbuild').buildSync({
    ...(name === 'lock'
      ? {
          stdin: {
            contents:
              "export * from './src/main/browserLock'; export * from './src/main/browserWindowLayers';",
            resolveDir: process.cwd(),
          },
        }
      : { entryPoints: [source] }),
    platform: 'node',
    bundle: true,
    external: ['electron', ...external],
    outfile: path.join(root, name + '.cjs'),
  });
  return require(path.join(root, name + '.cjs'));
}
app
  .whenReady()
  .then(async () => {
    fs.writeFileSync(
      path.join(root, 'extensions.js'),
      'exports.configureExtensionToolbar=()=>{};exports.extensionCatalog=()=>[];exports.installedExtensionOrigins=()=>[];exports.getExtensionProfiles=()=>[];',
    );
    fs.writeFileSync(
      path.join(root, 'dialogs.js'),
      'exports.showBrowserDialog=async()=>({response:0});',
    );
    const prefs = bundle('src/main/preferences.ts', 'prefs', [
      './extensions',
      './dialogs',
    ]);
    const lock = bundle('src/main/browserLock.ts', 'lock');
    // Simulate availability and cancellation. Never invoke real biometric UI.
    let prompts = 0;
    systemPreferences.canPromptTouchID = () => true;
    systemPreferences.promptTouchID = async () => {
      prompts++;
      throw new Error('Cancelled');
    };
    if (idleCheck || process.argv.includes('--startup')) {
      const { BrowserLockService } = bundle(
        'src/main/browserLockService.ts',
        'service',
      );
      const protection = new BrowserLockService(
        path.join(root, 'browser-lock.json'),
        { available: () => false, prompt: async () => {} },
        () => {},
      );
      await protection.request(
        {
          action: 'save',
          passcode: '',
          next: 'fixture',
          idleMinutes: idleCheck ? 1 : 0,
          allowAI: false,
          touchID: false,
        },
        () => true,
      );
      lock.registerBrowserLock(
        () => false,
        () => {},
        preload,
      );
      const startup = new BrowserWindow({ show: false });
      lock.registerLockWorkspace(startup);
      await startup.loadURL('data:text/html,Private workspace');
      startup.show();
      await until(
        () => startup.isVisible() && !!cover(startup),
        'startup lock',
      );
      assert.equal(BrowserWindow.getAllWindows().length, 1);
      const gate = cover(startup);
      await until(
        () =>
          gate.webContents.executeJavaScript(
            "!document.querySelector('input').disabled",
          ),
        'startup input',
      );
      assert(
        await gate.webContents.executeJavaScript(
          "document.getElementById('touch').hidden",
        ),
      );
      if (!idleCheck) await capture(gate, 'startup');
      await gate.webContents.executeJavaScript(
        "document.querySelector('input').value='fixture';document.querySelector('form').requestSubmit();undefined",
      );
      await until(
        () =>
          (!gate.webContents || gate.webContents.isDestroyed()) &&
          startup.isVisible(),
        'startup restore',
      );
      if (process.platform === 'darwin') assert(startup.isFocusable());
      assert.equal(prompts, 0, 'No automatic prompt when Touch ID is disabled');
      if (idleCheck) {
        // Use a real minute to check native input wiring and actual timer delivery.
        await wait(7000);
        startup.webContents.sendInputEvent({
          type: 'mouseMove',
          x: 75,
          y: 60,
          movementX: 5,
        });
        const lastInput = Date.now();
        await wait(14000);
        // A window changing under a stationary pointer must not count.
        startup.webContents.sendInputEvent({
          type: 'mouseMove',
          x: 125,
          y: 100,
          globalX: 260,
          globalY: 220,
        });
        await wait(42000);
        assert(!cover(startup), 'Pointer activity should extend the deadline');
        await until(() => !!cover(startup), 'One minute of inactivity');
        console.log(
          'PASS: Idle lock after input in',
          Date.now() - lastInput,
          'ms',
        );
      }
      console.log(
        'PASS: startup protection without Touch ID and first workspace restore',
      );
      clearTimeout(guard);
      app.exit(0);
      return;
    }
    const win = new BrowserWindow({
      width: 1080,
      height: 780,
      webPreferences: { preload, sandbox: true, contextIsolation: true },
    });
    const other = new BrowserWindow({
      webPreferences: { preload, partition: 'test-private' },
    });
    await other.loadURL('data:text/html,Other');
    const trusted = (wc) => wc === win.webContents;
    let revoked = 0;
    lock.registerBrowserLock(trusted, () => revoked++, preload);
    lock.registerLockWorkspace(other);
    other.setSize(1080, 780);
    prefs.registerPreferences(() => {}, trusted, trusted);
    ipcMain.handle('browser-storage-ready', () => ({
      available: true,
      needsRecovery: false,
    }));
    ipcMain.handle('password-manager', () => []);
    const run = (code) => win.webContents.executeJavaScript(code);
    const base = "document.querySelector('.browser-lock-settings')";
    const button = (label) =>
      `[...${base}.querySelectorAll('button')].find(b=>b.textContent==='${label}')`;
    const click = async (label) => {
      await until(
        () => run(`!!${button(label)} && !${button(label)}.disabled`),
        label,
      );
      await run(`${button(label)}.click();undefined`);
      await wait(90);
    };
    const fill = (name, value) =>
      run(
        `(()=>{const field=${base}.querySelector('input[name="${name}"]');field.value='${value}';field.dispatchEvent(new Event('input',{bubbles:true}))})()`,
      );
    nativeTheme.themeSource = 'light';
    await win.loadFile(path.resolve('release/app/dist/renderer/index.html'), {
      query: { view: 'settings' },
      hash: 'privacy',
    });
    await until(() => run(`!!${base} && !!${button('Set up')}`), 'settings');
    await assert.rejects(
      other.webContents.executeJavaScript(
        "window.electron.browserLock.request({action:'save',next:'fixture',touchID:false,allowAI:true})",
      ),
    );
    await run(
      "localStorage.setItem('kudiumbrowser-appearance','light');window.dispatchEvent(new Event('kudiumbrowser-appearance-change'));undefined",
    );
    await wait(120);
    const hover = async (window, selector) => {
      const at = await window.webContents.executeJavaScript(
        `(()=>{const b=(${selector}).getBoundingClientRect();return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}})()`,
      );
      window.webContents.sendInputEvent({ type: 'mouseMove', ...at });
      await wait(120);
    };
    await hover(win, button('Set up'));
    await capture(win, 'settings');
    await click('Set up');
    await run(
      `${base}.querySelector('[aria-label="Unlock with Touch ID"]').click();${base}.querySelector('input').focus();undefined`,
    );
    await capture(win, 'setupFocus');
    const choose = async (title, label) => {
      const field = `${base}.querySelector('button[aria-label="${title}"]')`;
      await run(
        `${field}.focus();${field}.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));undefined`,
      );
      await until(
        () => run("!!document.querySelector('[role=option]')"),
        'delay menu',
      );
      await run(
        `[...document.querySelectorAll('[role=option]')].find(node=>node.textContent==='${label}').focus();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));undefined`,
      );
      await until(() => run("!document.querySelector('[role=option]')"), label);
    };
    await choose('After browser inactivity', 'Custom…');
    await fill('idleMinutes', '17');
    const system = 'When your computer locks or sleeps';
    await choose(system, '2 hours');
    await capture(win, 'timing');
    await fill('next', 'fixture');
    await fill('repeat', 'different');
    await click('Enable lock');
    assert.match(await run(`${base}.textContent`), /do not match/);
    await capture(win, 'setup');
    win.setSize(480, 780);
    await run(
      "localStorage.setItem('kudiumbrowser-appearance','dark');window.dispatchEvent(new Event('kudiumbrowser-appearance-change'));undefined",
    );
    await wait(250);
    assert(
      await run(
        `document.documentElement.scrollWidth<=innerWidth && ${base}.scrollWidth<=${base}.clientWidth+1`,
      ),
    );
    await capture(win, 'narrow');
    await run(
      `${base}.querySelector('input[name=idleMinutes]').scrollIntoView({block:'center'});undefined`,
    );
    await capture(win, 'narrowTiming');
    await run(
      `${button('Enable lock')}.scrollIntoView({block:'center'});undefined`,
    );
    await capture(win, 'narrowBottom');
    await fill('repeat', 'fixture');
    await click('Enable lock');
    nativeTheme.themeSource = 'light';
    await until(
      () =>
        run(
          `${base}.textContent.includes('17 minutes') && ${base}.textContent.includes('2 hours')`,
        ),
      'Saved delays',
    );
    powerMonitor.emit('lock-screen');
    powerMonitor.emit('unlock-screen');
    assert.equal(revoked, 0);
    await click('Lock now');
    const screen = () => cover(other);
    await until(() => !!screen(), 'gate');
    assert.equal(BrowserWindow.getAllWindows().length, 2);
    const gate = screen();
    const exec = (code) => gate.webContents.executeJavaScript(code);
    await until(
      () => exec("!document.querySelector('input').disabled"),
      'lock input',
    );
    assert.equal(await exec('typeof window.electron'), 'undefined');
    assert(!win.isVisible() && other.isVisible());
    other.focus();
    const clickCover = async (view, selector) => {
      const point = selector
        ? await view.webContents.executeJavaScript(
            `(()=>{const box=document.querySelector('${selector}').getBoundingClientRect();return {x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)}})()`,
          )
        : { x: 12, y: 70 };
      for (const type of ['mouseDown', 'mouseUp'])
        view.webContents.sendInputEvent({
          type,
          ...point,
          button: 'left',
          clickCount: 1,
        });
      await wait(100);
    };
    if (process.platform === 'darwin') {
      await clickCover(gate, 'input');
      await hover(gate, "document.querySelector('h1')");
      assert.equal(
        prompts,
        0,
        'Lock, focus, hover and passcode entry stay quiet',
      );
      await clickCover(gate);
      await until(() => prompts === 1, 'Touch ID on background click');
      await until(
        () =>
          exec(
            "document.querySelector('#feedback').textContent.includes('cancelled') && !document.querySelector('input').disabled",
          ),
        'cancellation restores passcode',
      );
      await exec(
        "document.querySelector('input').dispatchEvent(new Event('input'));undefined",
      );
    }
    const tab = new WebContentsView();
    lock.attachWorkspaceView(other, tab);
    lock.attachWorkspaceView(other, tab);
    assert.equal(screen(), gate);
    const extra = new BrowserWindow({ show: true });
    if (process.platform === 'darwin') assert(!extra.isFocusable());
    await until(() => !extra.isVisible(), 'Auxiliary windows stay concealed');
    const late = new BrowserWindow({ show: false });
    lock.registerLockWorkspace(late);
    late.show();
    await until(() => !!cover(late), 'New workspace is also covered');
    const original = cover(late).webContents;
    const backing = late.contentView.children.at(-1);
    original.close();
    await until(() => original.isDestroyed(), 'lock renderer closes');
    assert.equal(late.contentView.children.at(-1), backing);
    await until(
      () => !!cover(late) && cover(late).webContents !== original,
      'recover lock renderer',
    );
    late.destroy();
    assert.equal(revoked, 1);
    other.focus();
    await until(() => gate.webContents.isFocused(), 'focus lock surface');
    await exec("document.querySelector('input').focus();undefined");
    await hover(gate, "document.querySelector('#unlock')");
    await capture(gate, 'gate');
    if (process.platform === 'darwin') {
      assert.equal(
        prompts,
        1,
        'Refocus and additional windows must not prompt again',
      );
      await exec("document.getElementById('touch').click();undefined");
      await until(
        () =>
          exec(
            "document.getElementById('feedback').textContent.includes('cancelled')",
          ),
        'Touch ID cancellation',
      );
      assert(!win.isVisible());
    }
    nativeTheme.themeSource = 'dark';
    await hover(gate, "document.querySelector('#touch')");
    await capture(gate, 'dark');
    await exec(
      "document.querySelector('input').dispatchEvent(new Event('input'));undefined",
    );
    await capture(gate, 'darkReady');
    other.setSize(320, 420);
    await until(() => exec('innerWidth<=320 && innerHeight<=420'), 'resize');
    assert.equal(gate.getBounds().height, other.contentView.getBounds().height);
    const attempt = (view, value) =>
      view.webContents.executeJavaScript(
        `document.querySelector('input').value='${value}';document.querySelector('form').requestSubmit();undefined`,
      );
    await attempt(gate, 'invalid');
    await capture(gate, 'pending');
    await until(
      () =>
        exec(
          "document.querySelector('[role=alert]').textContent.includes('Incorrect')",
        ),
      'wrong passcode',
    );
    assert(!win.isVisible());
    await capture(gate, 'error');
    const revealed = exec(`new Promise(resolve => {
      const observer = new MutationObserver(() => {
        if (!document.body.classList.contains('revealing')) return;
        observer.disconnect();
        resolve(document.querySelector('form').inert && !document.querySelector('input').value);
      });
      observer.observe(document.body, {attributes:true});
    })`);
    await exec(
      "document.querySelector('input').value='fixture';document.querySelector('#unlock').click();undefined",
    );
    assert(
      await revealed,
      'clear and fade the cover after successful authentication',
    );
    await until(
      () =>
        (!gate.webContents || gate.webContents.isDestroyed()) &&
        win.isVisible() &&
        other.isVisible(),
      'restored',
    );
    assert.equal(other.contentView.children.at(-1), tab);
    assert.equal(
      await other.webContents.executeJavaScript('document.body.innerText'),
      'Other',
    );
    tab.webContents.close();
    extra.destroy();
    await click('Manage');
    await fill('current', 'fixture');
    await run(
      `${base}.querySelector('[aria-label="Allow AI while locked"]').click();undefined`,
    );
    await choose(system, 'Immediately');
    await click('Save changes');
    await until(
      () => run(`${base}.textContent.includes('locked is on')`),
      'AI setting',
    );
    powerMonitor.emit('lock-screen');
    await until(() => !!screen(), 'system lock');
    const second = screen();
    await until(
      () =>
        second.webContents.executeJavaScript(
          "!document.querySelector('input').disabled",
        ),
      'second lock',
    );
    other.focus();
    await capture(second, 'allowed');
    if (process.platform === 'darwin') {
      assert.equal(prompts, 2, 'No prompt while the computer is locked');
      let approve;
      systemPreferences.promptTouchID = () =>
        new Promise((resolve) => {
          prompts++;
          approve = resolve;
        });
      powerMonitor.emit('suspend');
      powerMonitor.emit('resume');
      assert.equal(prompts, 2, 'Screen is still locked after wake');
      powerMonitor.emit('unlock-screen');
      await wait(180);
      assert.equal(prompts, 2, 'Unlocking the computer does not prompt');
      await clickCover(second, '.seal');
      await until(() => prompts === 3, 'Touch ID on icon click');
      await clickCover(second);
      assert.equal(prompts, 3, 'A pending prompt cannot be duplicated');
      await capture(second, 'biometric');
      assert(
        await second.webContents.executeJavaScript(
          "document.querySelector('input').disabled",
        ),
      );
      approve();
    } else {
      powerMonitor.emit('unlock-screen');
      await attempt(second, 'fixture');
    }
    await until(
      () => !second.webContents || second.webContents.isDestroyed(),
      'unlock',
    );
    await click('Manage');
    await click('Turn off…');
    await fill('current', 'fixture');
    await capture(win, 'disable');
    await click('Turn off lock');
    await until(() => run(`!!${button('Set up')}`), 'disabled');
    assert(!fs.existsSync(path.join(root, 'browser-lock.json')));
    clearTimeout(guard);
    console.log(
      'PASS: Browser lock settings, privacy, window coverage, unlock, AI policy, OS lock and disable',
    );
    return app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
app.once('will-quit', () => fs.rmSync(root, { recursive: true, force: true }));
