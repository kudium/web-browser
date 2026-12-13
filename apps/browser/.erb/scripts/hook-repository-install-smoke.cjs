// Native main-process fetch, review receipt and installation in a disposable profile.
const {app,BrowserWindow}=require('electron');
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'kudium-repository-install-'));
app.setPath('userData',root);
require('esbuild').buildSync({entryPoints:[path.resolve('src/main/hookMarketplace.ts')],bundle:true,platform:'node',format:'cjs',external:['electron'],outfile:path.join(root,'marketplace.cjs')});
fs.writeFileSync(path.join(root,'preload.cjs'),`const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('marketplace',{invoke:input=>ipcRenderer.invoke('hook-marketplace',input)});`);
let owner,foreign;
app.whenReady().then(async()=>{
  const {registerHookMarketplace}=require(path.join(root,'marketplace.cjs'));
  const options={show:false,webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true,sandbox:true}};
  owner=new BrowserWindow(options);
  const target={id:'atlas',name:'Atlas Studio',groupName:'Atlas',groupId:'atlas',profile:'atlas-fixture',url:'https://atlas.example/'};
  registerHookMarketplace(owner,()=>[target]);
  await owner.loadURL('data:text/html,<title>Atlas hook install fixture</title>');
  const invoke=input=>owner.webContents.executeJavaScript(`window.marketplace.invoke(${JSON.stringify(input)})`);
  const url=process.argv[2] || 'https://github.com/kudium/web-browser-hooks/blob/a66dd15215827c844002f57266d93d9257903410/hooks/session-keeper/package.json';
  const preview=await invoke({action:'preview',url});
  assert.equal(preview.package.name,'Session Keeper');assert.equal(preview.verified,false);
  assert(preview.source.startsWith('https://raw.githubusercontent.com/'));assert(preview.receipt);
  assert.equal((await invoke({action:'state',id:'atlas'})).siteHooks.length,0,'Preview must not install');
  foreign=new BrowserWindow(options);await foreign.loadURL('data:text/html,Foreign fixture');
  const denied=await foreign.webContents.executeJavaScript(`window.marketplace.invoke({action:'install',id:'atlas',receipt:${JSON.stringify(preview.receipt)},global:false}).then(()=>false,error=>error.message.includes('Untrusted'))`);
  assert.equal(denied,true);
  await invoke({action:'install',id:'atlas',receipt:preview.receipt,global:false});
  const state=await invoke({action:'state',id:'atlas'});
  assert.equal(state.siteHooks.length,1);assert.equal(state.siteHooks[0].name,'Session Keeper');
  assert.equal(state.siteHooks[0].installed.url,preview.source);
  assert.equal(state.siteHooks[0].after,preview.package.lifecycle.after);
  if(preview.author){assert.deepEqual(state.siteHooks[0].installed.author,preview.author);assert.equal(state.siteHooks[0].installed.version,preview.version);}
  const reused=await invoke({action:'install',id:'atlas',receipt:preview.receipt,global:false}).then(()=>false,error=>error.message.includes('expired'));
  assert.equal(reused,true);
  console.log('PASS native GitHub install: real HTTPS package, preview without execution, scoped IPC, one-use receipt, persisted source and intact script.');
}).then(()=>{foreign?.destroy();owner?.destroy();fs.rmSync(root,{recursive:true,force:true,maxRetries:10,retryDelay:100});app.quit();}).catch(error=>{console.error(error);foreign?.destroy();owner?.destroy();app.exit(1);});
