// Production components and styles, disposable data, native webpage keyboard input.
const { app, BrowserWindow, WebContentsView, ipcMain, nativeImage } = require('electron');
const { buildSync } = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const http = require('node:http');
const project = path.resolve(__dirname, '../..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-shortcut-hints-'));
const output = process.env.KUDIUM_SHORTCUT_HINTS_EVIDENCE || path.join(root, 'evidence');
const serve = process.argv.includes('--serve');
app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
fs.mkdirSync(output, {recursive:true});
fs.writeFileSync(path.join(root, 'entry.tsx'), `
import React, {useEffect, useState, Profiler} from 'react';
import {createRoot} from 'react-dom/client';import {Theme,IconButton} from '@radix-ui/themes';
import {PanelLeftClose,SquareStack,Code2,Bell,Mail,StickyNote,Sun,ListTodo,MessageCircle,ArrowLeft,ArrowRight,RotateCw,ChevronDown,Focus,Plus,FolderPlus,Ellipsis} from 'lucide-react';
import '${project}/node_modules/@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';
import {ChromeIconButton} from '${project}/src/components/UI/ChromeIconButton';
import {BrowserOptionsMenu} from '${project}/src/components/UI/BrowserOptionsMenu';
import {AddressBar} from '${project}/src/components/UI/AddressBar';
import {PictureInPictureButton} from '${project}/src/components/UI/PictureInPictureButton';
import {sidebarShortcutPages,contextualShortcutActions,triggerShortcutControl} from '${project}/src/browser/featureShortcuts';
import {defaultPreferences} from '${project}/src/browser/preferences';
import {resetShortcutHints} from '${project}/src/utils/shortcutHints';
import {SpaceGroupSearch} from '${project}/src/components/UI/SpaceGroupSearch';
import {CommandPalette} from '${project}/src/components/UI/CommandPalette';
import {SpaceHeading} from '${project}/src/components/UI/SpaceHeading';
const params=new URLSearchParams(location.search);const theme=params.get('theme')||'light';document.documentElement.dataset.platform='darwin';document.documentElement.dataset.chromeGlass='true';document.documentElement.style.setProperty('--kudium-frame','#968741');
let preferenceListeners=new Set(), shortcutListeners=new Set();
window.counters={preferences:0,tooltips:0,renders:0};window.actions=[];window.native=action=>shortcutListeners.forEach(fn=>fn(action));
window.focusVersion=0;for(const name of ['focus','blur'])window.addEventListener(name,()=>window.focusVersion++);for(const name of ['focusin','visibilitychange'])document.addEventListener(name,()=>window.focusVersion++);
window.electron={platform:'darwin',browser:{onPreferences:fn=>{preferenceListeners.add(fn);return()=>preferenceListeners.delete(fn);},preferences:async()=>{window.counters.preferences++;return defaultPreferences;},onShortcut:fn=>{shortcutListeners.add(fn);return()=>shortcutListeners.delete(fn);},tooltip:async request=>{if(request.label)window.counters.tooltips++;},onNativeOverlayReady:()=>()=>{},nativeMenu:async()=>undefined,onHistory:()=>()=>{},history:async()=>[]},ipcRenderer:{on:()=>()=>{},sendMessage:()=>{}}};
if(window.require)window.electron.browser.shortcutHints=hints=>window.require('electron').ipcRenderer.invoke('fixture-shortcut-hints',hints);
window.customize=keys=>preferenceListeners.forEach(fn=>fn({...defaultPreferences,shortcuts:{...defaultPreferences.shortcuts,'developer-sidebar':keys}}));
window.reset=()=>resetShortcutHints(document);
if(window.require){window.require('electron').ipcRenderer.on('browser-shortcut',(_,action)=>window.native(action));}
const controls=[['panels-sidebar','Panels',SquareStack],['developer-sidebar','Developer',Code2],['activity-sidebar','Activity',Bell],['email-sidebar','Email',Mail],['notes-sidebar','Notes',StickyNote],['today-todos','Today todos',Sun],['tasks-sidebar','Browser tasks',ListTodo],['ai-sidebar','Chat',MessageCircle]];
const demoTabs=[{id:'faq',spaceId:'default',sessionId:'research',sessionName:'Café Research',sessionSlug:'cafe',name:'Frequently asked questions',url:'https://atlas.example/faq',icon:''},{id:'release',spaceId:'default',sessionId:'research',sessionName:'Café Research',sessionSlug:'cafe',name:'Release notes',url:'https://atlas.example/releases',icon:''},{id:'plan',spaceId:'default',sessionId:'planning',sessionName:'Project Planning',sessionSlug:'plan',name:'Delivery board',url:'https://atlas.example/board',icon:''}];const demoGroups=[demoTabs[0],demoTabs[2]];localStorage.setItem('user_apps',JSON.stringify(demoTabs));
function Fixture(){window.counters.renders++;const [opened,setOpened]=useState([]);const [expanded,setExpanded]=useState(false);const [disabled,setDisabled]=useState(false);const [busy,setBusy]=useState(false);const [spaceQuery,setSpaceQuery]=useState(null);const [spaceFocus,setSpaceFocus]=useState(0);const [groupId,setGroupId]=useState(undefined);const [commandOpen,setCommandOpen]=useState(false);
window.setDisabled=setDisabled;window.setBusy=setBusy;
const toggle=action=>{window.actions.push(action);setOpened(old=>old.includes(action)?old.filter(id=>id!==action):[...old,action]);};
useEffect(()=>{const fn=action=>{if(action==='space-search'){setSpaceQuery(value=>value??'');setSpaceFocus(value=>value+1);if(window.require)window.require('electron').ipcRenderer.send('fixture-space-focus');return;}if(sidebarShortcutPages[action]||action==='today-todos'){if(action==='developer-sidebar'&&disabled)return;toggle(action);}else if(contextualShortcutActions.has(action))triggerShortcutControl(document,action);};shortcutListeners.add(fn);return()=>shortcutListeners.delete(fn);},[disabled]);
const tools=<><BrowserOptionsMenu pageAvailable onSelect={option=>window.actions.push(option)}/>{controls.map(([action,label,Icon])=><ChromeIconButton key={action} shortcutAction={action} label={label} icon={Icon} text={action==='ai-sidebar'?'Chat':undefined} className={action==='ai-sidebar'?'ai-toolbar-toggle chat-toolbar-button':'ai-toolbar-toggle'} disabled={action==='developer-sidebar'&&disabled} aria-expanded={opened.includes(action)} badgeCount={action==='activity-sidebar'?3:0} onClick={()=>toggle(action)}/>)}</>;
const navigation=<><ChromeIconButton label="Back" shortcutAction="back" icon={ArrowLeft}/><ChromeIconButton label="Forward" shortcutAction="forward" icon={ArrowRight}/><ChromeIconButton label={busy?'Stop loading':'Reload'} shortcutAction={busy?undefined:'reload'} icon={busy?ChevronDown:RotateCw}/><ChromeIconButton label="Reload options" shortcutAction="reload-options" icon={ChevronDown}/></>;
return <Theme appearance={theme}><Profiler id="header" onRender={()=>window.counters.renders++}><div className="workspace space-demo" data-glass="true" data-platform="darwin" style={{height:'100vh',padding:0,'--space-tint':'#968741'}}><div className="browser-shell" data-address-placement="sidebar" style={{width:'100%',height:'100%',borderRadius:0}}><div className="browser-chrome"><ChromeIconButton label="Space sidebar" icon={PanelLeftClose} shortcutAction="sidebar"/><div className="browser-drag-region"/><div className="browser-actions">{tools}</div></div><div style={{padding:'8px 12px'}}><AddressBar placement="header" inputProps={{defaultValue:'https://atlas.example/projects'}} url="https://atlas.example/projects" pageTitle="Atlas Studio" onSubmit={event=>event.preventDefault()} onCopy={()=>{}} onSiteSettings={()=>{}} toolsDisabled={false} expanded={expanded} onToggleExtensions={()=>setExpanded(value=>!value)} extensions={<span>Extensions</span>} tools={null} navigation={navigation} mediaControl={<PictureInPictureButton state={{available:true,active:false,busy:busy}} disabled={disabled} onToggle={()=>window.actions.push('picture-in-picture')}/>} translation={{needed:true,translated:false,translating:busy,source:'fr',sourceName:'French',target:'en',targetName:'English'}} onTranslationAction={()=>{}}/></div><main style={{padding:'28px 24px',color:'var(--gray-12)'}}><div style={{width:'min(280px,100%)',marginBottom:16}}><SpaceHeading search={<SpaceGroupSearch name="Atlas Studio" value={spaceQuery} onChange={setSpaceQuery} focusRequest={spaceFocus} groups={demoGroups} tabs={demoTabs} groupId={groupId} onGroupChange={setGroupId} onSelectTab={tab=>window.actions.push(tab.id)}/>}><ChromeIconButton className="space-scope-trigger" label="Focus" icon={Focus}/><IconButton className="space-title-action" aria-label="Add tab" variant="ghost"><Plus size={16}/></IconButton><IconButton className="space-title-action" aria-label="Add group" variant="ghost"><FolderPlus size={16}/></IconButton><IconButton className="space-title-menu" aria-label="Space options" variant="ghost"><Ellipsis size={16}/></IconButton></SpaceHeading></div><button onClick={()=>setCommandOpen(true)}>Search command</button><CommandPalette open={commandOpen} onOpenChange={setCommandOpen} apps={demoTabs} select={tab=>window.actions.push(tab.id)} groupSource={undefined} newSpace={()=>{}}/><h1 style={{fontSize:22,fontWeight:600,margin:'0 0 8px'}}>Atlas Studio</h1><p style={{fontSize:13,color:'var(--gray-11)'}}>Hold Command to see shortcuts. Panels retain their drafts when toggled.</p><textarea aria-label="Retained draft" defaultValue="A draft stays here while using shortcuts." style={{width:'100%',height:100,boxSizing:'border-box',padding:12,border:'1px solid var(--gray-a5)',borderRadius:8,background:'var(--gray-2)',color:'inherit',font:'inherit'}}/><p style={{fontSize:12}}>Open: {opened.join(', ')||'None'}</p></main></div></div></Profiler></Theme>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`);
buildSync({entryPoints:[path.join(root,'entry.tsx')],bundle:true,minify:true,define:{'process.env.NODE_ENV':'"production"'},platform:'browser',external:['electron'],nodePaths:[path.join(project,'node_modules')],outfile:path.join(root,'entry.js'),jsx:'automatic'});
buildSync({entryPoints:[path.join(project,'src/main/shortcutHintInput.ts')],bundle:true,platform:'node',format:'cjs',outfile:path.join(root,'native.cjs')});
buildSync({entryPoints:[path.join(project,'src/browser/shortcuts.ts')],bundle:true,platform:'node',format:'cjs',outfile:path.join(root,'bindings.cjs')});
buildSync({entryPoints:[path.join(project,'src/main/shortcutCaptureScript.ts')],bundle:true,platform:'node',format:'cjs',outfile:path.join(root,'capture.cjs')});
const { shortcutCaptureScript } = require(path.join(root,'capture.cjs'));
buildSync({entryPoints:[path.join(project,'src/main/nativeShortcutHints.ts')],bundle:true,platform:'node',format:'cjs',external:['electron'],outfile:path.join(root,'overlay.cjs')});
const { NativeShortcutHints } = require(path.join(root,'overlay.cjs'));
const { registerShortcutHintInput } = require(path.join(root,'native.cjs'));
const { matchShortcut, defaultShortcuts } = require(path.join(root,'bindings.cjs'));
fs.writeFileSync(path.join(root,'index.html'),'<meta charset="utf-8"><link rel="stylesheet" href="entry.css"><body style="margin:0"><div id="root"></div><script src="entry.js"></script>');
const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));
let win, server, overlay, nativeTimings=[];
ipcMain.on('fixture-space-focus',event=>{assert.equal(event.sender,win.webContents);win.webContents.focus();});
ipcMain.handle('fixture-shortcut-hints',async(event,hints)=>{assert.equal(event.sender,win.webContents);const start=performance.now();const shown=await overlay.update(hints);if(hints.length&&shown)nativeTimings.push(performance.now()-start);return shown;});
const run = code => win.webContents.executeJavaScript(code);
async function capture(name){
  const base=await win.webContents.capturePage();
  if(overlay.window&&!overlay.window.isDestroyed()&&overlay.window.isVisible()){
    const badges=await overlay.window.webContents.capturePage();
    assert.deepEqual(base.getSize(),badges.getSize());
    const canvas=base.toBitmap(), pixels=badges.toBitmap();
    for(let offset=0;offset<canvas.length;offset+=4){const alpha=pixels[offset+3]/255;if(!alpha)continue;for(let channel=0;channel<3;channel++)canvas[offset+channel]=Math.round(pixels[offset+channel]*alpha+canvas[offset+channel]*(1-alpha));}
    fs.writeFileSync(path.join(output,`${name}.png`),nativeImage.createFromBitmap(canvas,base.getSize()).toPNG());
  }else fs.writeFileSync(path.join(output,`${name}.png`),base.toPNG());
}
async function hold(){
  for(let attempt=0;attempt<3;attempt++){
    app.focus({steal:true});win.focus();win.webContents.focus();
    const deadline=Date.now()+2000;
    while(!await run('document.hasFocus()&&!document.hidden')){if(Date.now()>deadline)throw new Error('The disposable review window could not retain macOS focus.');win.focus();win.webContents.focus();await pause(80);}
    await pause(80);const focusVersion=await run('window.focusVersion');
    await run('window.native("shortcut-hints-end");window.native("shortcut-hints-start")');await pause(350);
    const state=await run('({held:document.documentElement.dataset.shortcutHints,focused:document.hasFocus(),version:window.focusVersion})');
    if(state.held==='true')return;
    if(state.focused&&state.version===focusVersion)throw new Error('Shortcut reveal failed without a focus change.');
    // A macOS focus change correctly cancels teaching. Start a new hold only
    // after focusing again; never treat the cancelled attempt as a successful hold.
  }
  throw new Error('macOS repeatedly interrupted the disposable shortcut hold.');
}
async function checkGeometry(){return run(`(()=>{const visible=[...document.querySelectorAll('.shortcut-hint-badge:not([hidden])')];const boxes=visible.map(e=>e.getBoundingClientRect());return {count:visible.length,overflow:document.documentElement.scrollWidth>innerWidth,collisions:boxes.some((a,i)=>boxes.slice(i+1).some(b=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)),outside:boxes.some(r=>r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight)};})()`);}
function startPreview(){server=http.createServer((request,response)=>{const url=new URL(request.url,'http://localhost');const name=url.pathname==='/'?'index.html':url.pathname.slice(1);if(!['index.html','entry.js','entry.css'].includes(name)){response.writeHead(404);response.end();return;}response.setHeader('content-type',name.endsWith('.js')?'application/javascript':name.endsWith('.css')?'text/css':'text/html');response.end(fs.readFileSync(path.join(root,name)));});server.listen(0,'127.0.0.1',()=>console.log(`PREVIEW http://127.0.0.1:${server.address().port}/`));}
async function main(){
  await app.whenReady();
  if(process.argv.includes('--serve-only')){startPreview();return;}
  const results=[];
  for(const theme of ['light','dark'])for(const width of [1100,420]){
    win=new BrowserWindow({show:true,width,height:640,useContentSize:true,webPreferences:{nodeIntegration:true,contextIsolation:false}});
    overlay=new NativeShortcutHints(win);
    nativeTimings=[];
    await win.loadFile(path.join(root,'index.html'),{query:{theme}});await pause(250);
    app.focus({steal:true});win.focus();win.webContents.focus();await pause(400);
    const bounds=await run('JSON.stringify([...document.querySelectorAll("button[data-shortcut-action]")].map(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height];}))');
    const before=await run('({...window.counters})');
    const start=await run('performance.now()');await hold();
    if(!overlay.window)await hold(); // Native ownership can settle after renderer focus on macOS.
    const after=await run('({...window.counters})');
    assert.equal(after.renders,before.renders,'Hold must not commit React updates');
    assert.equal(after.preferences,before.preferences,'Hold must not load preferences');
    assert.equal(after.tooltips,before.tooltips,'Hold must not request a tooltip');
    assert.equal(await run('JSON.stringify([...document.querySelectorAll("button[data-shortcut-action]")].map(e=>{const r=e.getBoundingClientRect();return [r.x,r.y,r.width,r.height];}))'),bounds,'No layout shift');
    const geometry=await checkGeometry();assert.equal(geometry.overflow,false);assert.equal(geometry.collisions,false);assert.equal(geometry.outside,false);assert.ok(geometry.count>=12,JSON.stringify({theme,width,geometry,held:await run('document.documentElement.dataset.shortcutHints'),focused:await run('document.hasFocus()'),buttons:await run('document.querySelectorAll(\"button[data-shortcut-action]\").length')}));
    const attachment=await run(`(()=>{const badges=[...document.querySelectorAll('.shortcut-hint-badge:not([hidden])')];return badges.every(badge=>{const button=document.querySelector('button[data-shortcut-action="'+badge.dataset.shortcutAction+'"]');if(!button)return false;const b=badge.getBoundingClientRect(),r=button.getBoundingClientRect();const overlap=Math.min(b.bottom,r.bottom)-Math.max(b.top,r.top);const glyph=button.querySelector(':scope > svg');const g=glyph?.getBoundingClientRect();return overlap>=4.9&&b.left<r.right&&b.right>r.left&&(!g||!(b.left<g.right&&b.right>g.left&&b.top<g.bottom&&b.bottom>g.top));});})()`);
    assert.equal(attachment,true,'Every badge must overlap its own button corner and leave its icon clear');
    assert.equal(overlay.window.isFocusable(),false);
    assert.equal(BrowserWindow.getAllWindows().length,2,'One reusable native overlay, not one window per badge');
    assert.equal(await run('[...document.querySelectorAll("button[data-shortcut-action] > svg")].every(icon=>getComputedStyle(icon).opacity!=="0")'),true,'Icons stay visible');
    await capture(`${theme}-${width}-held`);
    await run('window.reset()');
    const point=await run('(()=>{const r=document.querySelector("[data-shortcut-action=\\"developer-sidebar\\"]").getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};})()');
    win.webContents.sendInputEvent({type:'mouseMove',...point});await pause(80);
    const tooltips=await run('window.counters.tooltips');
    await hold();await pause(180);
    assert.equal(await run('window.counters.tooltips'),tooltips,'Hover tooltips must not compete with held shortcut badges');
    await capture(`${theme}-${width}-hover`);
    await run('document.querySelector("[data-shortcut-action=\\"developer-sidebar\\"]").focus()');await pause(80);await hold();await capture(`${theme}-${width}-focus`);
    await run('window.reset();window.setDisabled(true);window.setBusy(true)');await pause(120);
    await run('document.querySelector("textarea").focus()');await pause(120);await hold();await capture(`${theme}-${width}-pending`);
    assert.equal(await run('document.querySelector("button[aria-label=\\"Stop loading\\"]").hasAttribute("aria-keyshortcuts")'),false);
    assert.equal(await run('document.querySelector(".shortcut-hint-badge[data-disabled=true]")!==null'),true);
    await run('window.reset();window.setDisabled(false);window.setBusy(false)');await pause(120);
    await run('window.customize(["Mod+Shift+KeyD"])');await pause(100);await hold();
    assert.equal(await run('document.querySelector("button[data-shortcut-action=\\"developer-sidebar\\"]").getAttribute("aria-keyshortcuts")'),'Meta+Shift+D');
    await capture(`${theme}-${width}-custom`);
    await run('window.reset();window.customize([])');await pause(100);await hold();
    assert.equal(await run('[...document.querySelectorAll(".shortcut-hint-badge")].some(e=>e.textContent==="⌥D")'),false);
    await run('window.reset();window.customize(["Mod+Alt+KeyD"])');await pause(100);
    // Native input from a focused webpage must reach the app's existing channel.
    const page=new WebContentsView({webPreferences:{contextIsolation:true}});win.contentView.addChildView(page);page.setBounds({x:24,y:300,width:Math.min(width-48,700),height:200});
    await page.webContents.loadURL('data:text/html,<body><input aria-label="Page input" value="Page content"></body>');
    await page.webContents.executeJavaScriptInIsolatedWorld(1060,[{code:shortcutCaptureScript(defaultShortcuts,true)}]);
    const inputLog=[];
    const stop=registerShortcutHintInput(page.webContents,action=>{inputLog.push(action);win.webContents.send('browser-shortcut',action);},true,win);
    page.webContents.on('before-input-event',(_,input)=>inputLog.push({type:input.type,key:input.key,code:input.code,meta:input.meta}));
    page.webContents.on('before-input-event',(event,input)=>{if(input.type!=='keyDown')return;const action=matchShortcut(input,defaultShortcuts,true);if(action){page.webContents.setIgnoreMenuShortcuts(true);win.webContents.send('browser-shortcut',action);}});
    page.webContents.focus();await pause(100);
    page.webContents.sendInputEvent({type:'keyDown',keyCode:'Meta',modifiers:['meta']});await pause(350);
    assert.equal(await run('document.documentElement.dataset.shortcutHints'),'true',JSON.stringify({theme,width,inputLog}));
    await capture(`${theme}-${width}-page-focus`);
    page.webContents.sendInputEvent({type:'keyDown',keyCode:'d',modifiers:['meta','alt']});await pause(100);
    assert.equal(await run('window.actions.includes("developer-sidebar")'),true);
    page.webContents.sendInputEvent({type:'keyUp',keyCode:'Meta'});await pause(80);
    assert.equal(await run('document.documentElement.dataset.shortcutHints'),undefined);
    assert.equal(await run('document.querySelector("textarea").value'),'A draft stays here while using shortcuts.');
    page.webContents.sendInputEvent({type:'keyDown',keyCode:'Meta',modifiers:['meta']});
    page.webContents.sendInputEvent({type:'keyDown',keyCode:'f',modifiers:['meta','alt']});await pause(160);
    assert.equal(await run('document.activeElement.matches(\'input[aria-label="Search Atlas Studio"]\')'),true,'Native page shortcut focuses current-space search');
    assert.equal(await run('document.activeElement.value'),'');
    win.webContents.sendInputEvent({type:'keyUp',keyCode:'Meta'});
    await capture(`${theme}-${width}-space-search`);

    stop();win.contentView.removeChildView(page);page.webContents.close();
    // Measure just the reveal callback, separate from the intentional 300ms delay.
    const elapsed=await run(`(()=>{window.reset();let begin=performance.now();const observer=new MutationObserver(()=>{if(document.documentElement.dataset.shortcutHints==='true'){window.revealElapsed=performance.now()-begin;observer.disconnect();}});observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-shortcut-hints']});window.native('shortcut-hints-start');return begin;})()`);
    await pause(350);
    const revealElapsed=await run('window.revealElapsed');
    results.push({theme,width,...geometry,reactCommitsOnReveal:after.renders-before.renders,revealElapsedMs:revealElapsed,revealOverDelayMs:revealElapsed-300,nativeFirstPaintMs:nativeTimings[0],nativeCachedPaintMs:nativeTimings.at(-1)});
    await run('window.reset()');win.destroy();win=undefined;overlay=undefined;
  }
  fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(results,null,2));
  console.log(`PASS shortcut hints: 4 production layouts, no collisions or reflow, focus/pending/custom bindings, retained drafts and native webpage modifier/release. Evidence: ${output}`);
  console.log(JSON.stringify(results));
  if(serve)startPreview();
  else finish(0);
}
function finish(code){server?.close();if(win&&!win.isDestroyed())win.destroy();fs.rmSync(root,{recursive:true,force:true});app.exit(code);}
main().catch(error=>{console.error(error);finish(1);});
