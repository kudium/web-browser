// Disposable native-dialog and redirect checks; never launches an external app.
const { app, BrowserWindow, nativeTheme } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert'), http = require('http');
const esbuild = require('esbuild');
const project = path.resolve(__dirname, '../..');
const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-permission-acceptance-'));
const out = path.join(project, 'release', `local-permissions-${new Date().toISOString().replace(/[:.]/g, '-')}`);
fs.mkdirSync(out, { recursive: true });
app.setPath('userData', runtime);
app.on('window-all-closed', () => {});
for (const name of ['dialogs', 'siteSettings']) esbuild.buildSync({ entryPoints: [path.join(project, `src/main/${name}.ts`)], bundle: true, platform: 'node', external: ['electron'], outfile: path.join(runtime, `${name}.js`) });
esbuild.buildSync({ entryPoints: [path.join(project, 'src/main/websitePermissions.ts')], bundle: true, platform: 'node', external: ['electron', './dialogs', './siteSettings', './preferences'], outfile: path.join(runtime, 'websitePermissions.js') });
fs.writeFileSync(path.join(runtime, 'preferences.js'), "exports.getBrowserPreferences=()=>({permissions:'ask'});\n");
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(read) { for (let n = 0; n < 100; n++) { if (await read()) return; await sleep(30); } throw Error('Timed out waiting for native permission UI'); }
let owner, server;
app.whenReady().then(async () => {
  const { showBrowserDialog, websitePermissionDialog } = require(path.join(runtime, 'dialogs.js'));
  const { websitePermissionHandler } = require(path.join(runtime, 'websitePermissions.js'));
  const { getSiteSettings } = require(path.join(runtime, 'siteSettings.js'));
  owner = new BrowserWindow({ width: 800, height: 560, show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  await owner.loadURL('about:blank');
  async function prompt(action, remembered, name) {
    const decisions = [];
    const handler = websitePermissionHandler(owner, 'fixture');
    const request = () => handler(owner.webContents, 'openExternal', allowed => { decisions.push(allowed); }, { requestingUrl: 'https://backend.hocasa.app/verify', externalURL: 'hocasa://callback?code=not-for-display' });
    const waiting = Promise.all([request(), request()]);
    await until(() => owner.getChildWindows().some(win => win.isVisible()));
    const modal = owner.getChildWindows().find(win => win.isVisible());
    assert.equal(owner.getChildWindows().length, 1, 'Duplicate permission request opened a second dialog');
    const layout = await modal.webContents.executeJavaScript(`(()=>{const box=document.querySelector('#dialog-checkbox');const footer=document.querySelector('footer').getBoundingClientRect();return {checked:box.checked,label:box.closest('label').textContent,heading:document.querySelector('h1').textContent,leaked:document.body.textContent.includes('not-for-display'),overflow:document.body.scrollWidth>innerWidth,footerFits:footer.bottom<=innerHeight};})()`);
    assert.equal(layout.checked, false); assert.equal(layout.heading, 'Open another app?'); assert(layout.label.includes('hocasa links')); assert(!layout.leaked && !layout.overflow && layout.footerFits);
    fs.writeFileSync(path.join(out, `${name}.png`), (await modal.webContents.capturePage()).toPNG());
    await modal.webContents.executeJavaScript(`document.querySelector('#dialog-checkbox').checked=${remembered};document.querySelector('${action === 'allow' ? '#confirm' : '#cancel'}').click();undefined`);
    await waiting;
    assert.deepEqual(decisions, [action === 'allow', action === 'allow']);
  }
  nativeTheme.themeSource = 'dark';
  await prompt('allow', false, 'external-once-dark');
  assert.deepEqual(getSiteSettings('fixture', 'https://backend.hocasa.app').permissions, {});
  nativeTheme.themeSource = 'light';
  await prompt('allow', true, 'external-remember-light');
  assert.equal(getSiteSettings('fixture', 'https://backend.hocasa.app').permissions['openExternal:hocasa'], 'allow');
  const childCount = owner.getChildWindows().length;
  let remembered;
  await websitePermissionHandler(owner, 'fixture')(owner.webContents, 'openExternal', allowed => { remembered = allowed; }, { requestingUrl: 'https://backend.hocasa.app/other', externalURL: 'hocasa://another' });
  assert.equal(remembered, true); assert.equal(owner.getChildWindows().length, childCount);
  // Real web navigation: ordinary HTTP redirects never ask to launch another app.
  server = http.createServer((req, res) => {
    if (req.url === '/redirect' || req.url === '/app-link') {
      res.writeHead(302, { Location: req.url === '/redirect' ? '/done' : 'mailto:fixture@example.invalid' }); res.end();
    } else {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(req.url === '/email' ? '<a href="/app-link" style="display:block;padding:40px">Email link</a>' : '<h1>Redirect completed</h1>');
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  const permissions = [];
  owner.webContents.session.setPermissionRequestHandler((_web, permission, callback) => { permissions.push(permission); callback(false); });
  await owner.loadURL(url + '/redirect');
  assert.equal(owner.webContents.getURL(), url + '/done');
  assert.equal(await owner.webContents.executeJavaScript('document.querySelector("h1").textContent'), 'Redirect completed');
  assert(!permissions.includes('openExternal'));
  let appLinkDecision;
  const appLinkRequests = [];
  owner.webContents.session.setPermissionRequestHandler((web, permission, callback, details) => {
    appLinkRequests.push({ permission, details });
    return websitePermissionHandler(owner, 'email-fixture')(web, permission, allowed => {
      appLinkDecision = allowed;
      callback(false); // Review the decision without launching Mail or any other app.
    }, details);
  });
  await owner.loadURL(url + '/email');
  owner.show();
  await sleep(200);
  await owner.webContents.executeJavaScript('document.querySelector("a").click();undefined', true);
  try { await until(() => owner.getChildWindows().some(win => win.isVisible())); }
  catch (error) { throw Error(`${error.message}: ${JSON.stringify({ appLinkRequests, appLinkDecision, currentURL: owner.webContents.getURL() })}`); }
  const appPrompt = owner.getChildWindows().find(win => win.isVisible());
  assert(appLinkRequests.some(request => request.permission === 'openExternal'));
  assert(await appPrompt.webContents.executeJavaScript('document.body.textContent.includes("mailto links")'));
  await appPrompt.webContents.executeJavaScript('document.querySelector("#confirm").click();undefined');
  await until(() => appLinkDecision !== undefined);
  assert.equal(appLinkDecision, true, 'Email app redirect approval was invalidated before delivery');
  // Closing a pending dialog fails closed and does not save the checkbox.
  const cancel = new AbortController();
  const pending = showBrowserDialog(owner, { ...websitePermissionDialog('https://other.example', 'notifications'), signal: cancel.signal });
  await until(() => owner.getChildWindows().some(win => win.isVisible()));
  cancel.abort();
  const dismissed = await pending;
  assert.equal(dismissed.response, 0); assert.equal(dismissed.checkboxChecked, false);
  console.log(`PASS: duplicate requests share one native prompt, unchecked/remembered choices, exact protocol persistence, safe cancellation, readable light/dark dialogs, ordinary HTTP redirects without external prompts, and a real clicked email-style app redirect approval without launching an app. Screenshots: ${out}`);
  server.close(); owner.destroy(); fs.rmSync(runtime, { recursive: true, force: true }); app.quit();
}).catch(error => { console.error(error); server?.close(); owner?.destroy(); app.exit(1); });
