// Render the production Developer links menu with disposable project metadata.
const { app, BrowserWindow } = require('electron');
const { buildSync } = require('esbuild');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert/strict');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-project-links-'));
const output = process.env.KUDIUM_PROJECT_LINKS_EVIDENCE || directory;
fs.mkdirSync(output, { recursive: true });
app.setPath('userData', path.join(directory, 'profile'));
buildSync({
  stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {Theme} from '@radix-ui/themes';
    import '@radix-ui/themes/styles.css';
    import './src/renderer/index.css';
    import {DeveloperProjectSection} from './src/components/UI/DeveloperProjectSection';
    const params=new URLSearchParams(location.search);
    const state=params.get('state');
    const links=state==='empty'?[]:[
      {id:'file:kudium.workspace.json',label:'kudium.workspace.json',path:'kudium.workspace.json'},
      {id:'file:.kudium/project.md',label:'Project knowledge',path:'.kudium/project.md'},
      {id:'repository',label:'GitHub repository',url:'https://github.com/atlas/studio'},
      ...Array.from({length:state==='many'?40:3},(_,i)=>({id:'repository:'+i,label:i===0?'services/customer-experience-platform-with-a-long-folder-name/api':'packages/'+['website','design-system','worker'][i%3]+'-'+i,url:'https://github.com/atlas/package-'+i})),
    ];
    window.calls=[];
    window.electron={siteDeveloper:{
      project:async(id,action)=>{window.calls.push(action);return {name:'Atlas Studio',path:'/projects/atlas',available:state!=='unavailable',workspacePending:state==='pending',workspaceError:state==='invalid'?{message:'kudium.workspace.json:4:5: Invalid workspace manifest: project has an unsupported key',line:4,column:5}:undefined,links};},
      editors:async()=>({editors:[]}),scripts:async()=>({scripts:[]}),
      files:async(id,request)=>{window.calls.push(request.action+':'+request.path);return request.action==='preview'?{path:request.path,file:{name:request.path.split('/').pop(),path:request.path,size:30,text:'# Atlas Studio\\nProject knowledge',version:'a'.repeat(64)}}:{path:request.path,entries:[]};},
    }};
    createRoot(document.getElementById('root')).render(<Theme appearance={params.get('theme')}><div className="ai-sidebar" style={{height:'100vh',width:'100%',border:0}}><div className="developer-sidebar-pages"><DeveloperProjectSection sourceId="links" active /></div></div></Theme>);
  ` },
  bundle: true, platform: 'browser', outfile: path.join(directory, 'fixture.js'),
  loader: { '.woff2': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' },
});
fs.writeFileSync(path.join(directory, 'index.html'), '<link rel="stylesheet" href="fixture.css"><div id="root"></div><script src="fixture.js"></script>');
let window;
const run = code => window.webContents.executeJavaScript(code);
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async code => {
  for (let i = 0; i < 100; i++) { if (await run(`Boolean(${code})`)) return; await pause(25); }
  console.error(await run(`({calls:window.calls,text:document.body.innerText.slice(-2000)})`));
  await shot('failed');
  throw new Error('Timed out: ' + code);
};
const shot = async name => fs.writeFileSync(path.join(output, name + '.png'), (await window.capturePage()).toPNG());
async function menu() {
  const point = await run(`(()=>{const r=document.querySelector('[aria-label="Project links"]').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
  window.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...point });
  window.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...point });
  await until(`document.querySelector('[role="menu"]')`);
}
(async () => {
  await app.whenReady();
  window = new BrowserWindow({ show: false, width: 900, height: 540, useContentSize: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  const checks = [];
  for (const width of [900, 360, 240]) for (const theme of ['light', 'dark']) for (const state of ['normal', 'many', 'empty', 'unavailable', 'pending', 'invalid']) {
    window.setContentSize(width, 540);
    await window.loadFile(path.join(directory, 'index.html'), { query: { theme, state } });
    window.show(); window.focus(); window.webContents.focus();
    await until(`document.querySelector('[aria-label="Project links"]')`);
    await pause(80);
    if (state === 'unavailable') {
      assert(await run(`document.querySelector('[aria-label="Project links"]').disabled`));
      await shot(width + '-' + theme + '-' + state);
      continue;
    }
    if (state === 'pending' || state === 'invalid') {
      const label=state==='pending'?'Review project changes':'Project needs attention';
      const point=await run(`(()=>{const r=document.querySelector('[aria-label="${label}"]').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
      window.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});window.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});
      await until(`document.querySelector('[role="status"]')`);await pause(160);
      assert(await run(`document.body.innerText.includes(${JSON.stringify(state==='pending'?'Review changes':'kudium.workspace.json:4:5')})`));
      await shot(width+'-'+theme+'-'+state);
      if(state==='pending') {await run(`[...document.querySelectorAll('button')].find(n=>n.textContent==='Review changes…').click()`);await until(`window.calls.includes('review-workspace')`);}
      continue;
    }
    const before = await run('window.calls.length');
    await menu(); await pause(120);
    assert.equal(await run('window.calls.length'), before, 'Opening links does not load metadata');
    const geometry = await run(`(()=>{const menu=document.querySelector('.developer-project-links-menu'),r=menu.getBoundingClientRect();const nodes=[menu,...menu.querySelectorAll('*')];return {x:r.x,right:r.right,y:r.y,bottom:r.bottom,menuWidth:r.width,horizontal:menu.scrollWidth>menu.clientWidth+1,scrollable:nodes.filter(n=>n.scrollHeight>n.clientHeight+1&&['auto','scroll'].includes(getComputedStyle(n).overflowY)).map(n=>n.className),items:menu.querySelectorAll('[role="menuitem"]').length};})()`);
    assert(geometry.x >= 0 && geometry.right <= width && geometry.y >= 0 && geometry.bottom <= 540, JSON.stringify(geometry));
    assert.equal(geometry.horizontal, false);
    assert(await run(`(()=>{const viewport=document.querySelector('.developer-project-links-menu .rt-ScrollAreaViewport');return viewport.scrollWidth<=viewport.clientWidth+1})()`), 'The shared menu viewport must not scroll horizontally');
    if (state === 'many') assert.equal(geometry.scrollable.length, 1, JSON.stringify(geometry));
    checks.push({ width, theme, state, ...geometry });
    await shot(width + '-' + theme + '-' + state);
    if (state === 'normal') {
      const point = await run(`(()=>{const r=[...document.querySelectorAll('[role="menuitem"]')].find(n=>n.textContent==='Project knowledge').getBoundingClientRect();return {x:Math.round(r.x+20),y:Math.round(r.y+r.height/2)}})()`);
      window.webContents.sendInputEvent({ type: 'mouseMove', ...point }); await pause(60);
      await shot(width + '-' + theme + '-hover');
      window.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Home' }); window.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Home' });
      await pause(60); assert.equal(await run(`document.activeElement.textContent`), 'kudium.workspace.json');
      await shot(width + '-' + theme + '-keyboard');
      await run(`[...document.querySelectorAll('[role="menuitem"]')].find(n=>n.textContent==='Project knowledge').click()`);
      await until(`document.querySelector('[aria-label="Preview of project.md"]')`);
      assert(await run(`window.calls.includes('preview:.kudium/project.md')`));
      await run(`[...document.querySelectorAll('button')].find(n=>n.textContent==='Source').click()`);
      await until(`document.querySelector('.cm-editor')`);
      await shot(width + '-' + theme + '-knowledge-editor');
    }
  }
  fs.writeFileSync(path.join(output, 'checks.json'), JSON.stringify(checks, null, 2));
  console.log('PASS: production project links, normal/narrow, light/dark, hover, keyboard, empty, unavailable, scrolling and editor navigation. Evidence: ' + output);
  window.destroy(); app.quit();
})().catch(error => { console.error(error); app.exit(1); });
