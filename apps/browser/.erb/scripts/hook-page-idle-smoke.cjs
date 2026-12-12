// Real Electron idle/reload checks. Disposable profile, local HTTP fixture only.
const {app,BrowserWindow}=require('electron');
const fs=require('fs'),path=require('path'),os=require('os'),http=require('http'),assert=require('assert/strict');
const root=fs.mkdtempSync(path.join(process.env.KUDIUM_PAGE_SAFETY_SMOKE_DIRECTORY||os.tmpdir(),'kudium-page-idle-'));
app.setPath('userData',path.join(root,'profile'));app.on('window-all-closed',()=>{});
require('esbuild').buildSync({stdin:{contents:"export * from './src/main/pageIdle';export {AIControllerSessions} from './src/main/aiControllerSessions';",loader:'ts',resolveDir:process.cwd()},bundle:true,platform:'node',external:['electron'],outfile:path.join(root,'idle.cjs')});
const {trackPageIdle,getPageIdleState,reloadPageIfIdle,AIControllerSessions}=require(path.join(root,'idle.cjs'));
const server=http.createServer((_req,res)=>{res.setHeader('content-type','text/html');res.end('<!doctype html><title>Idle fixture</title><input value="original">');});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let win,other;
app.whenReady().then(async()=>{try{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true}});
 other=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true}});
 const contents=win.webContents;const address='http://127.0.0.1:'+server.address().port+'/dashboard';
 await win.loadURL(address);await other.loadURL(address);
 const snapshot={tabId:'idle-fixture',visible:false,edited:false,media:false,downloads:false,dialog:false};
 trackPageIdle(contents,()=>snapshot);await delay(1100);
 assert.equal(getPageIdleState(contents,1000).idle,true);
 const ai=new AIControllerSessions(()=>({}),()=>{});ai.claim('idle-fixture','test-agent');
 assert(getPageIdleState(contents,1000).reasons.includes('ai-active'));
 assert.equal((await reloadPageIfIdle(contents,1000,'ai-request','fixture',()=>true)).requested,false);
 ai.release('test-agent');await delay(1100);
 await contents.executeJavaScript('document.querySelector("input").value="unsaved"');
 assert.deepEqual(await reloadPageIfIdle(contents,1000,'dirty-request','fixture',()=>true),{requested:false,reason:'unsaved-edits'});
 assert.equal(await contents.executeJavaScript('document.querySelector("input").value'),'unsaved');
 await contents.executeJavaScript('document.querySelector("input").value="original"');
 await other.webContents.executeJavaScript('document.querySelector("input").value="retained draft"');
 const loaded=new Promise(resolve=>contents.once('did-finish-load',resolve));
 assert.deepEqual(await reloadPageIfIdle(contents,1000,'reload-request','fixture',()=>true),{requested:true,reason:null});
 await Promise.race([loaded,delay(3000).then(()=>{throw Error('Reload did not load');})]);
 assert.equal(await contents.executeJavaScript('document.querySelector("input").value'),'original');
 assert.equal(await other.webContents.executeJavaScript('document.querySelector("input").value'),'retained draft');
 assert.equal(win.isVisible(),false);assert.equal(contents.isFocused(),false);
 console.log('PASS: native idle, AI ownership, unsaved form guard, real background reload, retained unrelated draft and no focus change.');
}catch(error){console.error(error);process.exitCode=1;}finally{
 if(win&&!win.isDestroyed())win.destroy();if(other&&!other.isDestroyed())other.destroy();server.close();app.exit(process.exitCode||0);
}});
