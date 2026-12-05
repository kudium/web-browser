// Disposable native component check. Run from apps/browser with Electron.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert/strict');
const { buildSync } = require('esbuild');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-tab-branches-'));
app.setPath('userData', path.join(directory, 'profile'));
const fixture = `
import React, {useState} from 'react';
import {createRoot} from 'react-dom/client';
import FolderTabBranch from './src/components/UI/FolderTabBranch';
import {TabIcon} from './src/components/UI/TabIcon';
import {AppManager} from './src/utils/AppManager';
import {folderTabBranches,setTabParent} from './src/browser/tabBranches';
import {newPageTab} from './src/utils/tabMetadata';
window.electron={ipcRenderer:{sendMessage(){},on(){return ()=>{}}}};
if(!localStorage.getItem('user_apps')) AppManager.set([
 {id:'apple',name:'Apple',url:'https://apple.com',sessionId:'group',icon:''},
 {id:'ipad',name:'iPad',url:'https://apple.com/ipad',sessionId:'group',parentTabId:'apple',icon:''},
 {id:'mac',name:'Mac',url:'https://apple.com/mac',sessionId:'group',parentTabId:'apple',icon:''},
 {id:'main',name:'Documentation',url:'https://docs.example.com',sessionId:'group',icon:''},
]);
function Fixture(){
 const [tabs,refresh]=useState(()=>AppManager.getAll());
 const commit=(next)=>{AppManager.set(next);refresh(AppManager.getAll())};
 const drop=(event,parent)=>{event.preventDefault();event.stopPropagation();commit(setTabParent(AppManager.getAll(),event.dataTransfer.getData('application/x-kudiumbrowser-tab'),parent))};
 const row=(branch)=> <div className={'sidebar-group-tab'+(branch.tab.id==='ipad'?' active':'')} data-tab-id={branch.tab.id} draggable
   onDragStart={event=>event.dataTransfer.setData('application/x-kudiumbrowser-tab',branch.tab.id)}>
   <button className="sidebar-group-tab-select"><TabIcon tab={branch.tab}/><span>{branch.tab.name}</span></button>
 </div>;
 return <div className="workspace"><aside className="workspace-sidebar"><div className="sidebar-apps"><div className="sidebar-group-tabs">
 {folderTabBranches(tabs).map(branch=><FolderTabBranch key={branch.tab.id} branch={branch} renderTab={row} color="#3178c6"
  onCollapsedChange={(id,collapsed)=>commit(AppManager.getAll().map(tab=>tab.id===id?{...tab,tabLinksCollapsed:collapsed}:tab))}
  onAddTab={id=>{const parent=AppManager.getBy('id',id);AppManager.add({...newPageTab(parent,'about:blank','new-child'),parentTabId:id},id);refresh(AppManager.getAll())}}
  onDragOver={event=>event.preventDefault()} onDrop={event=>drop(event,branch.tab.id)}/>)}
 </div><div id="main-drop" onDragOver={event=>event.preventDefault()} onDrop={event=>drop(event,null)}>Main tabs</div></div></aside></div>
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`;
buildSync({ stdin: { contents: fixture, loader: 'tsx', resolveDir: process.cwd() }, bundle: true,
  platform: 'browser', outfile: path.join(directory, 'fixture.js') });
const css = fs.readFileSync('src/renderer/index.css', 'utf8').replace(/^@import[^;]+;/, '');
fs.writeFileSync(path.join(directory, 'fixture.css'), css);
fs.writeFileSync(path.join(directory, 'index.html'), `<!doctype html><link rel="stylesheet" href="fixture.css"><style>
 :root{--gray-a3:#ffffff0a;--gray-a4:#ffffff12;--gray-a7:#ffffff33;--gray-11:#aaa;--gray-12:#eee;--sidebar-ink:#eee;--sidebar-muted:#bbb;--kudium-primary:#3178c6;--sidebar-material:#26282b;--space-font-size:14px;--sidebar-width:340px}
 body{background:#26282b}.workspace-sidebar{max-width:none;padding:12px}.sidebar-apps{width:100%}
 #main-drop{margin:16px 8px;padding:8px;color:#aaa;font-size:12px}
 </style><div id="root"></div><script src="fixture.js"></script>`);
let window;
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const evaluate = expression => window.webContents.executeJavaScript(expression);
const drag = async (source, target) => {
  await evaluate(`(()=>{const transfer=new DataTransfer();document.querySelector('[data-tab-id="${source}"]').dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:transfer}));document.querySelector('${target}').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:transfer}));})()`);
  await wait(50);
};
(async () => {
  await app.whenReady();
  window = new BrowserWindow({show:false,width:370,height:440,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  const document = path.join(directory, 'index.html');
  await window.loadFile(document);
  await wait(150);
  const metrics = await evaluate(`(()=>{const header=document.querySelector('.folder-tab-branch-header');const toggle=header.querySelector('.folder-tab-branch-toggle');const row=header.querySelector('.sidebar-group-tab');const child=document.querySelector('[data-tab-id="ipad"]');const normal=document.querySelector('[data-tab-id="main"]');const container=header.parentElement;return {parentIcon:row.querySelector('.app-icon').getBoundingClientRect().left,normalIcon:normal.querySelector('.app-icon').getBoundingClientRect().left,parentLabel:row.querySelector('.sidebar-group-tab-select > span:last-child').getBoundingClientRect().left,normalLabel:normal.querySelector('.sidebar-group-tab-select > span:last-child').getBoundingClientRect().left,toggleLeft:toggle.getBoundingClientRect().left,toggleRight:toggle.getBoundingClientRect().right,parentRight:row.getBoundingClientRect().right,headerRight:header.getBoundingClientRect().right,toggle:toggle.getBoundingClientRect().height,row:row.getBoundingClientRect().height,indent:child.getBoundingClientRect().left-row.getBoundingClientRect().left,border:getComputedStyle(container).borderTopWidth,accent:container.style.getPropertyValue('--website-color'),levels:document.querySelectorAll('.folder-tab-branch-children').length}})()`);
  assert.equal(metrics.toggle, 22, 'Collapse control matches the close button size');
  assert.equal(metrics.parentIcon, metrics.normalIcon, 'Parent icons must align with main tabs');
  assert.equal(metrics.parentLabel, metrics.normalLabel, 'Parent labels must align with main tabs');
  assert.equal(metrics.parentRight, metrics.headerRight, 'Parent highlight must span the full header');
  assert(metrics.toggleRight <= metrics.parentRight && metrics.toggleLeft > metrics.parentLabel, 'Collapse control overlays the trailing edge');
  assert.equal(metrics.border, '0px', 'Container must have no outer border');
  assert.equal(metrics.accent, '#3178c6');
  assert(metrics.indent >= 12, 'Children need a visible indentation from the parent');
  assert.equal(metrics.levels, 1);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.folder-tab-branch-toggle')).opacity`), '0', 'Toggle stays quiet at rest');
  await evaluate(`document.querySelector('.folder-tab-branch-toggle').focus()`);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.folder-tab-branch-toggle')).opacity`), '1', 'Keyboard focus reveals the toggle');
  await evaluate(`document.querySelector('.folder-tab-branch-toggle').blur()`);
  await evaluate(`document.querySelector('.folder-tab-branch-toggle').click()`);
  await wait(50);
  await window.loadFile(document);
  await wait(100);
  assert.equal(await evaluate(`document.querySelectorAll('.folder-tab-branch-children').length`), 0, 'Collapsed state must survive reload');
  await evaluate(`document.querySelector('.folder-tab-branch-toggle').click()`);
  await wait(50);
  await drag('ipad', '#main-drop');
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('user_apps')).find(tab=>tab.id==='ipad').parentTabId`), null);
  await drag('ipad', '.folder-tab-branch');
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('user_apps')).find(tab=>tab.id==='ipad').parentTabId`), 'apple');
  await drag('main', '.folder-tab-branch');
  await window.loadFile(document);
  await wait(100);
  assert.equal(await evaluate(`document.querySelectorAll('.folder-tab-branch-children [data-tab-id]').length`), 3);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.folder-tab-branch-add')).opacity`), '0', 'Add control stays quiet at rest');
  const addMetrics = await evaluate(`(()=>{const add=document.querySelector('.folder-tab-branch-add').getBoundingClientRect();const toggle=document.querySelector('.folder-tab-branch-toggle').getBoundingClientRect();return {width:add.width,height:add.height,right:add.right,toggleLeft:toggle.left}})()`);
  assert.equal(addMetrics.height, 22, 'Add control matches the close and collapse controls');
  assert(addMetrics.right <= addMetrics.toggleLeft, 'Add and collapse controls must not overlap');
  await evaluate(`document.querySelector('.folder-tab-branch-toggle').click()`);
  await wait(50);
  await evaluate(`document.querySelector('.folder-tab-branch-add').focus();document.querySelector('.folder-tab-branch-add').click()`);
  await wait(50);
  assert.equal(await evaluate(`getComputedStyle(document.querySelector('.folder-tab-branch-add')).opacity`), '1', 'Keyboard focus reveals the add control');
  assert.equal(await evaluate(`document.querySelectorAll('.folder-tab-branch-children [data-tab-id]').length`), 4, 'Adding a child expands its collapsed parent');
  await window.loadFile(document);
  await wait(100);
  const child = await evaluate(`JSON.parse(localStorage.getItem('user_apps')).find(tab=>tab.id==='new-child')`);
  assert.equal(child.parentTabId, 'apple');
  assert.equal(child.sessionId, 'group');
  assert.equal(child.url, 'about:blank');
  assert.equal(await evaluate(`document.querySelectorAll('.folder-tab-branch-children [data-tab-id]').length`), 4, 'New nested tabs survive reload');
  fs.writeFileSync(path.join(directory,'container.png'),(await window.capturePage()).toPNG());
  console.log(JSON.stringify({passed:true,metrics,addMetrics,screenshot:path.join(directory,'container.png'),checks:['row-height alignment','borderless container','single level','reload persistence','nest and unnest drag handlers','compact add control','new child persistence']}));
})().then(()=>{window.destroy();app.exit(0)}).catch(error=>{console.error(error);if(window&&!window.isDestroyed())window.destroy();app.exit(1)});
