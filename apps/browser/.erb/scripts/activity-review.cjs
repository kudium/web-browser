const {app,BrowserWindow,ipcMain}=require('electron');
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert');
const project=path.resolve(__dirname,'../..');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'activity-review-'));
const out=process.env.ACTIVITY_REVIEW_OUT || path.join(project,'docs/evidence/activity');fs.mkdirSync(out,{recursive:true});
app.setPath('userData',path.join(root,'profile'));app.on('window-all-closed',()=>{});
let mode='normal'; let entries;
const samples=()=>[
{id:'one',title:'Research verdict is ready',message:'Compared three browser automation tools. The note includes a recommendation, tradeoffs, and supporting sources.',source:'ai',noteId:'sample',asRead:false,createdAt:Date.now()-120000},
{id:'two',title:'Price dropped on your watched page',message:'The listed price changed from $129 to $99.',url:'https://example.com',source:'hook',asRead:false,createdAt:Date.now()-3600000},
{id:'three',title:'Page hook completed',message:'No change was detected.',source:'hook',asRead:true,createdAt:Date.now()-86400000}];
ipcMain.handle('activity',(_e,r)=>{if(mode==='error')throw Error('Unavailable');if(r.action==='list')return mode==='empty'?[]:entries;if(r.action==='delete')entries=entries.filter(e=>e.id!==r.id);if(r.action==='readAll')entries=entries.map(e=>({...e,asRead:true}));if(r.action==='read')entries=entries.map(e=>e.id===r.id?{...e,asRead:true}:e);});
fs.writeFileSync(path.join(root,'preload.cjs'),`const{contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('electron',{activity:r=>ipcRenderer.invoke('activity',r),onActivityChanged:()=>()=>{},browser:{tooltip:async()=>{}}});`);
fs.writeFileSync(path.join(root,'entry.tsx'),`import React from 'react';import{createRoot}from'react-dom/client';import{Theme}from'@radix-ui/themes';import'@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';import{ActivityPage}from'${project}/src/components/UI/ActivityPage';import {appearanceStyleRule} from '${project}/src/components/UI/HookVisuals';
import {workspaceThemePreset,matchedPanel} from '${project}/src/browser/workspaceAppearance';
import {resolveAppTheme} from '${project}/src/utils/appTheme';
const theme=resolveAppTheme({color:'iris',appearance:workspaceThemePreset('honey')});
window.honeyRule=appearanceStyleRule(matchedPanel(theme.appearance,theme.frame)!,theme,true);
createRoot(document.getElementById('root')).render(<Theme appearance={new URLSearchParams(location.search).get('theme') as any}><aside data-hook-panel-surface="activity" className="ai-sidebar" style={{position:'absolute',inset:0,width:'100%',height:'100%'}}><ActivityPage active/></aside></Theme>);`);
require(project+'/node_modules/esbuild').buildSync({entryPoints:[path.join(root,'entry.tsx')],bundle:true,outfile:path.join(root,'preview.js'),platform:'browser',jsx:'automatic',nodePaths:[project+'/node_modules'],define:{'process.env.NODE_ENV':'"development"'},loader:{'.woff2':'dataurl','.woff':'dataurl','.ttf':'dataurl','.svg':'dataurl','.png':'dataurl'}});
fs.writeFileSync(path.join(root,'index.html'),'<html><head><link rel="stylesheet" href="preview.css"></head><body><div id="root"></div><script src="preview.js"></script></body></html>');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
// Measure the composited card under each label, including the gradient,
// instead of comparing the foreground against a single assumed color.
async function assertActivityContrast(win, run, width, theme) {
  const labels = await run(`(async () => {
    const style = document.createElement('style');
    style.id = 'contrast-check';
    style.textContent = window.honeyRule + '*{-webkit-text-fill-color:transparent!important}';
    document.head.append(style);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const ctx = document.createElement('canvas').getContext('2d');
    return [...document.querySelectorAll('.activity-title,.activity-message,.activity-summary time,.activity-read-all:not(:disabled)')].map(element => {
      const rect = element.getBoundingClientRect();
      ctx.clearRect(0,0,1,1);
      ctx.fillStyle = getComputedStyle(element).color;
      ctx.fillRect(0,0,1,1);
      return {name:element.className || element.tagName, ink:[...ctx.getImageData(0,0,1,1).data],
        x:rect.left, y:rect.top+rect.height/2, width:rect.width};
    }).filter(label => label.width > 0 && label.y > 0 && label.y < innerHeight - 12);
  })()`);
  const image = await win.webContents.capturePage();
  await run("document.getElementById('contrast-check').remove()");
  const pixels = image.toBitmap();
  const size = image.getSize();
  const scale = size.width / width;
  const luminance = rgb => rgb.reduce((sum, v, i) => sum + [0.2126,0.7152,0.0722][i] *
    (v <= 10.314 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4), 0);
  assert(labels.some(label => label.name === 'TIME'), 'Activity timestamps missing');
  for (const label of labels) {
    for (const point of [0.1,0.5,0.9]) {
      const x = Math.floor((label.x + label.width * point) * scale);
      const offset = (Math.floor(label.y * scale) * size.width + x) * 4;
      const bg = [pixels[offset + 2],pixels[offset + 1],pixels[offset]];
      const fg = bg.map((v,i) => v + (label.ink[i] - v) * label.ink[3] / 255);
      const a = luminance(fg), b = luminance(bg);
      const ratio = (Math.max(a,b) + 0.05) / (Math.min(a,b) + 0.05);
      assert(ratio >= 4.5, `${theme} ${width}px ${label.name} contrast ${ratio.toFixed(2)}:1`);
    }
  }
}
app.whenReady().then(async()=>{try{
for(const theme of ['light','dark'])for(const width of [240,368,640]){
 const win=new BrowserWindow({width,height:620,show:false,webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true,sandbox:true}});
 const run=s=>win.webContents.executeJavaScript(s); const shot=async state=>{await pause(60);fs.writeFileSync(path.join(out,`${theme}-${width}-${state}.png`),(await win.webContents.capturePage()).toPNG());assert(await run('document.documentElement.scrollWidth<=innerWidth'),'horizontal overflow');};
 const load=async()=>{await win.loadFile(path.join(root,'index.html'),{query:{theme}});await pause(160);};
 mode='normal';entries=samples();await load();await shot('collapsed');
 await assertActivityContrast(win,run,width,theme);
 assert(await run("getComputedStyle(document.querySelector('.activity-copy')).opacity==='0'"),'actions hidden at rest');
 win.webContents.debugger.attach('1.3');
 const doc=await win.webContents.debugger.sendCommand('DOM.getDocument');
 const {nodeId}=await win.webContents.debugger.sendCommand('DOM.querySelector',{nodeId:doc.root.nodeId,selector:'.activity-item'});
 await win.webContents.debugger.sendCommand('CSS.enable');
 await win.webContents.debugger.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:['hover']});await pause(300);await shot('hover');
 assert(await run("getComputedStyle(document.querySelector('.activity-delete')).opacity==='1'"),'delete visible on hover');
 await win.webContents.debugger.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:[]});win.webContents.debugger.detach();
 await run("document.querySelector('.activity-summary').click()");await shot('expanded');
 await run("document.querySelector('.activity-copy').focus()");await shot('focused');
 await run("document.querySelector('.activity-summary').click()");await shot('collapsed-again');
 await run("document.querySelector('.activity-read-all').click()");await shot('all-read');assert(await run("document.querySelector('.activity-read-all').disabled"),'read-all disabled');
 mode='normal';entries=Array.from({length:130},(_,i)=>({id:`many-${i}`,title:`Activity ${i+1}`,message:'No change was detected.',source:'hook',asRead:true,createdAt:Date.now()-i*60000}));await load();
 const rows=()=>run("document.querySelectorAll('.activity-item').length");assert.equal(await rows(),100,'long lists start short');
 await run("document.querySelector('.activity-show-more').scrollIntoView({block:'end'});document.querySelector('.activity-show-more').focus({focusVisible:true})");await shot('show-more');
 await run("document.querySelector('.activity-show-more').click()");await pause(60);assert.equal(await rows(),130,'Show more draws the rest');assert(await run("!document.querySelector('.activity-show-more')"),'button leaves when everything is shown');
 mode='empty';await load();await shot('empty');mode='error';await load();await shot('error');win.destroy();
}console.log('54 Activity Electron captures passed at 240, 368 and 640px in light/dark.');app.quit();}catch(e){console.error(e);app.exit(1);}});
