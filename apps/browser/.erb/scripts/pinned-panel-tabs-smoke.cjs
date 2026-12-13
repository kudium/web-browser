// Render the shared picker with production styles in a disposable profile.
const { app, BrowserWindow } = require('electron');
const { buildSync } = require('esbuild');
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const project = path.resolve(__dirname, '../..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-panel-pins-'));
const output = process.env.KUDIUM_PANEL_PINS_EVIDENCE;
app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
fs.writeFileSync(path.join(root, 'entry.tsx'), `
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import '${project}/node_modules/@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';
import {AutofillPanel} from '${project}/src/components/UI/AutofillPanel';
import {SidebarPanels} from '${project}/src/components/UI/SidebarPanels';
window.calls=[];window.menuChoice=null;window.electron={passwordManager:async()=>({status:{initialized:true,enabled:true,autofill:true,locked:true,items:[]}}),onPasswordManagerChanged:()=>()=>{},onPasswordManagerLock:()=>()=>{},browser:{nativeMenu:async items=>{window.menuItems=items;return window.menuChoice;},sidebarPanels:async r=>{window.calls.push(r);return{};}},ipcRenderer:{on:()=>()=>{},sendMessage:()=>{}}};
const params=new URLSearchParams(location.search);const extension=params.get('extension')==='yes';
createRoot(document.getElementById('root')).render(<Theme appearance={params.get('theme')}><div className="ai-sidebar" style={{width:'100%',height:640}}><SidebarPanels active state={{panels:extension?[{id:'bitwarden',kind:'extension',title:'Bitwarden Password Manager'}]:[],activeId:extension?'bitwarden':undefined,openRequest:0}} onClose={()=>{}} recentTabs={{read:()=>[],subscribe:()=>()=>{},getSnapshot:()=>0,onSelect:()=>{}}} renderAutofill={(renderHeader,active)=><AutofillPanel tabs={[]} active={active} renderHeader={renderHeader}/>}/></div></Theme>);
`);
buildSync({entryPoints:[path.join(root,'entry.tsx')],bundle:true,platform:'browser',external:['electron'],nodePaths:[path.join(project,'node_modules')],outfile:path.join(root,'entry.js'),jsx:'automatic'});
fs.writeFileSync(path.join(root,'index.html'),'<meta charset="utf-8"><link rel="stylesheet" href="entry.css"><body style="margin:0"><div id="root"></div><script src="entry.js"></script>');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let win;
const run = async code => {try{return await win.webContents.executeJavaScript(code);}catch(error){console.error(code);throw error;}};
async function click(selector) {
  const point = await run(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
  win.webContents.sendInputEvent({type:'mouseMove',...point});await pause(100);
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
    const labelWidth = await run('document.querySelector(".group-picker-option-row button[role=option]>span").getBoundingClientRect().width');
    await run('window.calls=[]');
    await click('[aria-label="Pin Autofill"]');
    assert.ok(Math.abs(await run('document.querySelector(".group-picker-option-row button[role=option]>span").getBoundingClientRect().width')-labelWidth)<0.1);
    assert.equal(await run('window.calls.some(r=>r.action==="activate")'),false);
    await click('[aria-label="Pin Recent tabs"]');
    if(extension==='yes')await click('[aria-label="Pin Bitwarden Password Manager"]');
    assert.equal(await run('document.querySelectorAll(".pinned-panel-tabs button").length'),extension==='yes'?3:2);
    assert.equal(await run('document.documentElement.scrollWidth>innerWidth'),false);
    await run('document.querySelector(".group-picker-option-row button[role=option]").focus()');await pause(100);
    assert.equal(await run('getComputedStyle(document.querySelector(".group-picker-option-row button[role=option]")).boxShadow'),'none');
    assert.equal(await run('getComputedStyle(document.querySelector(".group-picker-option-row button[role=option]")).backgroundColor'),'rgba(0, 0, 0, 0)');
    await run(`document.querySelector('[aria-label="Unpin Autofill"]').focus()`);await pause(100);
    if(output)fs.writeFileSync(path.join(output,`${theme}-${width}-${extension}-picker.png`),(await win.webContents.capturePage()).toPNG());
    await click('[role=option]');
    if(extension==='yes')assert.equal(await run('(()=>{const e=document.querySelector(".pinned-panel-tabs");return e.scrollWidth>e.clientWidth;})()'),true);
    await run('document.querySelector(".pinned-panel-tabs button").click()');await pause(150);
    assert.equal(await run('!!document.querySelector(".autofill-panel")'),true);
    await run('document.querySelector(".pinned-panel-tabs button").focus()');
    win.webContents.sendInputEvent({type:'keyDown',keyCode:'Right'});await pause(180);
    assert.equal(await run('document.activeElement.textContent'), 'Recent tabs');
    assert.equal(await run('!!document.querySelector(".recent-tabs-panel:not([hidden])")'),true);
    win.webContents.sendInputEvent({type:'keyDown',keyCode:'Left'});await pause(180);
    app.focus({steal:true});win.focus();win.webContents.focus();await pause(150);
    assert.equal(await run('document.activeElement.textContent'), 'Autofill');
    assert.equal(await run('getComputedStyle(document.activeElement).outlineStyle'),'solid',JSON.stringify({theme,width,extension,focus:await run('document.activeElement.outerHTML'),ancestor:await run('!!document.activeElement.closest(".ai-sidebar")'),focused:await run('document.hasFocus()'),matches:await run('document.activeElement.matches(":focus")')}));
    assert.equal(await run('document.documentElement.scrollWidth>innerWidth'),false);
    if(output)fs.writeFileSync(path.join(output,`${theme}-${width}-${extension}-tabs.png`),(await win.webContents.capturePage()).toPNG());
    await run('window.menuChoice="1";document.querySelectorAll(".pinned-panel-tabs button")[1].dispatchEvent(new MouseEvent("contextmenu",{bubbles:true}))');await pause(150);
    assert.equal(await run('document.querySelector(".pinned-panel-tabs button").textContent'),'Recent tabs');
    await run('window.menuChoice="0";document.querySelector(".pinned-panel-tabs button").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true}))');await pause(150);
    assert.equal(await run('document.querySelectorAll(".pinned-panel-tabs button").length'),extension==='yes'?2:1);
    await win.webContents.reload();await pause(250);
    assert.equal(await run('document.querySelector(".pinned-panel-tabs button").textContent'),'Autofill');
    win.destroy();
  }
  console.log('PASS pinned panel picker: light/dark at 368/260px, empty and extension panels, keyboard focus, Autofill content stays in the shared host with its panel picker, pin/unpin and saved order, arrow-key switching with retained focus, and horizontal overflow without page overflow.');
})().then(()=>finish(0)).catch(error=>{console.error(error);finish(1);});
function finish(code){if(win&&!win.isDestroyed())win.destroy();fs.rmSync(root,{recursive:true,force:true});app.exit(code);}
