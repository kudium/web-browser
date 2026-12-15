// Exercise production scripts and terminal UI against the real JSON recovery paths.
const { app, BrowserWindow, ipcMain } = require('electron');
const { build, buildSync } = require('esbuild');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert/strict');
const directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-workspace-loading-')));
const output = process.env.KUDIUM_WORKSPACE_LOADING_EVIDENCE || directory;
fs.mkdirSync(output, { recursive: true });
app.setPath('userData', path.join(directory, 'profile'));
fs.mkdirSync(app.getPath('userData'), { recursive: true });
const folder = path.join(directory, 'Atlas Studio');
fs.mkdirSync(path.join(folder, 'web'), { recursive: true });
const marker = path.join(folder, 'must-not-run');
fs.writeFileSync(path.join(folder, 'kudium.workspace.json'), JSON.stringify({ version: 1, scripts: [
  { id: 'browser', name: 'dev:browser', command: 'npm run dev:browser' },
  { id: 'web', name: 'dev:web', command: `touch ${marker}` },
], terminals: [{ name: 'Browser', cwd: '.' }, { name: 'Web', cwd: 'web' }] }));
fs.writeFileSync(path.join(app.getPath('userData'), 'developer-projects.json'), JSON.stringify({ group: folder }));
let window, terminals;
(async () => {
await build({ stdin: { loader: 'ts', resolveDir: process.cwd(), contents: `
  export {projectAction} from './src/main/developerProject';
  export {projectScripts} from './src/main/projectScripts';
  export {ProjectTerminals} from './src/main/projectTerminal';
` }, bundle: true, platform: 'node', outfile: path.join(directory, 'runtime.cjs'), external: ['electron'], plugins: [{ name: 'fixture-boundaries', setup(build) {
  build.onLoad({ filter: /\/main\/preferences\.ts$/ }, () => ({ contents: 'export const getBrowserPreferences=()=>({writeBrowserInstructions:false});', loader: 'ts' }));
  build.onResolve({ filter: /^node-pty$/ }, () => ({ path: 'node-pty', namespace: 'no-shells' }));
  build.onLoad({ filter: /.*/, namespace: 'no-shells' }, () => ({ contents: "export const spawn=()=>{globalThis.__fixtureShellStarts=(globalThis.__fixtureShellStarts||0)+1;return {pid:0,onData:()=>({dispose(){}}),onExit:()=>({dispose(){}}),resize(){},write(){},kill(){}}};", loader: 'js' }));
} }] });
const { projectAction, projectScripts, ProjectTerminals } = require(path.join(directory, 'runtime.cjs'));
fs.writeFileSync(path.join(directory, 'preload.cjs'), `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('electron',{siteDeveloper:{project:(...args)=>ipcRenderer.invoke('project',...args),scripts:(...args)=>ipcRenderer.invoke('scripts',...args),terminal:(...args)=>ipcRenderer.invoke('terminal',...args),onTerminal:()=>()=>{},editors:async()=>({editors:[]})}});`);
buildSync({ stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
  import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
  import '@radix-ui/themes/styles.css';import './src/renderer/index.css';
  import {DeveloperProjectSection} from './src/components/UI/DeveloperProjectSection';
  import {DeveloperTerminal} from './src/components/UI/DeveloperTerminal';
  const theme=new URLSearchParams(location.search).get('theme');
  function Preview(){const [open,setOpen]=useState(0);return <Theme appearance={theme}><div className="ai-sidebar" style={{width:'100%',height:'100vh',border:0}}><DeveloperProjectSection sourceId="fixture" active onOpenTerminal={()=>setOpen(n=>n+1)} /><DeveloperTerminal group="group" active={!!open} openRequest={open}/></div></Theme>;}createRoot(document.getElementById('root')).render(<Preview/>);
` }, bundle: true, platform: 'browser', outfile: path.join(directory, 'fixture.js'), loader: { '.woff2': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' } });
fs.writeFileSync(path.join(directory, 'index.html'), '<link rel="stylesheet" href="fixture.css"><div id="root"></div><script src="fixture.js"></script>');
const run = code => window.webContents.executeJavaScript(code);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const click = async label => {
  const point = await run(`(()=>{const r=document.querySelector('[aria-label="${label}"]').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
  window.webContents.sendInputEvent({ type: 'mouseMove', ...point });
  window.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...point });
  window.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...point });
};
const until = async code => { for (let i = 0; i < 100; i++) { if (await run(`Boolean(${code})`)) return; await pause(30); } console.error(await run('document.body.innerText')); throw Error('Timed out: ' + code); };
  await app.whenReady();
  window = new BrowserWindow({ show: false, width: 700, height: 540, useContentSize: true, webPreferences: { preload: path.join(directory, 'preload.cjs'), sandbox: true, contextIsolation: true } });
  terminals = new ProjectTerminals(window, () => folder);
  ipcMain.handle('project', () => projectAction(window, 'group', 'get', () => {}));
  ipcMain.handle('scripts', (_event, _source, request) => { assert.equal(request.action, 'list'); return { scripts: projectScripts('group', folder, request) }; });
  ipcMain.handle('terminal', (_event, group, request) => terminals.request(group, request));
  for (const width of [700, 360]) for (const theme of ['light', 'dark']) {
    terminals.dispose(); terminals=new ProjectTerminals(window,()=>folder); globalThis.__fixtureShellStarts=0;
    window.setContentSize(width, 540); await window.loadFile(path.join(directory, 'index.html'), { query: { theme } });
    window.show(); window.focus(); window.webContents.focus();
    await until(`document.querySelector('[aria-label="Scripts"]')&&!document.querySelector('[aria-label="Scripts"]').disabled`);
    await pause(100);
    assert(terminals.request('group', { action: 'list' }).tabs.every(tab => tab.restored && !tab.running));
    assert.equal(globalThis.__fixtureShellStarts,0,'Loading must not start shells');
    await click('Terminal');
    await until(`document.querySelector('[role="tablist"]')`);
    assert.deepEqual(await run(`[...document.querySelectorAll('[role="tab"]')].map(node=>node.textContent)`), ['Browser', 'Webweb']);
    await pause(250);
    await click('Scripts');
    await until(`document.querySelector('[role="menu"]')`);
    await pause(180);
    await until(`document.querySelector('[role="menu"]')`);
    window.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Home' });
    window.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Home' });
    await pause(80);
    assert(await run(`document.activeElement.textContent.includes('dev:browser')`));
    await until(`document.querySelector('[role="tooltip"]')`);
    assert(await run(`document.querySelector('[role="tooltip"]').textContent.includes('npm run dev:browser')`));
    assert(await run(`Boolean(document.querySelector('[title^="Web · web"]'))`));
    const text = await run(`document.querySelector('[role="menu"]').innerText`);
    assert(text.includes('dev:browser') && text.includes('dev:web'), text);
    assert(!fs.existsSync(marker));
    fs.writeFileSync(path.join(output, width + '-' + theme + '.png'), (await window.capturePage()).toPNG());
  }
  assert.deepEqual(terminals.definitions('group'), [{ name: 'Browser', cwd: '.' }, { name: 'Web', cwd: 'web' }]);
  console.log('PASS: JSON scripts and stopped terminal definitions loaded through real main-process paths, production light/dark UI at 700/360px. Evidence: ' + output);
  terminals.dispose(); window.destroy(); app.quit();
})().catch(error => { console.error(error); terminals?.dispose(); app.exit(1); });
