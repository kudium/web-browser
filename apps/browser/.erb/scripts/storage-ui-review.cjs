// Production Storage settings UI with disposable, deterministic IPC fixtures.
const {app,BrowserWindow}=require('electron');
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert/strict');
const project=path.resolve(__dirname,'../..'),root=fs.mkdtempSync(path.join(os.tmpdir(),'storage-ui-review-'));
const out=path.join(project,'release/local-ui-smoke-storage');fs.mkdirSync(out,{recursive:true});app.setPath('userData',path.join(root,'profile'));
const report={kind:'storage-report',notices:[],profiles:[{id:'atlas',name:'Atlas login',groups:['Atlas Studio','Roadmap'],reviewId:'review',diskBytes:82*1024*1024,cacheBytes:12*1024*1024,partial:false,sites:[{origin:'https://design.example',usageBytes:24*1024*1024,cookies:3,breakdown:[{label:'IndexedDB',bytes:18*1024*1024},{label:'Offline cache',bytes:6*1024*1024}]},{origin:'https://docs.example',usageBytes:0,cookies:1,breakdown:[]}]}]};
fs.writeFileSync(path.join(root,'entry.tsx'),`
import React from'react';import{createRoot}from'react-dom/client';import{Theme}from'@radix-ui/themes';import'@radix-ui/themes/styles.css';import'${project}/src/renderer/index.css';import{StorageSettings}from'${project}/src/components/View/Settings/StorageSettings';
window.report=${JSON.stringify(report)};window.calls=[];window.electron={browser:{preferenceAction:async(action,profile,request)=>{window.calls.push({action,profile,request});await new Promise(resolve=>setTimeout(resolve,70));return action==='storage-list'?window.report:action==='storage-site'?{kind:'storage-site',site:{...window.report.profiles[0].sites.find(site=>site.origin===request.origin),detailsLoaded:true}}:{kind:'storage-cleared',cleared:true}},nativeMenu:async(items)=>{window.lastMenu=items;return '0'}}};
createRoot(document.getElementById('root')).render(<Theme appearance={new URLSearchParams(location.search).get('theme')}><div className="preferences-shell" style={{display:'block',height:'100vh',overflow:'auto',padding:'16px'}}><section className="preference-section"><header><h1>Storage</h1></header><StorageSettings profiles={[{id:'atlas',name:'Atlas login',extensions:0,groups:['Atlas Studio','Roadmap']}]}/></section></div></Theme>);
`);
fs.writeFileSync(path.join(root,'index.html'),'<link rel="stylesheet" href="preview.css"><div id="root"></div><script src="preview.js"></script>');
const plugin={name:'fixture',setup(build){build.onLoad({filter:/\/AppManager\.ts$/},()=>({contents:'export const AppManager={getAll:()=>[]};'}));}};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
app.whenReady().then(async()=>{
await require(project+'/node_modules/esbuild').build({entryPoints:[path.join(root,'entry.tsx')],bundle:true,outfile:path.join(root,'preview.js'),platform:'browser',jsx:'automatic',nodePaths:[project+'/node_modules'],plugins:[plugin],loader:{'.woff2':'dataurl'}});
const window=new BrowserWindow({show:false,webPreferences:{contextIsolation:false,backgroundThrottling:false,offscreen:true}});const js=code=>window.webContents.executeJavaScript(code);
const until=async code=>{for(let i=0;i<100;i++){if(await js(code))return;await pause(30)}throw Error('Timeout: '+code)};
for(const width of[340,640,900])for(const theme of['light','dark']){
window.setContentSize(width,700);await window.loadFile(path.join(root,'index.html'),{query:{theme}});await until("document.querySelectorAll('.storage-website-row').length===2&&!document.querySelector('.storage-status')");
assert(await js("document.documentElement.scrollWidth<=innerWidth"));
assert(await js("document.querySelectorAll('.storage-website-size')[1].textContent==='0 B'"));
assert(await js("[...document.querySelectorAll('.storage-website-row .folder-options')].every(button=>{const style=getComputedStyle(button),rect=button.getBoundingClientRect(),row=button.closest('.storage-website-row').getBoundingClientRect();return style.opacity==='1'&&style.pointerEvents!=='none'&&rect.right<=row.right&&rect.left>=row.left})"));
assert(await js("[...document.querySelectorAll('.storage-toolbar button,.storage-website-row button')].every(button=>button.getBoundingClientRect().right<=innerWidth)"));
await js("document.querySelector('.storage-website-row summary').click()");await window.webContents.capturePage();await pause(250);
fs.writeFileSync(path.join(out,width+'-'+theme+'.png'),(await window.webContents.capturePage()).toPNG());
await js("document.querySelector('.storage-website-row .folder-options').click()");await until("window.calls.some(call=>call.action==='storage-clear')");
assert(await js("window.calls.find(call=>call.action==='storage-clear').request.origin==='https://design.example'"));
assert(await js("window.calls.find(call=>call.action==='storage-clear').request.kind==='cache'"));
}
console.log('PASS: 6 compact Storage settings layouts, readable breakdowns and scoped clear actions.');window.destroy();app.quit();
}).catch(error=>{console.error(error);app.exit(1)});
app.on('will-quit',()=>fs.rmSync(root,{recursive:true,force:true}));
