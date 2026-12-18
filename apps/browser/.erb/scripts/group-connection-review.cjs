// Rendered review of Group settings > Connection and the insecure page screen.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const project = path.resolve(__dirname, '../..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'group-connection-review-'));
const out = path.join(project, 'docs/evidence/group-connection');
fs.mkdirSync(out, { recursive: true });
app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
const bundle = require('esbuild').buildSync({
  stdin: { resolveDir: project, loader: 'tsx', contents: `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Theme, Dialog, IconButton } from '@radix-ui/themes';
import { X } from 'lucide-react';
import '@radix-ui/themes/styles.css';
import './src/renderer/index.css';
import { GroupEditor } from './src/components/UI/GroupEditor';
import { PanelDialogHeader } from './src/components/UI/PanelDialog';
import { PageStatus } from './src/components/UI/PageStatus';
import { defaultPreferences } from './src/browser/preferences';
const query = new URLSearchParams(location.search);
const item = { id:'work', sessionId:'work', sessionName:'Atlas Studio', name:'Atlas Studio', url:'https://example.com', icon:'', sessionIconEmoji:'💻', spaceId:'default' };
localStorage.setItem('user_apps', JSON.stringify([item, { ...item, id:'b', sessionId:'b', sessionProfileId:'work', sessionName:'Client research' }]));
localStorage.setItem('kudiumbrowser-spaces', JSON.stringify([{id:'default',name:'Work',color:'blue',folders:[]}]));
const proxy = { mode:'fixed_servers', rules:'socks5://127.0.0.1:1080', pacURL:'', bypass:'' };
const advanced = { ...defaultPreferences.advanced, profileProxies: query.get('proxy') ? { work: proxy } : {} };
window.electron = { platform:'darwin', ipcRenderer:{on:()=>()=>{},sendMessage:()=>{}}, siteDeveloper:{project:async()=>null}, browser:{
  preferences: async () => { if (query.get('unavailable')) throw new Error('x'); return { ...defaultPreferences, advanced }; },
  preferenceAction: () => window.check === 'pending' ? new Promise(() => {}) : window.check === 'error'
    ? Promise.reject(new Error("Error invoking remote method 'browser-preference-action': Error: Couldn’t connect through this proxy. Check the address, and that the proxy is running and doesn’t need a sign-in."))
    : Promise.resolve({ kind:'connection', ip: window.check === 'long' ? '2001:db8:85a3:8d3:1319:8a2e:370:7348' : '203.0.113.24', country:'NL' }),
} };
const page = query.get('page');
createRoot(document.getElementById('root')).render(<Theme appearance={query.get('theme')} accentColor="blue">{page
  ? <div style={{height:'100vh',display:'grid'}}><PageStatus state={{ error:'x', errorCode:-20001, failedURL:'http://old.example.com/', canGoBack:true } as any} url="" retry={()=>{}} back={()=>{}} allowInsecure={()=>{}}/></div>
  : <Dialog.Root open><Dialog.Content className="session-settings-dialog" maxWidth="540px"><PanelDialogHeader title="Group settings" actions={<IconButton variant="ghost" color="gray" aria-label="Close group settings"><X size={17}/></IconButton>}/><GroupEditor item={item} close={()=>{}}/></Dialog.Content></Dialog.Root>}</Theme>);
` },
  bundle: true, write: false, outfile: path.join(root, 'fixture.js'), format: 'iife', platform: 'browser', jsx: 'automatic',
});
for (const file of bundle.outputFiles) fs.writeFileSync(path.join(root, path.basename(file.path)), file.text);
fs.writeFileSync(path.join(root, 'index.html'), '<meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><style>*,*::before,*::after{animation:none!important;transition:none!important}</style><div id="root"></div><script src="fixture.js"></script>');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: true, width: 620, height: 720, useContentSize: true, webPreferences: { contextIsolation: false } });
  const run = (source) => win.webContents.executeJavaScript(source);
  const shot = async (name) => fs.writeFileSync(path.join(out, `${name}.png`), (await win.webContents.capturePage()).toPNG());
  const open = async (width, query) => {
    win.setContentSize(width, 720);
    await win.loadFile(path.join(root, 'index.html'), { query });
    await pause(250);
    if (!query.page) {
      await run(`(()=>{const section=document.querySelector('.group-connection');section.open=true;section.scrollIntoView({block:'center'})})()`);
      await pause(100);
    }
  };
  const fits = async (label) => {
    const result = await run(`(()=>{const body=document.querySelector('.group-editor-content');const box=document.querySelector('.group-connection').getBoundingClientRect();
      return {overflow:body.scrollWidth>body.clientWidth,outside:[...document.querySelectorAll('.group-connection *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.right>box.right+1||r.left<box.left-1)}).map(e=>e.className||e.tagName)}})()`);
    assert.deepEqual(result, { overflow: false, outside: [] }, label);
  };
  const check = async (state) => {
    await run(`window.check=${JSON.stringify(state)};document.querySelector('.group-connection-check > .rt-Button').click()`);
    await pause(120);
    await run(`document.querySelector('.group-connection').scrollIntoView({block:'end'})`);
  };
  for (const width of [620, 340]) for (const theme of ['light', 'dark']) {
    const name = `${width}-${theme}`;
    await open(width, { theme });
    await fits(name);
    await shot(`${name}-default`);
    for (const state of ['done', 'long', 'pending', 'error']) {
      await open(width, { theme, proxy: '1' });
      await check(state);
      await fits(`${name} ${state}`);
      await shot(`${name}-${state}`);
    }
    await open(width, { theme, unavailable: '1' });
    await fits(`${name} unavailable`);
    await shot(`${name}-unavailable`);
    await open(width, { theme, page: '1' });
    await shot(`${name}-insecure-page`);
  }
  await open(620, { theme: 'light', proxy: '1' });
  win.webContents.focus();
  await run(`document.querySelector('.group-connection > summary').focus()`);
  const order = [];
  for (let i = 0; i < 7; i += 1) {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' });
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
    await pause(50);
    order.push(await run(`document.activeElement.getAttribute('aria-label')||document.activeElement.textContent||document.activeElement.value`));
    if (i === 6) break;
    if (i === 1 || i === 5) await shot(`620-light-focus-${i}`);
  }
  console.log(order);
  const hover = await run(`(()=>{const r=document.querySelector('.group-connection-check > .rt-Button').getBoundingClientRect();return{x:Math.round(r.x+20),y:Math.round(r.y+10)}})()`);
  win.webContents.sendInputEvent({ type: 'mouseMove', ...hover });
  await pause(100);
  await shot('620-light-hover');
  console.log('PASS: no overflow in any width, theme or state');
  app.exit(0);
}).catch((error) => { fs.writeSync(2, `${error.stack}\n`); app.exit(1); });
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
