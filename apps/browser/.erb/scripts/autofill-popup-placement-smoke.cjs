// Actual Chromium popup geometry through the native Form picker path, using disposable data.
const { app, BrowserWindow, nativeTheme } = require('electron');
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
let copied; let shadow; const handlers = new Map(); const attach = HTMLElement.prototype.attachShadow;
HTMLElement.prototype.attachShadow = function(init) { shadow = attach.call(this, init); return shadow; };
const items = Array.from({length: 20}, (_, i) => ({id: 'item-' + i, kind: 'profile', title: 'Fixture account ' + i,
 fields: [{name: 'Email', value: 'demo' + i + '@example.test', fieldIndex: 0}]}));
items[0].title = 'example.test · demo0@example.test';
items[0].origin='https://example.test';items[0].sourceGroup={name:'Work',slug:'work'};
items[0].fields.push({name: 'Username', aliases: ['email'], value: 'demo0@example.test'});
const dispose = installPersonalDataAutofill({
 invoke: async (channel, request) => channel === 'personal-data-autofill-copy' ? (copied = request, await new Promise(resolve => setTimeout(resolve, 200)), true) : channel === 'personal-data-autofill-save-field' ? {needsUpdate: true, changedFields: ['Email'], addedFields: ['First name'], recordTitle: 'Work login', account: 'demo0@example.test'} : channel.endsWith('enabled') ? true : channel.endsWith('focus') ? true :
 channel.endsWith('browse') || channel.endsWith('records') ? items : null,
 on: (channel, handler) => handlers.set(channel, handler),
}, personalDataMatching.score);
contextBridge.exposeInMainWorld('fixture', {
 open: (suggestions = false) => { if (suggestions) { document.querySelector('input').focus(); return; } const r = document.querySelector('input').getBoundingClientRect(); handlers.get('personal-data-autofill-command')(null, {action: 'pick', x: r.left + 10, y: r.top + 10}); },
 save: () => { const input = document.querySelector('input'); input.value = 'new@example.test'; const r = input.getBoundingClientRect(); handlers.get('personal-data-autofill-command')(null, {action: 'save', x: r.left + 10, y: r.top + 10}); },
 copyState: () => { const button = shadow.querySelector('.copy-value'), box = button.getBoundingClientRect(); return {copied, checked: button.dataset.copied==='true', disabled: button.disabled, label: button.getAttribute('aria-label'), x: box.x + box.width / 2, y: box.y + box.height / 2, opacity: getComputedStyle(button).opacity, value: document.querySelector('input').value}; },
 panelText: () => shadow.host.isConnected ? shadow.querySelector('.panel')?.textContent : undefined,
 simpleProfile: () => { items.splice(0,items.length,{id:'simple',kind:'profile',title:'Personal Profile',browserData:true,sourceLabel:'Browser data',fields:[{name:'Email',value:'demo@example.test',fieldIndex:0}]});document.querySelector('input').value='';document.querySelector('input[type=password]').focus();document.querySelector('input').focus(); },
 closePoint: () => {const r=shadow.querySelector('[aria-label="Close Personal Data"]').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};},
 confirmation: () => shadow.querySelector('.update-confirmation')?.textContent,
 presentation: () => {
 const card = shadow.querySelector('.suggestion-card'), button = card.querySelector('button');
 const before = button.getBoundingClientRect(); button.focus(); const after = button.getBoundingClientRect();
 if (before.width !== after.width) throw new Error('Focus changed label width');
 const box = button.getBoundingClientRect();
 return {heading: card.querySelector('.heading')?.textContent || '', count: card.querySelectorAll('.saved-value').length,
 background: getComputedStyle(button).backgroundColor, outline: getComputedStyle(button).outlineStyle,
 x: box.x + box.width / 2, y: box.y + box.height / 2};
 },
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
const run = async code => {try{return await win.webContents.executeJavaScript(code);}catch(error){console.error(code);throw error;}};
async function focusWindow() {
 app.focus({steal:true});win.focus();win.webContents.focus();
 const deadline=Date.now()+4000;
 while (!await run('document.hasFocus()')) {
  assert.ok(Date.now()<deadline, 'Autofill fixture receives native keyboard focus');
  await pause(20);
 }
}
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
 win = new BrowserWindow({show: true, width: 700, height: 600, webPreferences: {preload, contextIsolation: true, sandbox: false}});
 // A centered, transformed sign-in form can land between layout units.
 win.setContentSize(1280,800);
 const login = path.join(root, 'identifier.html');
 fs.writeFileSync(login, '<form style="position:absolute;top:638px;left:477px;transform:translateY(-264.35546875px)"><input name="principal" placeholder="Username, Phone number or email" autocomplete="off" autofocus style="display:block;width:326px;height:60px;box-sizing:border-box"></form>');
 await win.loadFile(login);await pause(150);await focusWindow();await run('window.fixture.open(true)');
 await check('fractionally positioned login');
 for (const appearance of ['light', 'dark']) for (const width of [700, 360]) {
  nativeTheme.themeSource = appearance;
  win.setContentSize(width, 560);
  win.focus();
  const file = path.join(root, 'fixture.html');
  fs.writeFileSync(file, '<style>:root{color-scheme:' + appearance + '}input{position:fixed;box-sizing:border-box;left:16px;top:150px;width:calc(100vw - 32px);height:36px}input[type=password]{top:90px;height:30px}</style><form><input type="email" autocomplete="email"><input type="password" autocomplete="current-password"></form>');
  await win.loadFile(file);await pause(150);await focusWindow();await run('window.fixture.open(true)');
  await check('loaded picker ' + appearance + '/' + width);
  await focusWindow();await run('window.fixture.presentation()');win.webContents.sendInputEvent({type:'keyDown',keyCode:'Home'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Home'});await pause(40);
  const presentation = await run('window.fixture.presentation()');
  assert.equal(presentation.heading, 'example.test · Work · @work'); assert.equal(presentation.count, 1);
  assert.equal(presentation.background, 'rgba(0, 0, 0, 0)'); assert.equal(presentation.outline, 'solid');
  await pause(60);
  const evidence = process.env.KUDIUM_AUTOFILL_POPUP_EVIDENCE;
  if (evidence) { fs.mkdirSync(evidence, {recursive: true}); fs.writeFileSync(path.join(evidence, appearance + '-' + width + '-focus.png'), (await win.webContents.capturePage()).toPNG()); }
  win.webContents.sendInputEvent({type: 'mouseMove', x: Math.round(presentation.x), y: Math.round(presentation.y)});
  await pause(30);
  if (evidence) fs.writeFileSync(path.join(evidence, appearance + '-' + width + '-hover.png'), (await win.webContents.capturePage()).toPNG());
  const copy = await run('window.fixture.copyState()');
  assert.equal(copy.opacity, '1');
  win.webContents.sendInputEvent({type: 'mouseDown', x: Math.round(copy.x), y: Math.round(copy.y), button: 'left', clickCount: 1});
  win.webContents.sendInputEvent({type: 'mouseUp', x: Math.round(copy.x), y: Math.round(copy.y), button: 'left', clickCount: 1});
  await pause(40); assert.equal((await run('window.fixture.copyState()')).disabled, true);
  assert.equal((await run('window.fixture.copyState()')).checked, false);
  if (evidence) fs.writeFileSync(path.join(evidence, appearance + '-' + width + '-copy-pending.png'), (await win.webContents.capturePage()).toPNG());
  await pause(220); const copied = await run('window.fixture.copyState()');
  assert.deepEqual(copied.copied, {id: 'item-0', fieldIndex: 0}); assert.equal(copied.value, ''); assert.equal(copied.label, 'Value copied');
  assert.equal(copied.checked, true);
  win.webContents.sendInputEvent({type:'mouseMove',x:2,y:2}); await pause(50);
  assert.equal((await run('window.fixture.copyState()')).opacity, '1');
  if (evidence) fs.writeFileSync(path.join(evidence, appearance + '-' + width + '-copied.png'), (await win.webContents.capturePage()).toPNG());
  const primary = await run('window.fixture.presentation()');
  win.webContents.sendInputEvent({type:'mouseDown',x:Math.round(primary.x),y:Math.round(primary.y),button:'left',clickCount:1});
  win.webContents.sendInputEvent({type:'mouseUp',x:Math.round(primary.x),y:Math.round(primary.y),button:'left',clickCount:1});
  await pause(60);const partial=await run('window.fixture.panelText()');assert.equal(partial,undefined);assert.equal(await run('document.querySelector("input").value'),'demo0@example.test');assert.equal(await run('document.querySelector("input[type=password]").value'),'');
  if(evidence)fs.writeFileSync(path.join(evidence,appearance+'-'+width+'-partial.png'),(await win.webContents.capturePage()).toPNG());
  await focusWindow();await run('window.fixture.simpleProfile()');await pause(160);
  const profileText=await run('window.fixture.panelText()');assert.ok(!profileText.includes('Personal Profile'));assert.ok(!profileText.includes('Browser data'));assert.equal((await run('window.fixture.presentation()')).heading,'');
  if(evidence)fs.writeFileSync(path.join(evidence,appearance+'-'+width+'-simple-profile.png'),(await win.webContents.capturePage()).toPNG());
  const closePoint=await run('window.fixture.closePoint()');
  win.webContents.sendInputEvent({type:'mouseDown',...closePoint,button:'left',clickCount:1});win.webContents.sendInputEvent({type:'mouseUp',...closePoint,button:'left',clickCount:1});await pause(80);assert.equal(await run('window.fixture.panelText()'),undefined);
  await run('window.fixture.save()'); await pause(60);
  const confirmation = await run('window.fixture.confirmation()');
  assert.ok(confirmation.includes('Replace the saved Email')); assert.ok(confirmation.includes('Work login')); assert.ok(confirmation.includes('Add: First name'));  assert.ok(!confirmation.includes('new@example.test'));
  if (evidence) fs.writeFileSync(path.join(evidence, appearance + '-' + width + '-update.png'), (await win.webContents.capturePage()).toPNG());
  await run('document.querySelector("input").style.top="510px"'); await check('near bottom');
  await run('document.querySelector("input").style.top="8px"'); await check('near top');
  await run('document.querySelector("input").style.transform="translateY(200px)"'); await check('transformed input');
  await run('document.querySelector("input").style.cssText="position:fixed;box-sizing:border-box;left:0;top:0;width:100vw;height:100vh"'); await check('no safe space', false);
  await run('window.fixture.dispose()');
 }
 win.setContentSize(360, 260); await win.reload(); await pause(80);
 await run('document.querySelector("input").style.cssText="position:fixed;box-sizing:border-box;left:8px;top:90px;width:344px;height:80px"');
 await run('document.querySelector("input[type=password]").style.display="none"');
 await run('window.fixture.open()'); await check('cramped viewport');
 const cramped = await run('window.fixture.geometry()'); assert.ok(cramped.height <= 78.5, 'cramped picker scrolls within available space');
 console.log('PASS Chromium popup stays clear in light/dark at 700/360px, above/below placement, transforms, large content, cramped viewport and no-space dismissal. Native command/authentication are simulated.');
})().then(() => finish(0)).catch(error => { console.error(error); finish(win && !win.isDestroyed() && !win.isFocused() ? 75 : 1); });
function finish(code) { if (win && !win.isDestroyed()) win.destroy(); try { fs.rmSync(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}); } catch { /* Chromium can still be releasing its disposable profile. */ } app.exit(code); }
