// Actual Chromium popup geometry through the native Form picker path, using disposable data.
const { app, BrowserWindow } = require('electron');
const { buildSync } = require('esbuild');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const project = path.resolve(__dirname, '../..');
const root = process.env.KUDIUM_AUTOFILL_SMOKE_DIRECTORY
  ? path.join(process.env.KUDIUM_AUTOFILL_SMOKE_DIRECTORY, 'placement')
  : fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-popup-placement-'));
fs.mkdirSync(root, {recursive: true});
app.setPath('userData', path.join(root, 'profile'));
const preload = path.join(root, 'preload.cjs');
buildSync({ stdin: { contents: `
import { contextBridge } from 'electron';
import { installPersonalDataAutofill } from './src/browser/personalDataAutofill';
import { personalDataMatching } from './src/browser/personalDataMatching';
let shadow; const handlers = new Map(); const attach = HTMLElement.prototype.attachShadow;
HTMLElement.prototype.attachShadow = function(init) { shadow = attach.call(this, init); return shadow; };
const items = Array.from({length: 20}, (_, i) => ({id: 'item-' + i, kind: 'profile', title: 'Fixture account ' + i,
 fields: [{name: 'Email', value: 'demo' + i + '@example.test'}]}));
const dispose = installPersonalDataAutofill({
 invoke: async channel => channel.endsWith('enabled') ? true : channel.endsWith('focus') ? false :
 channel.endsWith('browse') || channel.endsWith('records') ? items : null,
 on: (channel, handler) => handlers.set(channel, handler),
}, personalDataMatching.score);
contextBridge.exposeInMainWorld('fixture', {
 open: () => { const r = document.querySelector('input').getBoundingClientRect(); handlers.get('personal-data-autofill-command')(null, {action: 'pick', x: r.left + 10, y: r.top + 10}); },
 geometry: () => { const panel = shadow?.querySelector('.panel'); if (!panel || !panel.isConnected) return null;
 const p = panel.getBoundingClientRect(), f = document.querySelector('input').getBoundingClientRect();
 return {left: p.left, top: p.top, right: p.right, bottom: p.bottom, height: p.height,
 clear: p.right <= f.left - 3.5 || p.left >= f.right + 3.5 || p.bottom <= f.top - 3.5 || p.top >= f.bottom + 3.5,
 maxHeight: parseFloat(panel.style.maxHeight)}; },
 dispose,
});
`, resolveDir: project, loader: 'ts' }, bundle: true, platform: 'node', external: ['electron'], outfile: preload });
let win;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const run = code => win.webContents.executeJavaScript(code);
async function check(label, present = true) {
 await pause(80);
 const box = await run('window.fixture.geometry()');
 if (!present) return assert.equal(box, null, label);
 assert.ok(box, label + ': popup exists'); assert.equal(box.clear, true, label + ': clear of input');
 const viewport = await run('({width: innerWidth, height: innerHeight})');
 assert.ok(box.left >= 7.5 && box.right <= viewport.width - 7.5 && box.top >= 7.5 && box.bottom <= viewport.height - 7.5, label + ': inside viewport');
}
(async () => {
 await app.whenReady();
 win = new BrowserWindow({show: false, width: 700, height: 600, webPreferences: {preload, contextIsolation: true, sandbox: false}});
 for (const appearance of ['light', 'dark']) for (const width of [700, 360]) {
  win.setContentSize(width, 560);
  const file = path.join(root, 'fixture.html');
  fs.writeFileSync(file, '<style>:root{color-scheme:' + appearance + '}input{position:fixed;box-sizing:border-box;left:16px;top:150px;width:calc(100vw - 32px);height:36px}</style><input type="email" autocomplete="email">');
  await win.loadFile(file); await pause(40); await run('window.fixture.open()');
  await check('loaded picker ' + appearance + '/' + width);
  await run('document.querySelector("input").style.top="510px"'); await check('near bottom');
  await run('document.querySelector("input").style.top="8px"'); await check('near top');
  await run('document.querySelector("input").style.transform="translateY(200px)"'); await check('transformed input');
  await run('document.querySelector("input").style.cssText="position:fixed;box-sizing:border-box;left:0;top:0;width:100vw;height:100vh"'); await check('no safe space', false);
  await run('window.fixture.dispose()');
 }
 win.setContentSize(360, 260); await win.reload(); await pause(80);
 await run('document.querySelector("input").style.cssText="position:fixed;box-sizing:border-box;left:8px;top:90px;width:344px;height:80px"');
 await run('window.fixture.open()'); await check('cramped viewport');
 const cramped = await run('window.fixture.geometry()'); assert.ok(cramped.height <= 78.5, 'cramped picker scrolls within available space');
 console.log('PASS Chromium popup stays clear in light/dark at 700/360px, above/below placement, transforms, large content, cramped viewport and no-space dismissal. Native command/authentication are simulated.');
})().then(() => finish(0)).catch(error => { console.error(error); finish(1); });
function finish(code) { if (win && !win.isDestroyed()) win.destroy(); try { fs.rmSync(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}); } catch { /* Chromium can still be releasing its disposable profile. */ } app.exit(code); }
