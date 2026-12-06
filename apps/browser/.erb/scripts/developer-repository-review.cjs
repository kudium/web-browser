// Production repository controls in disposable Electron. No network or user repositories.
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert/strict');
const project = path.resolve(__dirname, '../..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-repository-ui-'));
const out = process.env.KUDIUMBROWSER_SMOKE_OUTPUT || path.join(project, 'release/local-ui-smoke-repository');
fs.mkdirSync(out, { recursive: true });
app.setPath('userData', path.join(root, 'profile'));
fs.writeFileSync(path.join(root, 'entry.tsx'), `
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme,IconButton} from '@radix-ui/themes';
import '@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';import {DeveloperRepositoryActions} from '${project}/src/components/UI/DeveloperRepositoryActions';
window.calls=[];window.changed=0;window.electron={browser:{nativeMenu:async items=>{window.menu=items;return null},tooltip:async()=>{}},overlay:async()=>{}};
const version='a'.repeat(64);const info={branch:'feature/review-the-long-branch-name',version,url:'https://github.com/team/repo',pullsUrl:'https://github.com/team/repo/pulls',branchesUrl:'https://github.com/team/repo/branches',pullRequest:{number:42,title:'Review the AI changes',draft:false,checks:'passing',review:'APPROVED',head:'a'.repeat(40)}};
const request=async input=>{window.calls.push(input);await new Promise(resolve=>setTimeout(resolve,80));if(input.action==='repository-info')return {repositoryInfo:info};if(input.action==='branches')return {repositoryInfo:info,branches:[{name:info.branch,current:true},{name:'main',current:false}]};return {};};
createRoot(document.getElementById('root')).render(<Theme appearance={new URLSearchParams(location.search).get('theme')}><div className="ai-sidebar" style={{width:'100%',minWidth:0,height:'100vh',padding:8,boxSizing:'border-box'}}><div className="developer-git"><div className="developer-git-toolbar" data-project-heading><div className="developer-project-heading"><div className="developer-project-copy"><strong>Project</strong><span className="developer-project-alias"><span>@project</span><button aria-label="Copy alias">⧉</button></span></div></div><DeveloperRepositoryActions state={{branch:info.branch,head:info.pullRequest.head,version,ahead:2,behind:0,staged:[],unstaged:[],outsideStaged:0,conflicts:false}} active disabled={false} requestGit={request} onChanged={()=>window.changed++} onError={error=>window.error=error} onHistory={()=>{}}/><IconButton size="1" aria-label="Refresh Git">↻</IconButton><IconButton size="1" aria-label="Push">↑</IconButton></div><textarea style={{minWidth:0,maxWidth:"100%"}} aria-label="Commit draft" defaultValue="Keep this draft"/></div></div></Theme>);
`);
fs.writeFileSync(path.join(root, 'index.html'), '<link rel="stylesheet" href="entry.css"><div id="root"></div><script src="entry.js"></script>');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  await require(path.join(project, 'node_modules/esbuild')).build({ entryPoints: [path.join(root, 'entry.tsx')], bundle: true, platform: 'browser', outfile: path.join(root, 'entry.js'), nodePaths: [path.join(project, 'node_modules')], loader: { '.woff2': 'dataurl' } });
  const window = new BrowserWindow({ show: false, webPreferences: { contextIsolation: false } });
  const js = code => window.webContents.executeJavaScript(code);
  const until = async code => { for (let i = 0; i < 100; i++) { if (await js(code)) return; await pause(30); } throw new Error('Timeout: ' + code); };
  const checks = [];
  for (const width of [240, 420, 900]) for (const theme of ['light', 'dark']) {
    window.setContentSize(width, 640); await window.loadFile(path.join(root, 'index.html'), { query: { theme } });
    await until("!!document.querySelector('[aria-label=\"Open PR #42\"]:not(:disabled)')");
    const geometry = await js("(()=>{const toolbar=document.querySelector('.developer-git-toolbar'),r=toolbar.getBoundingClientRect();return {height:r.height,overflow:document.documentElement.scrollWidth>innerWidth,controlsFit:[...toolbar.querySelectorAll('button')].every(b=>b.getBoundingClientRect().right<=innerWidth)}})()");
    assert(geometry.height <= 28 && !geometry.overflow && geometry.controlsFit, JSON.stringify({width,theme,geometry}));
    fs.writeFileSync(path.join(out, width+'-'+theme+'-header.png'), (await window.webContents.capturePage()).toPNG());
    const before = await js('window.calls.length'); await js("document.querySelector('[aria-label=Repository]').click()"); await until('!!window.menu');
    assert.equal(await js('window.calls.length'), before, 'Opening Repository performs no reads');
    await js("document.querySelector('[aria-label=Branches]').click()"); await until("[...document.querySelectorAll('.developer-git-branches button')].some(b=>b.textContent==='main')");
    const dialogBounds=await js("document.querySelector('[role=dialog]').getBoundingClientRect().toJSON()");assert(dialogBounds.left>=0&&dialogBounds.right<=width&&dialogBounds.bottom<=640,'Branch dialog fits the viewport');
    fs.writeFileSync(path.join(out, width+'-'+theme+'-branches.png'), (await window.webContents.capturePage()).toPNG());
    await js("[...document.querySelectorAll('.developer-git-branches button')].find(b=>b.textContent==='main').click()"); await until('window.changed===1');
    assert.equal(await js("document.querySelector('textarea').value"), 'Keep this draft');
    assert.equal(await js('window.calls.find(call=>call.action===\"switch-branch\").branch'), 'main');
    checks.push({ width, theme, ...geometry });
  }
  fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2));
  console.log('PASS: 6 compact repository headers, lazy menus, branch dialogs and retained drafts.');
  window.destroy(); app.quit();
}).catch(error => { console.error(error); app.exit(1); });
app.on('will-quit', () => fs.rmSync(root, { recursive: true, force: true }));
