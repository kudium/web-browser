// Production preview components/styles with fictional tabs in disposable Electron windows.
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-favorite-preview-'));
app.setPath('userData', path.join(root, 'profile'));
const build = require('esbuild').build({
  stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import '@radix-ui/themes/styles.css';import './src/renderer/index.css';
import {AnchoredTabPreview} from './src/components/UI/AnchoredTabPreview';import {TabHoverPreview} from './src/components/UI/TabHoverPreview';
const query=new URLSearchParams(location.search),anchor=document.querySelector('#anchor'),noop=()=>{};
document.querySelector('#favorite-layout').dataset.layout=query.get('layout')||'icons';
window.electron={platform:'darwin'};
const entries=[{id:'reference-one',title:'Design system',detail:'studio.example',icon:''},{id:'reference-two',title:'Typography',detail:'studio.example',icon:''}];
const tab={id:'favorite',name:'Atlas Studio',sessionId:'studio',sessionName:'Atlas Studio',sessionSlug:'atlas-studio',url:'https://studio.example/',icon:''};
createRoot(document.querySelector('#root')).render(<Theme appearance={query.get('theme')}>
{query.get('mode')==='single'?<TabHoverPreview enabled blocked={false} scope="fixture" tabs={[tab]} states={{}} thumbnails={{}} isAllowed={()=>true}/>:
<AnchoredTabPreview target={{kind:'session',id:'studio',anchor,interaction:query.get('mode')}} title="Atlas Studio" entries={entries} selectedId="reference-one" onSelect={noop} onRemove={noop} onNewTab={noop} onBack={noop} onClose={noop} onEnter={noop} onLeave={noop}/>}</Theme>);
` }, bundle: true, platform: 'browser', outfile: path.join(root, 'entry.js'), define: { 'process.env.NODE_ENV': '"production"' },
});
fs.writeFileSync(path.join(root, 'index.html'), '<meta charset="utf-8"><link rel="stylesheet" href="entry.css"><div class="workspace" style="display:block;height:100vh"><div id="favorite-layout" class="favorites-space-layout"><div class="favorites-grid" style="position:absolute;left:16px;top:80px;width:200px"><button id="anchor" data-tab-hover-id="favorite" style="width:56px;height:44px">Studio</button></div></div><div id="root"></div></div><script src="entry.js"></script>');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
  await build; await app.whenReady();
  const win = new BrowserWindow({ show: true, webPreferences: { backgroundThrottling: false } });
  win.webContents.on('console-message', (_event, _level, message) => console.error('Renderer:', message));
  const run = code => win.webContents.executeJavaScript(code);
  win.webContents.debugger.attach('1.3');
  const move = (x,y) => win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseMoved',x,y});
  try {
    for (const theme of ['light','dark']) for (const width of [900,360]) for (const layout of ['icons','list']) for (const mode of ['single','hover','keyboard']) {
      win.setContentSize(width,640);
      await win.loadFile(path.join(root,'index.html'),{query:{theme,mode,layout}}); win.focus(); win.webContents.focus(); await wait(150);
      if (mode==='single') {
        await run("document.querySelector('.favorites-grid').style.zIndex='1'");
        const anchor = await run("(()=>{const r=document.querySelector('#anchor').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()");
        assert.equal(await run(`document.elementFromPoint(${anchor.x},${anchor.y})?.id`), 'anchor');
        await move(width-20,600); await move(anchor.x,anchor.y); await wait(260);
      }
      const popup=mode==='single'?'.tab-hover-preview':'.anchored-tab-preview';
      for(let i=0;i<40&&!await run(`!!document.querySelector('${popup}')`);i++)await wait(25);
      assert(await run(`!!document.querySelector('${popup}')`), `Preview rendered: ${width}/${theme}/${mode}`);
      const metrics=await run(`(()=>{const popup=document.querySelector('${popup}'),p=popup.getBoundingClientRect(),a=document.querySelector('#anchor').getBoundingClientRect(),g=document.querySelector('.favorites-grid').getBoundingClientRect();return{gridRight:g.right,side:popup.dataset.side,top:p.top,left:p.left,right:p.right,bottom:p.bottom,anchorBottom:a.bottom,anchorLeft:a.left,anchorRight:a.right,anchorTop:a.top}})()`);
      const side=width===900||(layout==='list'&&mode==='single')?'right':'bottom';
      assert.equal(metrics.side,side,'Favorites previews open beside the sidebar when there is room');
      // Icon tiles open past the whole Favorites column, level with the tile, so the
      // popup never covers neighbouring favorites or the group list below them.
      if(side==='right'&&layout==='icons')assert(metrics.left>=metrics.gridRight+5&&Math.abs(metrics.top-metrics.anchorTop)<=1,'Icon preview opens beside the Favorites column: '+JSON.stringify(metrics));
      else if(side==='right')assert(metrics.left>=metrics.anchorRight+5&&Math.abs(metrics.top-metrics.anchorTop)<=1,'Popup anchors beside its favorite row: '+JSON.stringify(metrics));
      else assert(metrics.top>=metrics.anchorBottom+5&&Math.abs(metrics.left-metrics.anchorLeft)<=1,'Popup anchors below its favorite item: '+JSON.stringify(metrics));
      assert(metrics.left>=8&&metrics.right<=width-8+1&&metrics.bottom<=640-8+1,'Popup fits the viewport');
      if(mode==='keyboard')assert.equal(await run('document.activeElement.getAttribute("aria-label")'),'Search preview');
      fs.writeFileSync(path.join(root,`${width}-${theme}-${layout}-${mode}.png`),(await win.capturePage()).toPNG());
      if(mode==='hover') {
        await move(metrics.left+40,metrics.top+80); await wait(60);
        fs.writeFileSync(path.join(root,`${width}-${theme}-${layout}-row-hover.png`),(await win.capturePage()).toPNG());
        await run("document.querySelector('.tab-preview-row button').focus()");
        fs.writeFileSync(path.join(root,`${width}-${theme}-${layout}-row-focus.png`),(await win.capturePage()).toPNG());
      }
    }
    // A normal sidebar anchor still opens alongside the row when space permits.
    win.setContentSize(900,640); await win.loadFile(path.join(root,'index.html'),{query:{theme:'light',mode:'hover'}}); await wait(150);
    await run("document.querySelector('.favorites-grid').classList.remove('favorites-grid');window.dispatchEvent(new Event('resize'))"); await wait(100);
    assert.equal(await run("document.querySelector('.anchored-tab-preview').dataset.side"),'right');
    console.log('PASS 24 production preview layouts: list rows and icon tiles beside the Favorites column with a below fallback in narrow windows, light/dark, 900/360px, hover and keyboard focus; ordinary sidebar side placement retained. Evidence: '+root);
  } finally { win.destroy(); app.quit(); }
})().catch(error=>{console.error(error);app.exit(1)});
