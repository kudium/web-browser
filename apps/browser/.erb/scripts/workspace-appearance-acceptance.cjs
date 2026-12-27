// Actual shared React controls, main-process appearance resolver and scene runtime.
const { app, BrowserWindow, WebContentsView, ipcMain, nativeTheme } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert'), esbuild = require('esbuild');
const project = path.resolve(__dirname, '../..');
const runtime = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-workspace-appearance-'));
const out = path.join(project, 'release', `local-workspace-appearance-${new Date().toISOString().replace(/[:.]/g, '-')}`);
fs.mkdirSync(out, { recursive: true }); app.setPath('userData', runtime); app.on('window-all-closed', () => {});
app.on('web-contents-created', (_event, contents) => contents.on('console-message', (...args) => { const details = args[0]; if (details.level === 'error' || args[1] === 3) console.error(details.message || args[2]); }));
const moduleEntry = path.join(runtime, 'native.ts');
fs.writeFileSync(moduleEntry, `export * from ${JSON.stringify(project+'/src/main/appTheme.ts')};export * from ${JSON.stringify(project+'/src/main/hookVisuals.ts')};export * from ${JSON.stringify(project+'/src/main/workspaceAppearance.ts')};export * from ${JSON.stringify(project+'/src/main/globalHooks.ts')};export * from ${JSON.stringify(path.resolve(project,'../../packages/hooks/visual-examples.ts'))};`);
esbuild.buildSync({ entryPoints: [moduleEntry], bundle: true, platform: 'node', external: ['electron'], outfile: path.join(runtime, 'native.js') });
const api = require(path.join(runtime, 'native.js'));
const preload = path.join(runtime, 'preload.cjs');
fs.writeFileSync(preload, `const {contextBridge,ipcRenderer}=require('electron');const listen=(name,cb)=>{const fn=(_e,v)=>cb(v);ipcRenderer.on(name,fn);return()=>ipcRenderer.removeListener(name,fn)};
contextBridge.exposeInMainWorld('electron',{hookMarketplace:{request:input=>ipcRenderer.invoke('fixture-hook',input)},appTheme:{onAmbient:cb=>listen('ambient-palette',cb),publish:theme=>ipcRenderer.invoke('app-theme',{action:'publish',theme}),compileHook:source=>ipcRenderer.invoke('workspace-appearance-compile',source)},hookVisuals:{get:()=>ipcRenderer.invoke('hook-visuals'),request:input=>ipcRenderer.invoke('hook-visuals',input),onChange:cb=>listen('hook-visuals-changed',cb)},fixture:{load:()=>ipcRenderer.invoke('fixture-load'),save:value=>ipcRenderer.invoke('fixture-save',value)}});`);
const entry = path.join(runtime, 'entry.tsx');
fs.writeFileSync(entry, `import React,{useState,useEffect} from 'react';import{createRoot}from'react-dom/client';import{Theme}from'@radix-ui/themes';import'@radix-ui/themes/styles.css';import ${JSON.stringify(project+'/src/renderer/index.css')};import{SpaceSettingsForm}from ${JSON.stringify(project+'/src/components/UI/SpaceSettingsForm')};import{AmbientLight}from ${JSON.stringify(project+'/src/components/UI/AmbientLight')};import{HookVisuals}from ${JSON.stringify(project+'/src/components/UI/HookVisuals')};import{resolveAppTheme}from ${JSON.stringify(project+'/src/utils/appTheme')};
function Fixture(){const[value,setValue]=useState({id:'work',name:'Work',color:'iris',folders:[]}),[saved,setSaved]=useState(value),[editing,setEditing]=useState(true);useEffect(()=>{window.electron.fixture.load().then(data=>{if(data){setSaved(data);setValue(data)}})},[]);const theme=resolveAppTheme(saved);useEffect(()=>{window.electron.appTheme.publish(theme)},[JSON.stringify(theme)]);return <Theme appearance="dark"><div className="workspace" style={{height:'100vh',position:'relative'}}><AmbientLight settings={{frame:true,intensity:100,smooth:false,sidebar:false,toolbar:false}} matchPanels/><div className="sidebar-page-column" data-hook-panel-surface="assistant" hidden={false} style={{position:'absolute',width:1,height:1}}/><aside className="workspace-sidebar" style={{position:'relative',width:'100%',height:'100%',padding:18}}>{editing?<SpaceSettingsForm value={value} creating={false} onChange={patch=>setValue(v=>({...v,...patch}))} onCancel={()=>setEditing(false)} onSave={keepOpen=>{window.electron.fixture.save(value);setSaved(value);if(!keepOpen)setEditing(false)}}/>:<div><button aria-label="Edit space" onClick={()=>setEditing(true)}>Customize Space</button><div className="sidebar-page" data-sidebar-page style={{height:350,position:'relative'}}><div className="sidebar-apps"><button>Research</button></div></div></div>}<HookVisuals groupId="research" paused={editing} theme={theme}/></aside></div></Theme>};createRoot(document.getElementById('root')).render(<Fixture/>);`);
esbuild.buildSync({ entryPoints: [entry], bundle: true, platform: 'browser', jsx: 'automatic', nodePaths: [project+'/node_modules'], outfile: path.join(runtime, 'ui.js') });
fs.writeFileSync(path.join(runtime, 'index.html'), '<html><head><link rel="stylesheet" href="ui.css"></head><body style="margin:0"><div id="root"></div><script src="ui.js"></script></body></html>');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(read){for(let n=0;n<150;n++){if(await read())return;await pause(30)}throw Error('Timed out waiting for workspace appearance');}
let owner;
app.whenReady().then(async()=>{
  nativeTheme.themeSource='dark';
  const savedFile=path.join(runtime,'space.json');
  let editorRequest;
  const hookState=()=>({scopeAllGroups:true,global:api.getGlobalHooks('@all-groups'),globalHash:api.globalHookHash(api.getGlobalHooks('@all-groups')),destination:{id:'',name:'',groupName:'All groups',groupId:'',profile:'',url:''}});
  ipcMain.handle('fixture-hook',async(_event,input)=>{
    if(input.action==='state')return hookState();
    if(input.action==='global-editor-open'){editorRequest=input;return null;}
    if(input.action==='global-save'){await api.prepareConfiguredWorkspaceHooks(owner,input.config);api.saveGlobalHooks('@all-groups',input.config,input.expectedHash);await owner.webContents.executeJavaScript("window.dispatchEvent(new Event('kudium-hooks-changed'));undefined");return hookState();}
    return null;
  });
  ipcMain.handle('fixture-load',()=>{try{return JSON.parse(fs.readFileSync(savedFile,'utf8'))}catch{return null}});
  ipcMain.handle('fixture-save',(_event,value)=>{fs.writeFileSync(savedFile,JSON.stringify(value));return true});
  const open=async()=>{owner=new BrowserWindow({width:420,height:650,show:true,webPreferences:{preload,sandbox:true,contextIsolation:true,nodeIntegration:false}});api.registerHookVisualWindow(owner);api.registerAppThemeWindow(owner,{producer:true});await owner.loadFile(path.join(runtime,'index.html'));await until(()=>owner.webContents.executeJavaScript('!!document.querySelector(".workspace-appearance-editor")'));};
  const js=source=>owner.webContents.executeJavaScript(source);
  const click=label=>js(`document.querySelector('[aria-label=${JSON.stringify(label)}]').click();undefined`);
  await open();
  for(const width of[420,320]){owner.setContentSize(width,600);await pause(120);const layout=await js(`(()=>{const form=document.querySelector('form'),r=form.getBoundingClientRect(),summary=document.querySelector('.workspace-theme-customize');return {width:innerWidth,overflow:document.body.scrollWidth>innerWidth||form.scrollWidth>r.width+1,expanded:summary.open,buttons:[...document.querySelectorAll('.workspace-theme-swatches button')].every(b=>b.getBoundingClientRect().right<=innerWidth)}})()`);assert(!layout.overflow&&!layout.expanded&&layout.buttons,JSON.stringify(layout));fs.writeFileSync(path.join(out,'space-'+width+'.png'),(await owner.webContents.capturePage()).toPNG());
    const tidy = 'document.querySelector(".space-settings-body > .space-settings-toggle-row [role=switch]")';
    const bounds = await js(`${tidy}.getBoundingClientRect().toJSON()`);
    owner.webContents.sendInputEvent({type:'mouseMove', x:Math.round(bounds.x+10), y:Math.round(bounds.y+6)});
    await pause(80);
    assert.deepEqual(await js(`${tidy}.getBoundingClientRect().toJSON()`), bounds);
    await js(`${tidy}.focus(); undefined`);
    assert(await js(`document.activeElement === ${tidy}`));
    await js(`${tidy}.click();undefined`);
    await pause(170);
    assert(await js(`${tidy}.getAttribute('aria-checked') === 'false'`));
    fs.writeFileSync(path.join(out,'tidy-'+width+'.png'),(await owner.webContents.capturePage()).toPNG());
    await js(`${tidy}.click();undefined`);
    await click('Aurora background');await js("document.querySelector('summary').click();undefined");await pause(80);
    const expanded=await js("(()=>{const f=document.querySelector('form');return {overflow:f.scrollWidth>f.getBoundingClientRect().width+1,preview:!!document.querySelector('.workspace-theme-preview'),gradientStops:document.querySelectorAll('.workspace-gradient-colors input').length}})()");assert(!expanded.overflow&&!expanded.preview&&expanded.gradientStops===3,JSON.stringify(expanded));
    fs.writeFileSync(path.join(out,'customize-'+width+'.png'),(await owner.webContents.capturePage()).toPNG());
    await js("document.querySelector('summary').click();undefined");
  }
  await click('Aurora background');
  await click('Apply');
  assert(await js("!!document.querySelector('.space-settings-form')"), 'Apply dismissed the dialog');
  await until(()=>js("getComputedStyle(document.querySelector('.workspace')).backgroundImage.includes('linear-gradient')"));
  const background=await js("getComputedStyle(document.querySelector('.workspace')).backgroundImage");
  await click('Forest background');
  await js("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Cancel').click();undefined");
  assert.equal(await js("getComputedStyle(document.querySelector('.workspace')).backgroundImage"),background);
  const panelImage=()=>js("getComputedStyle(document.querySelector('[data-hook-panel-surface]')).backgroundImage");
  assert((await panelImage()).includes(background), 'The panel did not match the applied gradient');
  await until(()=>api.hookPanelVisualStyle(owner,'research').backgroundImage?.includes('linear-gradient'));
  const untinted = await panelImage();
  owner.webContents.send('ambient-palette',{left:'#000000',center:'#aaaaaa',right:'#ff0000'});
  await until(async()=> (await panelImage()) !== untinted);
  assert((await panelImage()).includes(background), 'Tint must preserve the gradient');
  owner.webContents.send('ambient-palette',null);
  await until(async()=> (await panelImage()) === untinted);
  const glass = (chrome, panels) => js(`(()=>{
    document.documentElement.dataset.platform='darwin';
    const frame=document.querySelector('.workspace'),panel=document.querySelector('[data-hook-panel-surface]');
    frame.dataset.glass='${chrome}';frame.dataset.aiGlass='${panels}';
    const style=getComputedStyle(panel);
    return {frame:getComputedStyle(frame).backgroundImage, panel:style.backgroundImage,
      fill:style.backgroundColor, opacity:style.opacity, blur:style.backdropFilter};
  })()`);
  const translucent=await glass(true,true);
  if(await js("matchMedia('(prefers-reduced-transparency:no-preference) and (prefers-contrast:no-preference)').matches")){
    assert(translucent.frame.includes('0.42'),JSON.stringify(translucent));
    assert(!translucent.panel.includes(background),'The glass panel painted a second opaque gradient');
    assert.equal(translucent.opacity,'1');
    assert.equal(translucent.blur,'none');
    assert.equal((await glass(true,false)).panel,untinted);
  }
  assert.equal((await glass(false,true)).frame,background);
  assert.equal((await glass(false,false)).panel,untinted);
  const page=new WebContentsView({webPreferences:{sandbox:true,nodeIntegration:false}});
  await page.webContents.loadURL('data:text/html,<h1>First page</h1>');
  api.removeHookVisuals(page.webContents);
  await page.webContents.loadURL('data:text/html,<h1>Next page</h1>');
  assert.equal(await js("getComputedStyle(document.querySelector('.workspace')).backgroundImage"),background);
  owner.reload();await until(()=>js("!!document.querySelector('.workspace-appearance-editor')"));
  assert.equal(await js("getComputedStyle(document.querySelector('.workspace')).backgroundImage"),background);
  await js("document.querySelector('summary').click();undefined");
  await click('Create workspace hook');
  await until(()=>!!editorRequest);
  assert(editorRequest.workspace&&editorRequest.allGroups,'Appearance did not open the shared workspace hook editor');
  assert.equal(await js("document.querySelectorAll('.workspace-appearance-editor textarea').length"),0,'Appearance has a duplicate source editor');
  assert.equal(api.getAppTheme(owner).appearance.allowPageOverrides,false);
  const source="await context.appearance.set({target:'panels',background:{color:'#243b38'}});\n" +
    api.hookVisualExamples.find(example=>example.id==='decoration-canvas').source;
  const hook={id:'workspace-fixture',name:'Reactive cat',enabled:true,path:'/*',exclusions:[],before:'',after:'',css:'',workspace:source};
  const config={enabled:true,hooks:[hook]};
  await js(`window.fixtureSave=window.electron.hookMarketplace.request(${JSON.stringify({action:'global-save',config,expectedHash:hookState().globalHash})}).then(()=>window.fixtureSaved=true);undefined`);
  // Background Electron keeps macOS modal sheets hidden. Wait for the actual
  // confirmation control in the fixture's own sheet, even without native focus.
  const confirmFixtureHook = async () => {
    const sheet = () => owner.getChildWindows().find(win => win.isModal());
    await until(async () => {
      const dialog = sheet();
      return dialog && !dialog.webContents.isLoading() &&
        dialog.webContents.executeJavaScript("!!document.querySelector('#confirm')");
    });
    await sheet().webContents.executeJavaScript("document.querySelector('#confirm').click();undefined");
  };
  await confirmFixtureHook();
  await until(()=>js("window.fixtureSaved===true"));
  await js("document.querySelector('button[type=submit]').click();undefined");
  await until(()=>api.hookVisualState(owner).decorations.some(entry=>entry.scope==='workspace'));
  await until(()=>js("getComputedStyle(document.querySelector('[data-hook-panel-surface]')).backgroundColor==='rgb(36, 59, 56)'"));
  const scene=api.hookVisualState(owner).decorations.find(entry=>entry.scope==='workspace');
  owner.focus();
  await until(()=>owner.getChildWindows().some(win=>win.isVisible()));
  const animation=owner.getChildWindows().find(win=>win.isVisible());
  await until(()=>animation.webContents.executeJavaScript("!!document.querySelector('canvas')?.getContext('2d').getImageData(48,57,1,1).data[3]"));
  fs.writeFileSync(path.join(out,'reactive-scene.png'),(await animation.webContents.capturePage()).toPNG());
  api.removeHookVisuals(page.webContents);
  await page.webContents.loadURL('data:text/html,<h1>Third page</h1>');
  const retained=api.hookVisualState(owner).decorations.find(entry=>entry.scope==='workspace');
  assert.equal(retained.url,scene.url);assert.equal(retained.key,scene.key);
  fs.writeFileSync(path.join(out,'saved-hook.png'),(await owner.webContents.capturePage()).toPNG());
  owner.destroy();await open();
  await until(()=>api.hookVisualState(owner).decorations.some(entry=>entry.scope==='workspace'));
  assert.equal(api.hookVisualState(owner).decorations.length,1,'Restoring saved workspace duplicated its scene');
  assert.equal(api.getGlobalHooks('@all-groups').hooks[0].workspace,source);
  const persisted=api.getGlobalHooks('@all-groups');
  const tampered=JSON.parse(JSON.stringify(persisted));tampered.hooks[0].workspace+='\n// unreviewed change';
  api.saveGlobalHooks('@all-groups',tampered,api.globalHookHash(persisted));
  assert.equal(api.hookVisualState(owner).decorations.length,0,'Unreviewed output launched a scene');
  api.saveGlobalHooks('@all-groups',persisted,api.globalHookHash(api.getGlobalHooks('@all-groups')));
  assert.equal(api.hookVisualState(owner).decorations.length,1,'Reviewed output was not restored');
  const approvedCompile = async source => {
    const result = api.compileWorkspaceHook(owner, source);
    await confirmFixtureHook();
    return result;
  };
  await assert.rejects(approvedCompile("await fetch('https://example.invalid/workspace-hook-test');"),/fetch|Failed|Load/i);
  await assert.rejects(approvedCompile('while(true){}'),/1 second/);
  assert.equal(await js("getComputedStyle(document.querySelector('.workspace')).backgroundImage"),background,'Failed hook changed the saved theme');
  owner.destroy();page.webContents.close();fs.rmSync(runtime,{recursive:true,force:true});
  console.log(`PASS: compact 320/420px controls, matched panel gradient and ambient tint, saved gradients through navigation/reload, reviewed source, rendered canvas scene, retained scene identity, restart without duplication, shared hook lifecycle save, rejected unreviewed source changes, blocked network and execution deadline. Screenshots: ${out}`);app.quit();
}).catch(error=>{console.error(error);owner?.destroy();app.exit(1)});
