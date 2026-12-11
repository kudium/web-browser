// Render the shared picker with production styles in a disposable profile.
const { app, BrowserWindow } = require('electron');
const { buildSync } = require('esbuild');
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const project = path.resolve(__dirname, '../..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-autofill-picker-'));
const output = process.env.KUDIUM_AUTOFILL_PICKER_EVIDENCE;
app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
fs.writeFileSync(path.join(root, 'entry.tsx'), `
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import '${project}/node_modules/@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';
import {AutofillPanel} from '${project}/src/components/UI/AutofillPanel';
import {SidebarPanels} from '${project}/src/components/UI/SidebarPanels';
window.calls=[];window.electron={passwordManager:async()=>({status:{initialized:true,enabled:true,autofill:true,locked:true,items:[]}}),onPasswordManagerChanged:()=>()=>{},onPasswordManagerLock:()=>()=>{},browser:{sidebarPanels:async r=>{window.calls.push(r);return{};}},ipcRenderer:{on:()=>()=>{},sendMessage:()=>{}}};
const params=new URLSearchParams(location.search);const extension=params.get('extension')==='yes';
createRoot(document.getElementById('root')).render(<Theme appearance={params.get('theme')}><div className="ai-sidebar" style={{width:'100%',height:640}}><SidebarPanels active state={{panels:extension?[{id:'bitwarden',kind:'extension',title:'Bitwarden Password Manager'}]:[],activeId:extension?'bitwarden':undefined,openRequest:0}} onClose={()=>{}} renderAutofill={(renderHeader,active)=><AutofillPanel tabs={[]} active={active} renderHeader={renderHeader}/>}/></div></Theme>);
`);
buildSync({entryPoints:[path.join(root,'entry.tsx')],bundle:true,platform:'browser',external:['electron'],nodePaths:[path.join(project,'node_modules')],outfile:path.join(root,'entry.js'),jsx:'automatic'});
fs.writeFileSync(path.join(root,'index.html'),'<meta charset="utf-8"><link rel="stylesheet" href="entry.css"><body style="margin:0"><div id="root"></div><script src="entry.js"></script>');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let win;
const run = code => win.webContents.executeJavaScript(code);
async function click(selector) {
  const point = await run(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
  win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});
  win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});
  await pause(180);
}
(async () => {
  await app.whenReady();
  if (output) fs.mkdirSync(output,{recursive:true});
  for (const theme of ['light','dark']) for (const width of [368,260]) for (const extension of ['yes','no']) {
    win=new BrowserWindow({show:true,width,height:640,useContentSize:true,webPreferences:{nodeIntegration:true,contextIsolation:false}});
    await win.loadFile(path.join(root,'index.html'),{query:{theme,extension}});
    await run('localStorage.clear()');await win.webContents.reload();await pause(250);
    app.focus({steal:true});win.focus();win.webContents.focus();await pause(250);
    await click('[aria-label="Sidebar panel"]');
    assert.equal(await run('document.body.textContent.includes("Search saved items and fill forms")'),true);
    assert.equal(await run('document.documentElement.scrollWidth>innerWidth'),false);
    const selector=await run('(()=>{const e=[...document.querySelectorAll("[role=option]")].find(e=>e.textContent.includes("Autofill"));e.id="fixture-autofill";e.focus();return "#fixture-autofill";})()');
    await pause(180);
    if(output)fs.writeFileSync(path.join(output,`${theme}-${width}-${extension}.png`),(await win.webContents.capturePage()).toPNG());
    await run('window.calls=[]');await click(selector);
    assert.equal(await run('!!document.querySelector(".autofill-panel")'),true);
    assert.equal(await run('document.querySelectorAll(".sidebar-feature-pane").length'),1);
    assert.equal(await run('document.querySelector(".sidebar-feature-content").hidden'),true);
    await pause(250);
    if(output)fs.writeFileSync(path.join(output,`${theme}-${width}-${extension}-content.png`),(await win.webContents.capturePage()).toPNG());
    await click('[aria-label="Sidebar panel"]');
    assert.equal(await run('document.body.textContent.includes("Search saved items and fill forms")'),true);
    assert.deepEqual(await run('window.calls.filter(r=>r.action!=="layout")'),[]);
    assert.equal(await run('localStorage.getItem("kudium-sidebar-panel-selection")'),'autofill');
    win.destroy();
  }
  console.log('PASS Autofill picker: light/dark at 368/260px, empty and extension panels, keyboard focus, Autofill content stays in the shared host with its panel picker, without native activation.');
})().then(()=>finish(0)).catch(error=>{console.error(error);finish(1);});
function finish(code){if(win&&!win.isDestroyed())win.destroy();fs.rmSync(root,{recursive:true,force:true});app.exit(code);}
