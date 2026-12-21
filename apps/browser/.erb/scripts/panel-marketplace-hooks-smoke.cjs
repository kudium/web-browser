/* Actual sandboxed hook panels on public, signed-out pages. Disposable profile only. */
const {app,BrowserWindow,WebContentsView,ipcMain}=require('electron');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),ts=require('typescript');
require.extensions['.ts']=(module,file)=>module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
const {showHookPanel,respondHookPanel,removeHookPanels}=require('../../src/main/hookPanels.ts');
const {sidebarPanelsFor,registerSidebarPanelWindow}=require('../../src/main/sidebarPanels.ts');

const {capturePagePNG}=require('../../src/main/aiScreenshot.ts');
const {pageHookBody}=require('../../../../packages/hooks/runtime.ts');
const {parseHookPackage}=require('../../../../packages/hooks/package.ts');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'kudium-marketplace-panels-'));
const captures=path.resolve('../../docs/marketplace-hooks/captures');fs.mkdirSync(captures,{recursive:true});
app.setPath('userData',path.join(root,'profile'));app.on('window-all-closed',()=>{});
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(test,label,timeout=15000){const start=Date.now();while(Date.now()-start<timeout){try{if(await test())return;}catch{}await pause(80);}throw new Error('Timed out: '+label);}
fs.writeFileSync(path.join(root,'preload.cjs'),`const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('fixturePanel',{publish:output=>ipcRenderer.invoke('fixture-panel',output),onAction:callback=>ipcRenderer.on('site-developer-panel-action',(_event,request)=>callback(request)),respond:response=>ipcRenderer.invoke('fixture-response',response)});`);
let owner,source,binding,currentView;
async function click(view,id){const rect=await view.webContents.executeJavaScript(`(()=>{const node=document.getElementById(${JSON.stringify(id)});node.scrollIntoView({block:'center',behavior:'instant'});const r=node.getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);view.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...rect});view.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...rect});}
async function verifyTransport() {
  const offsets = await currentView.webContents.executeJavaScript(`(() => {
    const center = node => {
      const rect = node.getBoundingClientRect();
      return [rect.left + rect.width/2, rect.top + rect.height/2];
    };
    const nav = document.querySelector('nav');
    const [x,y] = center(nav);
    const step = nav.getBoundingClientRect().width / 5;
    return Array.from(nav.children,(control,index) => {
      const [cx,cy] = center(control);
      const [ix,iy] = center(control.querySelector('svg') || control);
      return [cx-x-(index-2)*step,cy-y,ix-cx,iy-cy];
    });
  })()`);
  assert.equal(offsets.length, 5);
  assert(offsets.flat().every(value => Math.abs(value) <= 0.6), JSON.stringify(offsets));
}
async function capture(id,suffix){owner.show();owner.focus();currentView.webContents.focus();await currentView.webContents.executeJavaScript('new Promise(resolve=>{setTimeout(resolve,1000);requestAnimationFrame(()=>requestAnimationFrame(resolve));})');await pause(200);console.log('CAPTURE',id,suffix,await currentView.webContents.executeJavaScript('({status:document.getElementById("status")?.textContent,checked:document.getElementById("checked")?.textContent,visible:document.visibilityState})'));const bytes=(await currentView.webContents.capturePage()).toPNG();fs.writeFileSync(path.join(captures,id+'-'+suffix+'.png'),bytes);}
async function runHook(id,url){
  if(source){removeHookPanels(source.webContents);owner.contentView.removeChildView(source);source.webContents.close();}
  source=new WebContentsView({webPreferences:{sandbox:true,contextIsolation:true,preload:path.join(root,'preload.cjs')}});owner.contentView.addChildView(source);source.setBounds({x:0,y:0,width:860,height:800});
  await source.webContents.loadURL(url);await until(()=>source.webContents.executeJavaScript('document.readyState === "complete"'),'source page');
  const pkg=parseHookPackage(JSON.parse(fs.readFileSync(path.resolve('../../docs/marketplace-hooks/'+id+'.json'),'utf8')));
  binding={source:source.webContents,owner,groupId:'qa',sourceId:'public-page',hookId:id,hookName:pkg.name,token:'qa-token',authorized:()=>true};sidebarPanelsFor(owner).setSession(source.webContents.session,'qa');
  await source.webContents.executeJavaScript(`(async()=>{window.hookHandlers=new Map();window.fixturePanel.onAction(async request=>{try{const value=await window.hookHandlers.get(request.action)(request.payload);await window.fixturePanel.respond({requestId:request.requestId,value});}catch(error){await window.fixturePanel.respond({requestId:request.requestId,error:error.message});}});const controller=new AbortController(); window.stopHook=()=>{controller.abort();window.hookHandlers.clear()};const context={document,url:location.href,signal:controller.signal,setTimeout:setTimeout.bind(window),listen:(target,name,handler,options)=>target.addEventListener(name,handler,{...(typeof options==='boolean'?{capture:options}:options),signal:controller.signal}),onCleanup:callback=>controller.signal.addEventListener('abort',callback),panel:{show:input=>window.fixturePanel.publish(input),update:input=>window.fixturePanel.publish(input),onAction:(id,handler)=>window.hookHandlers.set(id,handler)}};await (async()=>{${pageHookBody(pkg.lifecycle.after)}})();})()`);
  if(id==='reels-autoscroll'){
    await until(()=>currentView?.webContents.executeJavaScript('document.querySelector("#toggle")?.disabled===false'),'reels sidebar');
    return;
  }
  await until(()=>currentView?.webContents.executeJavaScript('Boolean(document.getElementById("title")?.textContent && document.querySelector(".list")?.children.length)'),'populated panel');
  for(const width of [280,368,640]){currentView.setBounds({x:860,y:0,width,height:800});await pause(100);const geometry=await currentView.webContents.executeJavaScript('({width:innerWidth,scroll:document.documentElement.scrollWidth})');assert(geometry.scroll<=geometry.width+1,id+': overflow '+JSON.stringify(geometry));}
  currentView.setBounds({x:860,y:0,width:368,height:800});await pause(100);
  fs.writeFileSync(path.join(captures,id+'-page.png'),Buffer.from(await capturePagePNG(source.webContents,new AbortController().signal),'base64'));
  const identity={id,url:source.webContents.getURL(),title:source.webContents.getTitle()};console.log('PAGE',JSON.stringify(identity));return identity;
}
app.whenReady().then(async()=>{
  owner=new BrowserWindow({show:false,width:1240,height:840,webPreferences:{sandbox:true,contextIsolation:true}});await owner.loadURL('data:text/html,<style>body{margin:0;background:%23202020}</style>');registerSidebarPanelWindow(owner);owner.showInactive();
  ipcMain.handle('fixture-panel',(event,output)=>{assert.equal(event.sender,source.webContents);const result=showHookPanel(binding,{...output,reveal:true});const host=sidebarPanelsFor(owner),state=host.state();host.layout(state.activeId,{x:860,y:0,width:368,height:800});currentView=owner.contentView.children.find(view=>view!==source&&view.webContents);currentView.webContents.setBackgroundThrottling(false);return result;});
  ipcMain.handle('fixture-response',(event,response)=>{respondHookPanel(event.sender,binding.token,binding.hookId,response);return true;});
  if(process.argv.includes('--reels-only')){
    const test = require('./reels-panel-checks.cjs');
    await runHook('reels-autoscroll',test.fixture(root));
    await test.check({currentView,source,click,until,pause});
    return;
  }
  const manifest=[];
  manifest.push(await runHook('listen-article','https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API'));
  await currentView.webContents.executeJavaScript('const say=speechSynthesis.speak.bind(speechSynthesis);speechSynthesis.speak=u=>{u.volume=0;say(u)};void 0');
  await until(()=>currentView.webContents.executeJavaScript('document.getElementById("voice").options.length>0'),'local voices');
  for(const width of [280,368,640]){currentView.setBounds({x:860,y:0,width,height:800});await currentView.webContents.executeJavaScript('document.querySelectorAll("details").forEach(node=>node.open=true)');await pause(100);assert(await currentView.webContents.executeJavaScript('document.documentElement.scrollWidth<=innerWidth+1'),'expanded player overflow at '+width);await verifyTransport();}
  currentView.setBounds({x:860,y:0,width:368,height:800});await currentView.webContents.executeJavaScript('document.querySelectorAll("details").forEach(node=>node.open=false)');
  require('electron').nativeTheme.themeSource='light';
  await currentView.webContents.executeJavaScript('document.querySelector(".voice-settings").open=true');await capture('listen-article','settings');await currentView.webContents.executeJavaScript('document.querySelector(".voice-settings").open=false');
  require('electron').nativeTheme.themeSource='system';
  await capture('listen-article','player');await click(currentView,'play');await until(()=>currentView.webContents.executeJavaScript('speechSynthesis.speaking && document.getElementById("play").getAttribute("aria-label") === "Pause"'),'speech playback');await verifyTransport();
  await click(currentView,'play');await until(()=>currentView.webContents.executeJavaScript('speechSynthesis.paused && document.getElementById("play").getAttribute("aria-label") === "Resume"'),'pause');await verifyTransport();
  await click(currentView,'play');await until(()=>currentView.webContents.executeJavaScript('!speechSynthesis.paused'),'resume');
  await click(currentView,'next');await until(()=>currentView.webContents.executeJavaScript('document.getElementById("status").textContent.includes("passage 2")'),'paragraph seek');await capture('listen-article','playing');
  await currentView.webContents.executeJavaScript('document.querySelector(".transcript-section").open=true');await capture('listen-article','transcript');
  await click(currentView,'stop');await until(()=>currentView.webContents.executeJavaScript('!speechSynthesis.speaking'),'stop');
  const run = code => currentView.webContents.executeJavaScript(code);
  assert(await run(`(() => {
    const speed = document.querySelector('#speed');
    const meta = document.querySelector('#meta');
    const initial = meta.textContent;
    speed.value = '2';
    speed.dispatchEvent(new Event('change'));
    const slider = document.querySelector('#progress');
    slider.value = slider.max;
    slider.dispatchEvent(new Event('change'));
    return meta.textContent !== initial && document.querySelector('#next').disabled;
  })()`), 'speed and seek');
  await click(currentView,'stop');
  assert(await run(`(() => {
    const search = document.querySelector('#search');
    const filter = value => { search.value = value; search.dispatchEvent(new Event('input')); };
    filter('unmatched987654321');
    if (document.querySelector('#empty').hidden) return false;
    filter('speech');
    const hits = [...document.querySelectorAll('.item:not([hidden])')];
    if (!hits.length || !hits.every(n => /speech/i.test(n.textContent))) return false;
    filter('');
    const last = document.querySelector('.item:last-child');
    last.click();
    return last.hasAttribute('aria-current') && document.querySelector('#next').disabled &&
      document.querySelector('#transcript').scrollTop > 0;
  })()`),'transcript search and navigation');
  await source.webContents.executeJavaScript(`(() => {
    const heading = document.querySelector('h1');
    const selection = getSelection();
    selection.selectAllChildren(heading);
  })()`);
  await click(currentView, 'refresh');
  await until(() => run("document.querySelector('#meta').textContent.includes('Selection') && document.querySelector('#progress').disabled && document.querySelector('#excerpt').textContent === 'Web Speech API'"), 'short selection refresh');
  if (process.argv.includes('--listen-only')) {
    const file = path.join(captures, 'manifest.json');
    const gallery = JSON.parse(fs.readFileSync(file, 'utf8'));
    Object.assign(gallery.pages.find(entry => entry.id === 'listen-article'), manifest[0], {capturedAt:new Date().toISOString()});
    fs.writeFileSync(file, JSON.stringify(gallery,null,2)+'\n');
    console.log('PASS listening player, search and transcript navigation');
    return;
  }
  manifest.push(await runHook('page-explorer','https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API'));
  assert(await currentView.webContents.executeJavaScript('Number(document.getElementById("sections").textContent)>5'));
  await capture('page-explorer','outline');await click(currentView,'links-tab');await until(()=>currentView.webContents.executeJavaScript('document.getElementById("links-tab").getAttribute("aria-pressed")==="true"'),'source tab');for(const width of [280,368,640]){currentView.setBounds({x:860,y:0,width,height:800});await pause(100);assert(await currentView.webContents.executeJavaScript('document.documentElement.scrollWidth<=innerWidth+1'),'sources layout overflow at '+width);}
  currentView.setBounds({x:860,y:0,width:368,height:800});await capture('page-explorer','sources');
  assert(await currentView.webContents.executeJavaScript('document.getElementById("link-filter").value="external";document.getElementById("link-filter").dispatchEvent(new Event("change"));[...document.querySelectorAll("#results a small")].every(node=>node.textContent.includes("external source"))'),'external source filter');
  manifest.push(await runHook('pr-navigator','https://github.com/microsoft/TypeScript/pull/65667/files'));
  assert(await currentView.webContents.executeJavaScript('Number(document.getElementById("loaded").textContent)>0'),'GitHub file extraction');
  await capture('pr-navigator','files');const checklist=await currentView.webContents.executeJavaScript('document.querySelector("#files button[aria-pressed]").getAttribute("aria-label")');
  await currentView.webContents.executeJavaScript('document.querySelector("#files button[aria-pressed]").click()');await until(()=>currentView.webContents.executeJavaScript('Number(document.getElementById("checked").textContent)===1'),'local checklist');await capture('pr-navigator','checked');
  assert(await currentView.webContents.executeJavaScript('document.getElementById("filter").value="todo";document.getElementById("filter").dispatchEvent(new Event("change"));!document.querySelector("#files button[aria-pressed=true]")'),'unchecked files filter');
  assert(await currentView.webContents.executeJavaScript('document.getElementById("search").value="__no_matching_file_987654__";document.getElementById("search").dispatchEvent(new Event("input"));document.querySelector("#files .empty")?.textContent.includes("No files match")'),'file search empty state');
  manifest.push(await runHook('page-media','https://commons.wikimedia.org/wiki/Grand_Canyon'));
  await until(()=>currentView.webContents.executeJavaScript('[...document.querySelectorAll("#gallery img")].some(node=>node.complete&&node.naturalWidth>0)'),'gallery images loaded');
  await capture('page-media','gallery');fs.copyFileSync(path.join(captures,'page-media-page.png'),path.join(captures,'page-media-image-page.png'));
  await currentView.webContents.executeJavaScript('document.querySelector("[data-kind=image]").click()');
  await until(()=>currentView.webContents.executeJavaScript('document.querySelector("[data-kind=image]").getAttribute("aria-pressed")=="true"&&!document.getElementById("refresh").disabled'),'image media filter');
  if(await currentView.webContents.executeJavaScript('!document.getElementById("next").disabled')){await click(currentView,'next');await until(()=>currentView.webContents.executeJavaScript('document.getElementById("page-count").textContent.startsWith("2 /")&&!document.getElementById("refresh").disabled'),'gallery next page');await click(currentView,'previous');await until(()=>currentView.webContents.executeJavaScript('document.getElementById("page-count").textContent.startsWith("1 /")&&!document.getElementById("refresh").disabled'),'gallery previous page');}
  await currentView.webContents.executeJavaScript('document.querySelector("[data-kind=audio]").click()');
  await until(()=>currentView.webContents.executeJavaScript('document.querySelector("[data-kind=audio]").getAttribute("aria-pressed")=="true"'),'audio media filter');
  manifest.push(await runHook('page-media','https://www.w3schools.com/html/html5_video.asp'));
  await currentView.webContents.executeJavaScript('document.querySelector("[data-kind=video]").click()');
  await until(()=>currentView.webContents.executeJavaScript('document.querySelector("[data-kind=video]").getAttribute("aria-pressed")=="true"&&!!document.querySelector("#gallery a")'),'video media filter');
  await capture('page-media','video');
  fs.writeFileSync(path.join(captures,'manifest.json'),JSON.stringify({capturedAt:new Date().toISOString(),native:true,pages:manifest},null,2));
  console.log('PASS public panel hooks: package execution, native sandbox, responsive layouts, real local speech play/pause/resume/seek/stop, outline links and PR checklist.');
}).then(()=>{owner?.destroy();fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});app.quit();}).catch(error=>{console.error(error);owner?.destroy();app.exit(1)});
