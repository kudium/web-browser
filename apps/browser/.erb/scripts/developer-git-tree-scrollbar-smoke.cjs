// Disposable production-component check of Git actions beside native scrollbars.
const { app, BrowserWindow } = require('electron');
const { buildSync } = require('esbuild');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert/strict');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-git-scrollbar-'));
app.setPath('userData', path.join(directory, 'profile'));
buildSync({
  stdin: {loader:'tsx',resolveDir:process.cwd(),contents:`
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {Theme} from '@radix-ui/themes';
    import {DeveloperGitTree} from './src/components/UI/DeveloperGitTree';
    import {DeveloperGitWorkspace} from './src/components/UI/DeveloperGitWorkspace';
    import './src/renderer/index.css';
    const root=createRoot(document.getElementById('root'));
    const files=Array.from({length:106},(_,i)=>({path:'touchbox/src/very-long-file-name-for-a-readable-action-'+i+'.tsx',side:'unstaged',repository:'touchbox',status:'M'}));
    window.moves=[];
    window.renderTree=(appearance,busy=false)=>root.render(<Theme appearance={appearance}><div style={{height:'100vh',display:'flex',padding:12,boxSizing:'border-box'}}><div className="developer-project-git-open" style={{flex:1,minWidth:0,minHeight:0,display:'flex',flexDirection:'column'}}><DeveloperGitWorkspace preview={null} changes={<DeveloperGitTree state={{version:'a'.repeat(64),branch:'main',ahead:0,behind:0,outsideStaged:0,conflicts:false,staged:[],unstaged:files}} busy={busy} onSelect={()=>{}} onMove={(side,paths)=>window.moves.push({side,paths})}/>}/></div></div></Theme>);
    window.renderTree('dark');
  `},
  bundle:true,platform:'browser',outfile:path.join(directory,'fixture.js'),
  loader:{'.woff2':'dataurl','.svg':'dataurl','.png':'dataurl'},
});
fs.writeFileSync(path.join(directory,'index.html'),'<link rel="stylesheet" href="fixture.css"><div id="root"></div><script src="fixture.js"></script>');
let window;
const run = code => window.webContents.executeJavaScript(code);
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));
const until = async code => {
  for(let i=0;i<80;i++) { if(await run(`Boolean(${code})`)) return; await wait(30); }
  console.log(await run(`(()=>{const v=document.querySelector('.developer-git-tree-viewport');return {labels:[...document.querySelectorAll('.developer-git-tree-label')].map(n=>({text:n.textContent,expanded:n.getAttribute('aria-expanded')})),height:v?.clientHeight,scrollHeight:v?.scrollHeight,hostHeight:document.querySelector('.developer-git-tree')?.clientHeight};})()`));
  throw Error('Timeout: '+code);
};
const capture = async name => fs.writeFileSync(path.join(directory,name+'.png'),(await window.capturePage()).toPNG());
const checkBounds = () => run(`(()=>{
  const viewport=document.querySelector('.developer-git-tree-viewport');
  const edge=viewport.getBoundingClientRect().right-Math.max(16,viewport.offsetWidth-viewport.clientWidth);
  const rows=[...viewport.querySelectorAll('.developer-git-tree-row')];
  return {safe:rows.every(row=>row.querySelector('.developer-git-move').getBoundingClientRect().right<=edge-4),horizontal:viewport.scrollWidth>viewport.clientWidth+1,rows:rows.length};
})()`);
(async()=>{
  await app.whenReady();
  window=new BrowserWindow({show:false,width:900,height:420,useContentSize:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  await window.loadFile(path.join(directory,'index.html'));
  window.show();window.focus();window.webContents.focus();
  for(const width of [900,360,240]) {
    window.setContentSize(width,420);
    for(const appearance of ['light','dark']) {
      await run(`window.renderTree(${JSON.stringify(appearance)})`);
      await until(`document.querySelector('.developer-git-tree-viewport') && document.querySelector('.radix-themes').classList.contains(${JSON.stringify(appearance)})`);
      await wait(100);
      // Match the screenshot's collapsed repository, then exercise overflowing file rows.
      await run(`[...document.querySelectorAll('.developer-git-tree-label[aria-expanded=true]')].filter(node=>node.textContent.includes('touchbox')).forEach(node=>node.click())`);
      let bounds=await checkBounds();
      assert(bounds.safe,'Collapsed actions stay clear of scrollbar');
      await capture(width+'-'+appearance+'-collapsed');
      await run(`[...document.querySelectorAll('.developer-git-tree-label')].find(node=>node.textContent.includes('touchbox')).click()`);
      await until(`[...document.querySelectorAll('.developer-git-tree-label')].some(node=>node.textContent.includes('src'))`);
      await run(`[...document.querySelectorAll('.developer-git-tree-label')].find(node=>node.textContent.startsWith('src') && node.getAttribute('aria-expanded')==='false')?.click()`);
      await until(`document.querySelector('.developer-git-tree-viewport').scrollHeight>document.querySelector('.developer-git-tree-viewport').clientHeight`);
      bounds=await checkBounds();
      if(width<900) {
        assert(bounds.horizontal,'Long files have horizontal overflow at narrow widths');
        await run(`document.querySelector('.developer-git-tree-viewport').scrollLeft=10000`);
        await wait(60);
        assert(await run(`document.querySelector('.developer-git-tree-viewport').scrollLeft>0`),'File list scrolls horizontally');
        assert((await checkBounds()).safe,'Actions stay clear of scrollbar at the right end');
        await capture(width+'-'+appearance+'-horizontal');
        await run(`document.querySelector('.developer-git-tree-viewport').scrollLeft=0`);
        await wait(60);
      } else assert(bounds.safe,'Normal-width actions stay clear of scrollbar');
      const row=await run(`(()=>{const node=[...document.querySelectorAll('.developer-git-tree-row')].find(node=>node.querySelector('.developer-git-tree-label').title);const r=node.getBoundingClientRect();return {x:Math.round(r.left+60),y:Math.round(r.top+r.height/2)};})()`);
      await run(`window.labelBounds=document.querySelector('.developer-git-tree-label[title]').getBoundingClientRect().width`);
      window.webContents.sendInputEvent({type:'mouseMove',...row});
      await wait(60);
      assert(await run(`document.querySelector('.developer-git-tree-label[title]').getBoundingClientRect().width===window.labelBounds`),'Hover retains text width');
      await capture(width+'-'+appearance+'-hover');
      await run(`document.querySelector('.developer-git-tree-label[title]').closest('.developer-git-tree-row').querySelector('.developer-git-move').focus()`);
      await capture(width+'-'+appearance+'-focus');
      await run(`document.activeElement.click()`);
      assert(await run('window.moves.at(-1).paths.length===1'),'File action remains clickable');
      await run(`window.renderTree(${JSON.stringify(appearance)},true)`);
      await until(`document.querySelector('.developer-git-move').disabled`);
      await capture(width+'-'+appearance+'-disabled');
      await run(`document.querySelector('.developer-git-tree-viewport').scrollTop=10000`);
      await wait(80);
      await run(`document.querySelector('.developer-git-tree-viewport').scrollLeft=10000`);
      await wait(60);
      assert((await checkBounds()).safe,'Actions stay clear after scrolling both axes');
      await capture(width+'-'+appearance+'-scrolled');
      await run(`document.querySelector('.developer-git-tree-viewport').scrollTop=0;document.querySelector('.developer-git-tree-viewport').scrollLeft=0;window.renderTree(${JSON.stringify(appearance)},false)`);
      await wait(80);
    }
  }
  console.log('PASS: collapsed/expanded long rows, hover/focus, disabled actions and scrolling at 240/360/900px in light/dark. Evidence: '+directory);
  window.destroy();app.quit();
})().catch(error=>{console.error(error);app.exit(1);});
