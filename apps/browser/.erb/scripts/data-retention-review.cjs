/* Production Settings UI for automatic clearing; disposable preferences and stubbed notes. */
const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-retention-review-'));
const out = process.env.KUDIUMBROWSER_SMOKE_OUTPUT || path.join(root, 'screenshots');
fs.mkdirSync(out, { recursive: true });
app.setPath('userData', path.join(root, 'data'));
require('esbuild').buildSync({ entryPoints: ['src/main/preferences.ts'], bundle: true, platform: 'node', external: ['electron', './extensions', './dialogs'], outfile: path.join(root, 'preferences.cjs') });
fs.writeFileSync(path.join(root, 'extensions.js'), 'exports.configureExtensionToolbar=()=>{};exports.extensionCatalog=()=>[];exports.installedExtensionOrigins=()=>[];exports.getExtensionProfiles=()=>[];');
fs.writeFileSync(path.join(root, 'dialogs.js'), 'exports.showBrowserDialog=async()=>({response:0});');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const titles = ['Clear old history, downloads and archive', 'Clear old activity', 'Clear old AI logs', 'Clear old notes'];
const guard = setTimeout(() => { console.error('Retention review timed out'); app.exit(1); }, 45000);

app.whenReady().then(async () => {
  const prefs = require(path.join(root, 'preferences.cjs'));
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  // A custom period saved before the setting became a list.
  fs.writeFileSync(path.join(app.getPath('userData'), 'browser-preferences.json'), JSON.stringify({ auditRetentionDays: 45 }));
  const win = new BrowserWindow({ width: 1080, height: 860, webPreferences: { preload: path.resolve('release/app/dist/main/preload.js'), sandbox: true, contextIsolation: true } });
  const trusted = (contents) => contents === win.webContents;
  prefs.registerPreferences(() => {}, trusted, trusted);
  let confirmed = false;
  const prompts = [];
  ipcMain.handle('browser-storage-ready', () => ({ available: true, needsRecovery: false }));
  ipcMain.handle('password-manager', (_event, request) => (request.action === 'notePrune' ? 4 : []));
  ipcMain.handle('browser-native-confirm', (_event, prompt) => { prompts.push(prompt); return confirmed; });
  await win.loadFile(path.resolve('release/app/dist/renderer/index.html'), { query: { view: 'settings' } });
  const run = (code) => win.webContents.executeJavaScript(code);
  const until = async (code) => { for (let i = 0; i < 100; i += 1) { if (await run(code)) return; await wait(50); } throw new Error(`Timed out: ${code}`); };
  const shot = async (name) => { await wait(150); fs.writeFileSync(path.join(out, `${name}.png`), (await win.webContents.capturePage()).toPNG()); };
  const control = (title) => `document.querySelector('[role=combobox][aria-label="${title}"]')`;
  await until(`!![...document.querySelectorAll('[role=tab]')].find(node=>node.textContent.includes('Privacy & security'))`);
  await run(`[...document.querySelectorAll('[role=tab]')].find(node=>node.textContent.includes('Privacy & security')).dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}));undefined`);
  await until(`!!${control(titles[3])} && !${control(titles[3])}.disabled`);
  assert.deepEqual(await run(`${JSON.stringify(titles)}.map(title=>document.querySelector('[role=combobox][aria-label="'+title+'"]').textContent)`), ['After 14 days', 'After 30 days', 'After 45 days', 'Never']);
  for (const theme of ['light', 'dark']) {
    await run(`localStorage.setItem('kudiumbrowser-appearance','${theme}');window.dispatchEvent(new Event('kudiumbrowser-appearance-change'));undefined`);
    for (const width of [1080, 480]) {
      win.setSize(width, 860);
      await wait(200);
      await run(`${control(titles[1])}.scrollIntoView({block:'center'});undefined`);
      const problems = await run(`(()=>{const issues=[];if(document.documentElement.scrollWidth>innerWidth)issues.push('page overflow');for(const title of ${JSON.stringify(titles)}){const button=document.querySelector('[role=combobox][aria-label="'+title+'"]'),row=button.closest('.preference-row'),label=row.querySelector('.preference-label').getBoundingClientRect(),box=button.getBoundingClientRect(),area=row.getBoundingClientRect();if(box.right>area.right+1||button.scrollWidth>button.clientWidth+1)issues.push(title+' control');if(box.left<label.right&&box.top<label.bottom&&box.bottom>label.top)issues.push(title+' overlap')}return issues})()`);
      assert.deepEqual(problems, [], `${theme} ${width}`);
      await shot(`retention-${theme}-${width}`);
    }
  }
  win.setSize(1080, 860);
  const open = () => run(`(()=>{const button=${control(titles[3])};button.focus();button.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))})();undefined`);
  const pick = async (label) => { await open(); await until(`!!document.querySelector('[role=option]')`); await run(`[...document.querySelectorAll('[role=option]')].find(node=>node.textContent==='${label}').focus();document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));undefined`); await until(`!document.querySelector('[role=option]')`); await wait(150); };
  await open();
  await until(`!!document.querySelector('[role=option]')`);
  await shot('retention-menu');
  await run(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));undefined`);
  await until(`!document.querySelector('[role=option]')`);
  await pick('After 1 year');
  assert.equal(prefs.getBrowserPreferences().noteRetentionDays, 0, 'Cancelling changes nothing');
  assert.equal(await run(`${control(titles[3])}.textContent`), 'Never');
  confirmed = true;
  await pick('After 1 year');
  assert.equal(prefs.getBrowserPreferences().noteRetentionDays, 365);
  await pick('Never');
  assert.equal(prefs.getBrowserPreferences().noteRetentionDays, 0);
  assert.equal(prompts.length, 2, 'Never needs no confirmation');
  await run(`${control(titles[3])}.closest('.preference-row').querySelector('.preference-label button').click();undefined`);
  await until(`!!document.querySelector('.preference-hint-content')`);
  await wait(300);
  await shot('retention-hint');
  console.log(`PASS: automatic clearing settings. Screenshots: ${out}`);
  clearTimeout(guard);
  app.exit(0);
}).catch((error) => { console.error(error); app.exit(1); });
