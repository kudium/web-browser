// Real full-document and SPA navigation using the production isolated Autofill
// and main-process lifecycle watcher. No vault, saved credentials or accounts.
const { app, BrowserWindow, ipcMain, nativeTheme } = require('electron');
const esbuild = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const assert = require('node:assert/strict');
const root = fs.mkdtempSync(
  path.join(os.tmpdir(), 'kudium-autofill-navigation-'),
);
const evidence = process.env.KUDIUM_AUTOFILL_NAVIGATION_EVIDENCE || root;
fs.mkdirSync(evidence, { recursive: true });
app.setPath('userData', path.join(root, 'profile'));
const project = path.resolve(__dirname, '../..');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const server = http.createServer((request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end(
    '<!doctype html><style>:root{color-scheme:light dark}body{font:15px system-ui;margin:24px}input{box-sizing:border-box;width:calc(100vw - 48px);height:40px;font:inherit;padding:8px}label{display:block;margin-bottom:8px}</style><label>' +
      (request.url.includes('two') ? 'Password' : 'Email') +
      '</label><input autofocus type="' +
      (request.url.includes('two') ? 'password' : 'email') +
      '"><script>document.querySelector("input").focus()</script>',
  );
});
const initial = new Set();
const allowed = (page) => !page.getURL().includes('/blocked');
ipcMain.handle('personal-data-autofill-enabled', async (event) => {
  if (!initial.has(event.sender.id)) {
    initial.add(event.sender.id);
    await pause(180);
    return false; // Reproduce an old startup denial arriving after dom-ready.
  }
  return allowed(event.sender);
});
ipcMain.handle('personal-data-autofill-focus', () => ({
  onFocus: true,
  nativeAutofill: true,
}));
for (const channel of [
  'personal-data-autofill-position',
  'personal-data-autofill-popup-position',
  'personal-data-login-pending',
  'personal-data-login-identity',
])
  ipcMain.handle(channel, () => null);
for (const channel of [
  'personal-data-autofill-records',
  'personal-data-autofill-availability',
])
  ipcMain.handle(channel, () => []);
const deadline = setTimeout(() => {
  console.error('Autofill navigation fixture deadline');
  app.exit(1);
}, 30000);
app.on('window-all-closed', () => {});
app
  .whenReady()
  .then(async () => {
    await esbuild.build({
      entryPoints: [path.join(project, 'src/main/autofillPageLifecycle.ts')],
      bundle: true,
      platform: 'node',
      external: ['electron'],
      outfile: path.join(root, 'lifecycle.cjs'),
    });
    const { watchAutofillNavigation } = require(
      path.join(root, 'lifecycle.cjs'),
    );
    await esbuild.build({
      stdin: {
        contents: `
    import {contextBridge,ipcRenderer} from 'electron';
    import {installPersonalDataAutofill} from './src/browser/personalDataAutofill';
    import {personalDataMatching} from './src/browser/personalDataMatching';
    let shadow;const attach=HTMLElement.prototype.attachShadow;
    HTMLElement.prototype.attachShadow=function(options){shadow=attach.call(this,options);return shadow};
    installPersonalDataAutofill(ipcRenderer,personalDataMatching.score);
    contextBridge.exposeInMainWorld('fixture',{
      state:()=>({visible:!!shadow?.host.isConnected&&!!shadow.querySelector('.panel'),value:document.querySelector('input')?.value}),
      dismiss:()=>{const r=shadow.querySelector('[aria-label="Close Personal Data"]').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}},
      route:()=>{history.pushState({},'', '/spa-two');document.body.innerHTML='<label>New route</label><input type="password">';document.querySelector('input').focus()},
      restore:()=>{dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}))},
    });
  `,
        resolveDir: project,
      },
      bundle: true,
      platform: 'node',
      external: ['electron'],
      outfile: path.join(root, 'preload.cjs'),
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = 'http://127.0.0.1:' + server.address().port;
    const results = [];
    for (const theme of ['light', 'dark'])
      for (const width of [700, 360]) {
        nativeTheme.themeSource = theme;
        const win = new BrowserWindow({
          show: true,
          width,
          height: 600,
          useContentSize: true,
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            preload: path.join(root, 'preload.cjs'),
          },
        });
        const page = win.webContents;
        page.on('did-start-navigation', (_event, _url, inPlace, main) => {
          if (main && !inPlace) initial.delete(page.id);
        });
        watchAutofillNavigation(page, () =>
          page.send('personal-data-autofill-enabled', allowed(page), true, {
            nativeAutofill: true,
            addresses: true,
            cards: true,
            savePasswords: true,
          }),
        );
        const js = (code) => page.executeJavaScript(code);
        async function verify(label, visible = true) {
          for (let i = 0; i < 60; i++) {
            const state = await js('window.fixture.state()');
            if (state.visible === visible) {
              assert.equal(state.value, '');
              return;
            }
            await pause(25);
          }
          throw new Error('Autofill did not recover: ' + label);
        }
        await win.loadURL(url + '/one');
        win.show();
        app.focus({ steal: true });
        win.focus();
        page.focus();
        await verify('first page');
        await pause(220);
        await verify('late startup response');
        await win.loadURL(url + '/two');
        await verify('full navigation');
        await pause(220);
        await verify('second late response');
        fs.writeFileSync(
          path.join(evidence, theme + '-' + width + '-full.png'),
          (await page.capturePage()).toPNG(),
        );
        const point = await js('window.fixture.dismiss()');
        for (const type of ['mouseDown', 'mouseUp'])
          page.sendInputEvent({
            type,
            button: 'left',
            clickCount: 1,
            ...point,
          });
        await verify('dismissed', false);
        await js('window.fixture.route()');
        await verify('SPA route');
        await js('window.fixture.restore()');
        await verify('cached page restore');
        await pause(80);
        fs.writeFileSync(
          path.join(evidence, theme + '-' + width + '-route.png'),
          (await page.capturePage()).toPNG(),
        );
        await win.loadURL(url + '/blocked');
        await pause(230);
        await verify('blocked site', false);
        await win.loadURL(url + '/one');
        await verify('return to allowed site');
        results.push({
          theme,
          width,
          fullNavigation: true,
          spaAfterDismissal: true,
          cachedRestore: true,
          blockedSite: true,
        });
        win.destroy();
      }
    fs.writeFileSync(
      path.join(evidence, 'results.json'),
      JSON.stringify(results, null, 2),
    );
    console.log(
      JSON.stringify({
        cases: results.length,
        evidence,
        credentialsRead: false,
      }),
    );
    clearTimeout(deadline);
    server.close();
    app.quit();
    return null;
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
