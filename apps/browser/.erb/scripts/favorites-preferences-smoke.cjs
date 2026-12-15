// Production Appearance controls and Favorites, with disposable shared preference storage.
const {app,BrowserWindow,ipcMain}=require('electron');
process.on('uncaughtException',error=>{console.error(error);app.exit(1);});
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'kudium-favorites-preferences-'));
app.setPath('userData',path.join(root,'profile'));
const out=path.resolve('release',`local-favorites-preferences-${Date.now()}`);fs.mkdirSync(out,{recursive:true});
app.once('will-quit',()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100}));
const build=require('esbuild').buildSync;
build({entryPoints:['src/main/preferences.ts'],bundle:true,platform:'node',external:['electron','./extensions','./dialogs'],outfile:path.join(root,'preferences.cjs')});
fs.writeFileSync(path.join(root,'extensions.js'),'exports.configureExtensionToolbar=()=>{};exports.extensionCatalog=()=>[];exports.installedExtensionOrigins=()=>[];exports.getExtensionProfiles=()=>[];');
fs.writeFileSync(path.join(root,'dialogs.js'),'exports.showBrowserDialog=async()=>({response:0});');
const prefs=require(path.join(root,'preferences.cjs'));
build({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import {Settings} from './src/components/View/Settings/Settings';import {FavoritesLayout} from './src/components/UI/FavoritesLayout';import {defaultPreferences} from './src/browser/preferences';import './src/renderer/index.css';
const {ipcRenderer}=require('electron');const listeners=new Set();ipcRenderer.on('fixture-preferences-changed',(_e,value)=>listeners.forEach(cb=>cb(value)));
window.electron={platform:'darwin',browser:{preferences:(action,patch)=>ipcRenderer.invoke('fixture-preferences',action,patch),onPreferences:cb=>{listeners.add(cb);return()=>listeners.delete(cb);},preferenceAction:async()=>({profiles:[],languages:['en-US'],versions:{kudiumbrowser:'fixture',engine:'fixture',chromium:'fixture'}}),onPreferenceSection:cb=>{setTimeout(()=>cb('appearance'),20);return()=>{};},nativeMenu:async()=>window.menuChoice},ipcRenderer:{on:()=>()=>{},sendMessage:()=>{}}};
function Fixture(){const [value,setValue]=React.useState(defaultPreferences);React.useEffect(()=>{window.electron.browser.preferences('get').then(setValue);return window.electron.browser.onPreferences(setValue);},[]);return <Theme appearance={window.appearance}><Settings/><aside style={{height:180,margin:12}}><FavoritesLayout enabled layout={value.favoritesLayout} onChange={next=>window.electron.browser.preferences('update',{favoritesLayout:next})} onListMode={()=>{}} dropHandlers={{onDrop:()=>{},onDragOver:()=>{}}} favorites={<nav className="favorites-grid"><button className="sidebar-app"><span className="favorite-tab-title">Design reference</span></button></nav>}><input aria-label="Search space" defaultValue="research"/></FavoritesLayout></aside></Theme>;}createRoot(document.getElementById('root')).render(<Fixture/>);
`},bundle:true,platform:'browser',external:['electron'],loader:{'.png':'dataurl'},outfile:path.join(root,'renderer.js'),define:{'process.env.NODE_ENV':'"production"'},jsx:'automatic'});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{await app.whenReady();const window=new BrowserWindow({show:true,webPreferences:{nodeIntegration:true,contextIsolation:false,backgroundThrottling:false}});
let pending;ipcMain.handle('fixture-preferences',async(_event,action,patch)=>{if(action==='update'){if(pending)await pending.promise;return prefs.updateBrowserPreferences(patch);}return prefs.getBrowserPreferences();});
const unsubscribe=prefs.onBrowserPreferencesChanged(()=>window.webContents.send('fixture-preferences-changed',prefs.getBrowserPreferences()));
const run=code=>window.webContents.executeJavaScript(code).catch(error=>{console.error('Failed fixture step: '+code);throw error;});
const until=async code=>{for(let n=0;n<100;n++){if(await run(code))return;await wait(20);}throw Error('Timed out: '+code);};
const capture=async name=>{await wait(80);fs.writeFileSync(path.join(out,name+'.png'),(await window.webContents.capturePage()).toPNG());};
const choose=async option=>{await run(`document.querySelector('[aria-label="Favorites layout"][role="combobox"]').focus();document.querySelector('[aria-label="Favorites layout"][role="combobox"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}));undefined`);await until('!!document.querySelector("[role=option]")');await run(`[...document.querySelectorAll('[role=option]')].find(e=>e.textContent===${JSON.stringify(option)}).click();undefined`);};
try{for(const width of [1000,480])for(const appearance of ['light','dark']){
 prefs.updateBrowserPreferences({favoritesLayout:'icons'});window.setContentSize(width,800);
 fs.writeFileSync(path.join(root,'index.html'),`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="renderer.css"><div id="root"></div><script>window.appearance=${JSON.stringify(appearance)}</script><script src="renderer.js"></script>`);
 await window.loadFile(path.join(root,'index.html'));window.focus();window.webContents.focus();
 await until('!!document.querySelector("[aria-label=\\"Favorites layout\\"][role=combobox]")');
 await run('document.querySelector("[aria-label=\\"Favorites layout\\"][role=combobox]").scrollIntoView({block:"center",behavior:"instant"});undefined');await wait(100);
 assert.equal(await run('document.documentElement.scrollWidth<=innerWidth'),true);await capture(`${width}-${appearance}-normal`);
 await choose('List');await until('document.querySelector(".favorites-space-layout").dataset.layout==="list"');
 assert.equal(prefs.getBrowserPreferences().favoritesLayout,'list');assert.equal(JSON.parse(fs.readFileSync(path.join(app.getPath('userData'),'browser-preferences.json'))).favoritesLayout,'list');
 await run('document.querySelector("[aria-label=\\"Favorites layout\\"][role=combobox]").focus();undefined');await capture(`${width}-${appearance}-focus`);
 await run('window.menuChoice="icons";document.querySelector(".favorites-column").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,cancelable:true}));undefined');await until('document.querySelector("[aria-label=\\"Favorites layout\\"][role=combobox]").textContent==="Icons"');
 assert.equal(await run('document.querySelector("[aria-label=\\"Search space\\"]").value'),'research');
 pending={};pending.promise=new Promise((resolve,reject)=>{pending.resolve=resolve;pending.reject=reject;});await choose('List');await until('document.querySelector("[aria-label=\\"Favorites layout\\"][role=combobox]").disabled');await capture(`${width}-${appearance}-pending`);
 pending.reject(Error('Could not save preferences'));pending=undefined;await until('!!document.querySelector("[role=alert]")');await run('window.previousScroll=document.querySelector(".preferences-main").scrollTop;document.querySelector(".preferences-main").scrollTop=0;undefined');await capture(`${width}-${appearance}-error`);await run('document.querySelector(".preferences-main").scrollTop=window.previousScroll;undefined');await wait(80);assert.equal(prefs.getBrowserPreferences().favoritesLayout,'icons');
 await choose('List');await until('document.querySelector(".favorites-space-layout").dataset.layout==="list"');
 prefs.updateBrowserPreferences({favoritesLayout:'icons'});await until('document.querySelector(".favorites-space-layout").dataset.layout==="icons"');assert.equal(await run('document.querySelector("[aria-label=\\"Search space\\"]").value'),'research');
}
console.log('PASS Appearance/menu/config synchronization, external changes, pending/error/retry, both themes and widths. Evidence: '+out);
}finally{unsubscribe();window.destroy();app.quit();}})().catch(error=>{console.error(error);app.exit(1);});
