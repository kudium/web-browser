// Start page layout: the real component and page at pane sizes, light and dark.
// Run from apps/browser: env -u ELECTRON_RUN_AS_NODE npx electron .erb/scripts/start-page-layout-review.cjs
const { app, BrowserWindow, nativeTheme } = require('electron');
const { build, buildSync } = require('esbuild');
const assert = require('assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-start-layout-'));
app.setPath('userData', path.join(directory, 'profile'));
const output = buildSync({ entryPoints: ['../web/src/new-tab.ts'], bundle: true, write: false, platform: 'node', format: 'cjs' });
const template = { exports: {} };
new Function('module', output.outputFiles[0].text)(template);
const fixture = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserWelcome} from './src/components/UI/BrowserWelcome';
window.opened=[];
import '@radix-ui/themes/styles.css';
import './src/renderer/index.css';
import {Theme} from '@radix-ui/themes';
const query=new URLSearchParams(location.search);
window.startPage=query.get('page')||'kudium';
const names=['Facebook - log in or sign up','Homepage | ProgrammingAdvices','Barcelona - Wikipedia, la enciclopedia libre','Idioma catalán - Wikipedia','Kudium','Ollama: language models'];
const sites=Array.from({length:12},(_,i)=>({id:'s'+i,url:'https://site'+i+'.example/',name:names[i%6],icon:''}));
createRoot(document.getElementById('root')).render(<Theme appearance={query.get('theme')} style={{position:'fixed',inset:0}}><BrowserWelcome accentColor="#b4483c" groupSites={sites} onSelectSite={()=>{}} onNavigate={()=>{}}/></Theme>);
`;
const bundle = build({ stdin: { contents: fixture, loader: 'tsx', resolveDir: process.cwd() }, bundle: true,
  platform: 'browser', define: { 'process.env.NODE_ENV': '"development"' }, loader: { '.png': 'dataurl' },
  outfile: path.join(directory, 'fixture.js'), plugins: [{ name: 'preferences', setup(build) {
    build.onResolve({ filter: /browser\/client$/ }, () => ({ path: 'preferences', namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `export const browser={preferences:async(action,value)=>{if(action==='open')window.opened.push(value.section);return {setupCompleted:true,startPage:window.startPage}},onPreferences:()=>()=>{}};` }));
  } }] });
const server = http.createServer((request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  if (pathname === '/kudium-new-tab') {
    response.setHeader('Content-Type', 'text/html');
    response.end(template.exports.newTabPage());
  } else if (pathname === '/fixture.css') {
    response.setHeader('Content-Type', 'text/css');
    response.end(fs.readFileSync(path.join(directory, 'fixture.css')));
  } else if (pathname === '/fixture.js') {
    response.setHeader('Content-Type', 'application/javascript');
    response.end(fs.readFileSync(path.join(directory, 'fixture.js')));
  } else if (['/assets/new-tab.css', '/assets/new-tab.js'].includes(pathname)) {
    response.setHeader('Content-Type', pathname.endsWith('.css') ? 'text/css' : 'application/javascript');
    response.end(fs.readFileSync(path.join('../web/public', path.basename(pathname))));
  } else {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><link rel="stylesheet" href="/fixture.css"><style>body{margin:0}</style><div id="root"></div><script src="/fixture.js"></script>');
  }
});
let window;
const out = process.env.KUDIUMBROWSER_SMOKE_OUTPUT || path.join(os.tmpdir(), 'kudium-start-layout-captures');
fs.mkdirSync(out, { recursive: true });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const evaluate = expression => window.webContents.executeJavaScript(expression);
const until = async (expression, label) => {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    if (await evaluate(expression)) return;
    await wait(20);
  }
  const state = await evaluate(`(()=>{const frame=document.querySelector('iframe');return {sandbox:frame?.sandbox.value,src:frame?.src,input:frame?.contentDocument?.querySelector('input')?.value,focused:frame?.contentDocument?.activeElement?.tagName,navigations:window.navigations}})()`);
  throw new Error(`Timed out: ${label}, ${JSON.stringify(state)}`);
};
const page = expression => evaluate(`(()=>{const d=document.querySelector('iframe').contentDocument;return ${expression}})()`);
const shot = async name => { await wait(200); fs.writeFileSync(path.join(out, `${name}.png`), (await window.webContents.capturePage()).toPNG()); };
const overlaps = () => page(`(()=>{const shown=[...d.querySelectorAll('.clock,form,#shortcuts a,#toggle-sites,#customize')].filter(e=>e.getClientRects().length&&!(e.matches('#shortcuts a')&&e.getBoundingClientRect().bottom>d.querySelector('#shortcuts').getBoundingClientRect().bottom+1)).map(e=>({name:e.id||e.className||e.textContent,...e.getBoundingClientRect().toJSON()}));return shown.flatMap((a,i)=>shown.slice(i+1).filter(b=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1).map(b=>a.name+' / '+b.name))})()`);
(async () => {
  await app.whenReady();
  await bundle;
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  window = new BrowserWindow({ show: true, width: 1100, height: 700, useContentSize: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  for (const theme of ['light', 'dark']) for (const [width, height] of [[238, 680], [360, 700], [620, 700], [1100, 700], [900, 420]]) {
    nativeTheme.themeSource = theme;
    const name = `${theme}-${width}x${height}`;
    window.setMinimumSize(200, 200);
    window.setContentSize(width, height);
    await window.loadURL(`http://127.0.0.1:${server.address().port}/?theme=${theme}`);
    await until(`document.querySelector('iframe')?.contentDocument?.querySelectorAll('#shortcuts a').length===12`, 'sites');
    assert.equal(await evaluate(`document.querySelectorAll('button').length`), 0, 'Nothing floats over the page');
    assert.deepEqual(await overlaps(), [], `${name}: nothing overlaps`);
    assert(await page(`d.documentElement.scrollWidth<=d.documentElement.clientWidth`), `${name}: no sideways scroll`);
    await shot(name);
    await page(`(d.querySelector('#toggle-sites').click(),1)`);
    assert.deepEqual(await overlaps(), [], `${name}: nothing overlaps when expanded`);
    await page(`(d.querySelector('#toggle-sites').click(),d.querySelector('#customize').scrollIntoView(),d.querySelector('#customize').click(),1)`);
    await wait(100);
    const box = await page(`d.querySelector('#settings').getBoundingClientRect().toJSON()`);
    assert(box.left >= 0 && box.right <= width && box.top >= 0 && box.bottom <= height, `${name}: settings fit ${JSON.stringify(box)}`);
    await shot(`${name}-customize`);
    await page(`(d.querySelector('#preferences').click(),1)`);
    await until(`window.opened.join()==='appearance'`, 'Preferences open');
  }
  for (const theme of ['light', 'dark']) {
    nativeTheme.themeSource = theme;
    window.setContentSize(238, 680);
    await window.loadURL(`http://127.0.0.1:${server.address().port}/?theme=${theme}&page=blank`);
    await until(`!!document.querySelector('.browser-start-blank button')`, 'blank page');
    await shot(`${theme}-blank`);
    await evaluate(`document.querySelector('.browser-start-blank button').click()`);
    await until(`window.opened.join()==='appearance'`, 'Preferences open from blank');
  }
  console.log(`PASS: start page layout. Captures: ${out}`);
})().then(() => finish(0)).catch(error => { console.error(error); finish(1); });
function finish(code) {
  if (window && !window.isDestroyed()) window.destroy();
  server.close();
  fs.rmSync(directory, { recursive: true, force: true });
  app.exit(code);
}
