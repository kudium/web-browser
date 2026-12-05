// Real Chromium form activation through BrowserWelcome's production sandbox.
// Run from apps/browser: env -u ELECTRON_RUN_AS_NODE npx electron .erb/scripts/start-page-search-smoke.cjs
const { app, BrowserWindow } = require('electron');
const { build, buildSync } = require('esbuild');
const assert = require('assert/strict');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-start-search-'));
app.setPath('userData', path.join(directory, 'profile'));
const output = buildSync({ entryPoints: ['../web/src/new-tab.ts'], bundle: true, write: false, platform: 'node', format: 'cjs' });
const template = { exports: {} };
new Function('module', output.outputFiles[0].text)(template);
const fixture = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserWelcome} from './src/components/UI/BrowserWelcome';
window.navigations=[];
localStorage.setItem('kudiumbrowser-search-engine','duckduckgo');
createRoot(document.getElementById('root')).render(<BrowserWelcome accentColor="#3178c6" onNavigate={url=>window.navigations.push(url)}/>);
`;
const bundle = build({ stdin: { contents: fixture, loader: 'tsx', resolveDir: process.cwd() }, bundle: true,
  platform: 'browser', define: { 'process.env.NODE_ENV': '"development"' }, loader: { '.png': 'dataurl' },
  outfile: path.join(directory, 'fixture.js'), plugins: [{ name: 'preferences', setup(build) {
    build.onResolve({ filter: /browser\/client$/ }, () => ({ path: 'preferences', namespace: 'fixture' }));
    build.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: `export const browser={preferences:async()=>({setupCompleted:true,startPage:'kudium'}),onPreferences:()=>()=>{}};` }));
  } }] });
const server = http.createServer((request, response) => {
  const pathname = new URL(request.url, 'http://localhost').pathname;
  if (pathname === '/kudium-new-tab') {
    response.setHeader('Content-Type', 'text/html');
    response.end(template.exports.newTabPage());
  } else if (pathname === '/fixture.js') {
    response.setHeader('Content-Type', 'application/javascript');
    response.end(fs.readFileSync(path.join(directory, 'fixture.js')));
  } else if (['/assets/new-tab.css', '/assets/new-tab.js'].includes(pathname)) {
    response.setHeader('Content-Type', pathname.endsWith('.css') ? 'text/css' : 'application/javascript');
    response.end(fs.readFileSync(path.join('../web/public', path.basename(pathname))));
  } else {
    response.setHeader('Content-Type', 'text/html');
    response.end('<!doctype html><style>body{margin:0}iframe{width:100%;height:700px;border:0}</style><div id="root"></div><script src="/fixture.js"></script>');
  }
});
let window;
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
const click = async selector => {
  const point = await evaluate(`(()=>{const frame=document.querySelector('iframe');const outer=frame.getBoundingClientRect();const rect=frame.contentDocument.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:Math.round(outer.left+rect.left+rect.width/2),y:Math.round(outer.top+rect.top+rect.height/2)}})()`);
  window.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...point });
  window.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...point });
  await wait(30);
};
const search = async (query, activation, expected) => {
  const count = await evaluate('window.navigations.length');
  await evaluate(`document.querySelector('iframe').contentDocument.querySelector('input').value=''`);
  await click('input');
  await window.webContents.insertText(query);
  if (activation === 'Enter') {
    window.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' });
    window.webContents.sendInputEvent({ type: 'char', keyCode: '\r' });
    window.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' });
  } else await click('button[type="submit"]');
  await until(`window.navigations.length>${count}`, `${activation} submits ${query}`);
  assert.equal(await evaluate(`window.navigations[${count}]`), expected);
};
(async () => {
  await app.whenReady();
  await bundle;
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  window = new BrowserWindow({ show: true, width: 1100, height: 800,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  await window.loadURL(`http://127.0.0.1:${server.address().port}/`);
  await until(`!!document.querySelector('iframe')?.contentDocument?.querySelector('input')`, 'start page loads');
  await until(`document.querySelector('iframe').contentDocument.readyState==='complete'`, 'start page script loads');
  window.focus();
  await search('browser tips', 'Enter', 'https://duckduckgo.com/?q=browser%20tips');
  await evaluate(`localStorage.setItem('kudiumbrowser-search-engine','bing')`);
  await search('button search', 'Go', 'https://www.bing.com/search?q=button%20search');
  await evaluate(`localStorage.setItem('kudiumbrowser-search-engines',JSON.stringify([{id:'custom',name:'Custom',url:'https://search.example.com/?q=%s'}]));localStorage.setItem('kudiumbrowser-search-engine','custom')`);
  await search('custom keyboard', 'Enter', 'https://search.example.com/?q=custom%20keyboard');
  await search('custom button', 'Go', 'https://search.example.com/?q=custom%20button');
  await search('http://localhost:8989/', 'Enter', 'http://localhost:8989/');
  console.log(JSON.stringify({ passed: true, checks: ['native Enter', 'native Go click', 'changed default engine', 'custom engine with both controls', 'direct HTTP URL'] }));
})().then(() => finish(0)).catch(error => { console.error(error); finish(1); });
function finish(code) {
  if (window && !window.isDestroyed()) window.destroy();
  server.close();
  fs.rmSync(directory, { recursive: true, force: true });
  app.exit(code);
}
