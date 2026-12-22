// Address bar and command bar suggestions with real key presses and fake data.
// From apps/browser: node .erb/scripts/background-electron.cjs search-suggestions-review.cjs --command-only
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-search-suggestions-'));
app.setPath('userData', path.join(root, 'profile'));
const out = process.env.KUDIUM_SUGGESTION_EVIDENCE || path.join(root, 'evidence'); fs.mkdirSync(out, { recursive: true });
const bundle = require('esbuild').buildSync({ stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import '@radix-ui/themes/styles.css';import './src/renderer/index.css';
import {AddressBar} from './src/components/UI/AddressBar';import {CommandPalette} from './src/components/UI/CommandPalette';
const c=new URLSearchParams(location.search),engines=[{id:'duckduckgo',name:'DuckDuckGo',keyword:'ddg',url:'https://duckduckgo.com/?q=%s'},{id:'google',name:'Google',keyword:'google',url:'https://www.google.com/search?q=%s'}];
const visits=(url,title,n)=>Array.from({length:n},(_,i)=>({id:url+i,url,title,profile:'p',visitedAt:Date.now()-i*36e5}));
const history=[...visits('https://github.com/kudium/web-browser','kudium/web-browser: Kudium Browser',4),...visits('https://gitlab.com/explore','Explore projects',1),...visits('https://weather.example.com/london','Weather diary for London',1)];
const pool=['weather today','weather london','weather london 10 day forecast','weather tomorrow hourly forecast for the greater london area','weather radar','weather warnings'];
const apps=[{id:'a',name:'Pull requests',sessionName:'Development',sessionId:'dev',spaceId:'default',url:'https://github.com/pulls',icon:''},{id:'n',name:'about:blank',sessionName:'Weather',sessionId:'wx',spaceId:'default',url:'about:blank',icon:''},{id:'b',name:'Weather station notes',sessionName:'Home',sessionId:'home',spaceId:'default',url:'https://notes.example.com/',icon:''}];
localStorage.setItem('user_apps',JSON.stringify(apps));window.asked=[];
window.electron={platform:'darwin',ipcRenderer:{on:()=>()=>{},sendMessage:()=>{}},groupLocks:{onState:()=>()=>{},request:async()=>({protected:[],unlocked:[]})},browser:{onShortcut:()=>()=>{},preferences:async()=>({searchEngines:engines}),history:async()=>history,onHistory:()=>()=>{},command(){},searchSuggestions:(q,e)=>{window.asked.push([q,e]);return new Promise(r=>setTimeout(()=>r(pool.filter(x=>x.startsWith(q)&&x!==q)),120))}}};
function Bar(){const [value,setValue]=useState('');return <div style={{padding:12}}><AddressBar placement={c.get('view')} navigation={c.get('view')==='page'?<><button>Back</button><button>Next</button></>:null} inputProps={{value,onChange:e=>setValue(e.target.value)}} onEditValue={setValue} suggestionTabs={apps} onSuggestionNavigate={v=>window.opened=v} onSuggestionTab={t=>window.selected=t.id} onChat={()=>{}} onNewGroup={()=>{}} onMoreActions={()=>{}} onSubmit={e=>e.preventDefault()} onCopy={()=>{}} onSiteSettings={()=>{}} toolsDisabled={false} expanded={false} onToggleExtensions={()=>{}} extensions={null} tools={null}/></div>}
createRoot(document.querySelector('#root')).render(<Theme appearance={c.get('theme')}>{c.get('view')==='command'?<CommandPalette open onOpenChange={()=>{}} apps={apps} select={t=>{window.opened=t.url}} groupSource={apps[0]} newSpace={()=>{}}/>:<Bar/>}</Theme>);
` }, bundle: true, write: false, outfile: path.join(root, 'fixture.js'), format: 'iife', platform: 'browser', jsx: 'automatic' });
for (const output of bundle.outputFiles) fs.writeFileSync(path.join(root, output.path.endsWith('.css') ? 'fixture.css' : 'fixture.js'), output.text);
fs.writeFileSync(path.join(root, 'index.html'), '<meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><style>*,*::before,*::after{animation:none!important;transition:none!important}</style><div id="root"></div><script src="fixture.js"></script>');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 760, height: 620, useContentSize: true, webPreferences: { backgroundThrottling: false, offscreen: true } });
  // Keep the page focused while other apps are in use, so typing never closes the list.
  await win.loadFile(path.join(root, 'index.html'), { query: { view: 'page' } });
  win.webContents.debugger.attach('1.3');
  await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
  const run = (source) => win.webContents.executeJavaScript(source);
  const key = async (keyCode) => { win.webContents.sendInputEvent({ type: 'keyDown', keyCode }); if (keyCode === 'Return') win.webContents.sendInputEvent({ type: 'char', keyCode }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode }); await pause(50); };
  const type = async (text) => { for (const letter of text) { win.webContents.sendInputEvent({ type: 'keyDown', keyCode: letter }); win.webContents.sendInputEvent({ type: 'char', keyCode: letter }); win.webContents.sendInputEvent({ type: 'keyUp', keyCode: letter }); await pause(25); } await pause(330); };
  const field = () => run(`(()=>{const i=document.querySelector('[role=combobox]');return{value:i.value,from:i.selectionStart,to:i.selectionEnd,rows:[...document.querySelectorAll('[role=option]')].map(r=>r.innerText.replace(/\\n+/g,' | ')),active:document.querySelector('[role=option][aria-selected=true]')?.innerText}})()`);
  const clear = async () => { await run(`document.querySelector('[role=combobox]').select()`); await key('Backspace'); await pause(80); };
  let states = 0, missed = 0;
  try {
    for (const width of [1280, 760, 360]) for (const theme of ['light', 'dark']) for (const view of ['page', 'header', 'sidebar', 'command']) {
      if (process.argv.includes('--command-only') && view !== 'command') continue;
      const shot = async (name) => {
        // A sleeping or locked display draws no frames; behaviour is still checked.
        const image = await Promise.race([win.webContents.debugger.sendCommand('Page.captureScreenshot', { format: 'png' }), pause(1500)]).catch(() => undefined);
        if (image) fs.writeFileSync(path.join(out, `${view}-${width}-${theme}-${name}.png`), Buffer.from(image.data, 'base64')); else missed++;
      };
      win.setContentSize(width, view === 'command' && width === 360 ? 380 : 620); await win.loadFile(path.join(root, 'index.html'), { query: { theme, view } }); win.focus(); win.webContents.focus(); await pause(250);
      await run(`document.querySelector('[role=combobox]').focus()`);
      if (view === 'command') {
        // Sample every frame, including the gap before the delayed suggestions arrive.
        await run(`(function sample() {
          const dialog = document.querySelector('.command-dialog');
          const box = dialog.getBoundingClientRect();
          const input = dialog.querySelector('input').getBoundingClientRect();
          const footer = dialog.querySelector('footer').getBoundingClientRect();
          (window.positions ??= new Set()).add([box.top, box.height, input.top, footer.bottom].join(','));
          window.frame = requestAnimationFrame(sample);
        })()`);
        await win.webContents.insertText('#missing-tag');
        await pause(150);
        assert.equal((await field()).rows.length, 0);
        assert.equal(await run(`document.querySelector('.command-dialog [role=status]')?.textContent`), 'No matches found.');
        await shot('empty');
        await clear();
      }
      await type('gith');
      let now = await field();
      assert.deepEqual([now.value, now.from, now.to], ['github.com', 4, 10], JSON.stringify(now));
      assert(now.rows[0].includes('Visit github.com') && now.rows.some((row) => row.includes('Search for “gith”')), JSON.stringify(now.rows));
      await shot('address');
      await key('Backspace'); now = await field(); assert.equal(now.value, 'gith'); assert(!now.rows[0].includes('Visit'), 'Deleting declines the completion');
      await type('u'); assert.equal((await field()).value, 'github.com');
      await key('Right'); now = await field(); assert.deepEqual([now.value, now.from], ['github.com', 10]);
      await clear(); await type('weather');
      now = await field();
      assert.equal(now.value, 'weather'); assert(now.rows.includes('weather london'), JSON.stringify(now.rows));
      assert(now.rows.findIndex((row) => row.includes('Weather station notes')) < now.rows.indexOf('weather today'), 'Open tabs stay above web suggestions');
      for (let i = now.rows.indexOf('weather london'); i > 0; i--) await key('Down');
      assert.equal((await field()).active, 'weather london'); await shot('search');
      const layout = await run(`(()=>{const p=document.querySelector('.address-suggestions,.command-dialog'),r=p.getBoundingClientRect();return{inside:r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,overflow:p.scrollWidth>p.clientWidth}})()`);
      if (view !== 'command') {
        const list = await run(`(()=>{const p=document.querySelector('.address-suggestions').getBoundingClientRect(),i=document.querySelector('form').getBoundingClientRect(),a=document.querySelector('.address-suggestion-actions').getBoundingClientRect();return{width:p.width,gap:p.left-i.left,actions:a.bottom<=p.bottom&&a.height>0}})()`);
        assert(list.width <= 640 && list.actions && (width < 1280 || view === 'sidebar' || Math.abs(list.gap) <= 2), JSON.stringify(list));
        assert(!now.rows.some((row) => row.includes('about:blank')), 'Blank tabs are not suggested');
      }
      assert(layout.inside && !layout.overflow, JSON.stringify(layout));
      await key('Return'); assert.equal(await run('window.opened'), 'https://duckduckgo.com/?q=weather%20london');
      if (view !== 'command') await run(`document.querySelector('[role=combobox]').focus()`);
      await clear(); await run('window.asked=[]'); await type('youtub'); now = await field();
      assert.equal(now.value, 'youtub'); assert(now.rows.some((row) => row.includes('youtube.com')), JSON.stringify(now.rows)); await shot('common');
      await clear(); await run('window.asked=[]'); await type('secret.example.com/a'); assert((await run('window.asked')).every(([text]) => !text.includes('.')), 'Addresses are not sent');
      if (view === 'command') {
        // The fixture keeps the dialog open when a command fails.
        await clear();
        await type('settings');
        await run(`window.electron.browser.preferences = async () => { throw Error('Preferences unavailable') };
          [...document.querySelectorAll('.command-result')].find(row => row.innerText.includes('Browser preferences')).click()`);
        await pause(100);
        assert(await run(`!!document.querySelector('.command-error')`));
        await shot('error');
        await clear();
        assert(await run(`!document.querySelector('.command-error')`));
        const positions = await run('cancelAnimationFrame(window.frame); [...window.positions]');
        assert.equal(positions.length, 1, 'Dialog moved while typing: ' + JSON.stringify(positions));
      }
      states++;
    }
    console.log(`PASS: ${states} layouts, ${missed} screenshots unavailable. Screenshots: ${out}`);
  } finally { win.destroy(); app.once('quit', () => { try { fs.rmSync(path.join(root, 'profile'), { recursive: true, force: true, maxRetries: 5 }); } catch {} }); app.quit(); }
}).catch((error) => { console.error(error); app.exit(1); });
