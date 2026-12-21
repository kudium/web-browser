// Native mouse regression for the production sidebar widget and its layout-only menu wrapper.
const {app, BrowserWindow} = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const {execFileSync,execFile} = require('node:child_process');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-suggestions-'));
app.setPath('userData', path.join(temporary, 'profile'));
app.once('will-quit',()=>fs.rmSync(temporary,{recursive:true,force:true,maxRetries:5,retryDelay:100}));
const evidence = path.resolve('release', `local-suggestions-${Date.now()}`);
fs.mkdirSync(evidence, {recursive:true});
(async()=>{
await require('esbuild').build({
  stdin:{resolveDir:process.cwd(), loader:'tsx', contents:`
    import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
    import {SuggestionsWidget} from './src/components/UI/SuggestionsWidget';
    import {ActionSuggestions} from './src/components/UI/ActionSuggestions';
    import './src/renderer/index.css';
    import {localDay} from './src/browser/todos';
    const entries=[{id:'one',noteId:'list',title:'Review the launch checklist and confirm the remaining details',today:localDay()},{id:'two',noteId:'list',title:'Send the approved design',today:localDay()}];
    window.reads=0;window.tips=0;
    window.electron={passwordManager:async request=>{
      if(request.action==='todos'){
        window.reads++;
        if(request.scope==='group:private')return entries.map(item=>({...item,scope:request.scope}));
        if(request.scope==='group:next')return new Promise(resolve=>{window.nextGroup=()=>resolve(entries);});
        if(request.scope==='group:slow')return new Promise(resolve=>{window.deliver=()=>resolve(entries);});
        return entries;
      }
      if(request.action==='todoChange'){window.changes.push(request);return new Promise((resolve,reject)=>{window.finish=resolve;window.fail=()=>reject(new Error('Could not save task'));});}
      return [];
    },siteDeveloper:{onSuggestionsChanged:()=>()=>{}}};
    window.changes=[];window.opened=0;window.addEventListener('kudiumbrowser-open-note',()=>window.opened++);
    function Fixture(){const [group,setGroup]=React.useState('start');window.switchGroup=setGroup;const [expanded,setExpanded]=React.useState(true);window.collapse=()=>setExpanded(false);return <Theme appearance={window.appearance}><main className="workspace" style={{height:'100vh'}}><aside className="workspace-sidebar" style={{width:window.sidebarWidth,minWidth:0,height:'100vh',padding:8,boxSizing:'border-box'}}><header className="sidebar-navigation">Window chrome</header><div style={{flex:1}}/><SuggestionsWidget expanded={expanded} onHide={()=>setExpanded(false)}><ActionSuggestions groupId={group} scope={'group:'+group} onMarketplace={()=>true}/></SuggestionsWidget><footer className="sidebar-bottom">Workspace</footer></aside></main></Theme>}
    createRoot(document.getElementById('root')).render(<Fixture/>);
  `},bundle:true,outfile:path.join(temporary,'renderer.js'),jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},
  plugins:[{name:'fixture-data',setup(build){
    build.onResolve({filter:/browser\/client$/},()=>({path:'browser',namespace:'fixture'}));
    build.onResolve({filter:/\/BrowserRecommendations$/},()=>({path:'recommendations',namespace:'fixture'}));
    build.onLoad({filter:/^recommendations$/,namespace:'fixture'},()=>({loader:'js',contents:'export function BrowserRecommendations(){window.tips++;return "All tasks complete";}'}));
    build.onLoad({filter:/.*/,namespace:'fixture'},()=>({loader:'js',contents:'export const browser={nativeMenu:async items=>{window.menus=(window.menus||[]).concat([items.map(i=>i.label)]);return null;}};'}));
  }}],
});
// Optional reproduction of the pre-fix native boundary, without editing production CSS.
if(process.argv.includes('--baseline'))fs.appendFileSync(path.join(temporary,'renderer.css'),'\n.workspace-sidebar .suggestions-widget { -webkit-app-region:initial !important; }');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
await app.whenReady();
{
  const window=new BrowserWindow({show:true,frame:false,webPreferences:{sandbox:true,backgroundThrottling:false}});
  window.webContents.on('console-message',event=>{if(event.level==='error')console.error(event.message);});
  const evaluate=source=>window.webContents.executeJavaScript(source);
  const until=async(source,label)=>{for(let n=0;n<100;n++){if(await evaluate(source))return;await wait(20);}throw new Error(label);};
  const capture=async(name)=>fs.writeFileSync(path.join(evidence,name+'.png'),(await window.webContents.capturePage()).toPNG());
  let nativeMouse;
  if(process.argv.includes('--os-mouse')){
    const source=path.join(temporary,'mouse.swift'),executable=path.join(temporary,'mouse');
    fs.writeFileSync(source,`import CoreGraphics\nimport Foundation\nif !CGPreflightPostEventAccess() { exit(2) }\nlet point=CGPoint(x:Double(CommandLine.arguments[1])!,y:Double(CommandLine.arguments[2])!)\nfunc post(_ type:CGEventType){CGEvent(mouseEventSource:nil,mouseType:type,mouseCursorPosition:point,mouseButton:.left)?.post(tap:.cghidEventTap)}\npost(.mouseMoved)\nThread.sleep(forTimeInterval:0.1)\nif CommandLine.arguments[3]=="click" {post(.leftMouseDown);Thread.sleep(forTimeInterval:0.08);post(.leftMouseUp)}\n`);
    execFileSync('/usr/bin/swiftc',[source,'-o',executable]);
    nativeMouse=async(point,mode)=>{app.focus({steal:true});window.focus();await wait(100);const b=window.getContentBounds();await new Promise((resolve,reject)=>execFile(executable,[String(b.x+point.x),String(b.y+point.y),mode],error=>error?reject(error):resolve()));};
  }
  const mouseMove=async(point)=>{if(nativeMouse)await nativeMouse(point,'move');else window.webContents.sendInputEvent({type:'mouseMove',...point});await wait(100);};
  const move=async(selector)=>{const point=await evaluate(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);await mouseMove(point);return point;};
  const click=async(selector)=>{const point=await move(selector);if(nativeMouse)await nativeMouse(point,'click');else{window.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});window.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});}await wait(100);};
  try{
    for(const width of [360,240])for(const appearance of ['light','dark']){
      window.setContentSize(width+400,500);
      fs.writeFileSync(path.join(temporary,'index.html'),`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="renderer.css"><div id="root"></div><script>window.sidebarWidth=${width};window.appearance=${JSON.stringify(appearance)}</script><script src="renderer.js"></script>`);
      await window.loadFile(path.join(temporary,'index.html'));
      // Keyboard checks must not depend on which app is in front.
      if(!window.webContents.debugger.isAttached())window.webContents.debugger.attach('1.3');await window.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
      if(nativeMouse){app.focus({steal:true});window.focus();}window.webContents.focus();
      await until('document.hasFocus() && !!document.querySelector(".suggestions-widget[data-open=true]")','Widget ready');await wait(300);
      assert.equal(await evaluate('document.querySelector(".workspace-sidebar").getBoundingClientRect().width'),width,'Actual sidebar width');
      await evaluate(`window.original=document.querySelector('.suggestion-open');window.startHeight=document.querySelector('.suggestions-widget').offsetHeight;window.startReads=window.reads;window.switchGroup('slow');undefined`);
      await until('!!window.deliver','Delayed group load');
      await wait(160);
      assert(await evaluate("window.original===document.querySelector('.suggestion-open') && !window.tips && window.startHeight===document.querySelector('.suggestions-widget').offsetHeight"),'Shared task stays in place throughout the pending read');
      await capture(`${width}-${appearance}-switch`);
      await evaluate('window.deliver();undefined');await wait(80);
      await evaluate("window.switchGroup('start');undefined");await wait(100);
      assert(await evaluate("window.reads===window.startReads+1 && !window.tips && window.original===document.querySelector('.suggestion-open')"),'Cached return has no extra read or remount');
      await evaluate("window.switchGroup('private');undefined");await wait(120);
      await evaluate("window.switchGroup('next');undefined");
      await until('!!window.nextGroup','Waiting for next group');
      await wait(120);
      assert(await evaluate("!document.querySelector('.suggestion-open') && !window.tips && window.startHeight===document.querySelector('.suggestions-widget').offsetHeight"),'Only the prior card height survives a private group switch');
      await evaluate('window.nextGroup();undefined');await until('!!document.querySelector(".suggestion-open")','Next task');
      await mouseMove({x:width+50,y:20});
      const metrics=()=>evaluate(`(()=>{const widget=document.querySelector('.suggestions-widget'),button=document.querySelector('.suggestion-complete-overlay'),label=document.querySelector('.suggestion-open'),r=label.getBoundingClientRect(),b=button.getBoundingClientRect();return{region:getComputedStyle(widget).webkitAppRegion,opacity:getComputedStyle(button).opacity,pointer:getComputedStyle(button).pointerEvents,disabled:button.disabled,label:[r.x,r.width],button:[b.x,b.y,b.width,b.height],fit:b.x>=0&&b.right<=${width},overflow:document.documentElement.scrollWidth>innerWidth}})()`);
      const before=await metrics();assert.equal(before.opacity,'0');assert.equal(before.overflow,false);
      await move('.suggestion-open');const hover=await metrics();
      await capture(`${width}-${appearance}-hover`);
      assert.equal(hover.opacity,'1','Native hover reveals Complete');assert.equal(hover.pointer,'auto');assert.equal(hover.region,'no-drag','Visible widget excludes window dragging');assert(hover.fit);assert.deepEqual(hover.label,before.label,'Hover does not shrink the title');
      const snooze=async()=>{await wait(250);return evaluate(`(()=>{const b=document.querySelector('.suggestion-snooze-overlay button'),r=b.getBoundingClientRect(),o=document.querySelector('.suggestion-open').getBoundingClientRect(),q=document.querySelector('.suggestion-queue-picker').getBoundingClientRect(),s=getComputedStyle(b);return{opacity:s.opacity,pointer:s.pointerEvents,size:[r.width,r.height],overTitle:r.left<o.right&&r.right<=q.left+1,centered:Math.abs(r.y+r.height/2-q.y-q.height/2)<=1}})()`);};
      assert.deepEqual(await snooze(),{opacity:'1',pointer:'auto',size:[24,24],overTitle:true,centered:true},'Hover reveals Snooze over the title');
      await mouseMove({x:width+50,y:20});assert.equal((await snooze()).opacity,'0','Snooze hides without hover');await capture(`${width}-${appearance}-idle`);
      await move('.suggestion-snooze-overlay button');await wait(250);await capture(`${width}-${appearance}-snooze-hover`);
      await click('.suggestion-snooze-overlay button');assert.deepEqual(await evaluate('window.menus'),[['For 1 Hour','Until Tomorrow','Until Next Week']]);
      assert.equal(await evaluate('window.opened'),0,'Snooze does not open the task');await evaluate('document.activeElement.blur();undefined');
      await click('.suggestion-complete-overlay');await until('window.changes.length===1','Native click completes task');
      assert.equal(await evaluate('window.opened'),0,'Completion does not open the task');
      assert.deepEqual(await evaluate('window.changes[0]'),{action:'todoChange',id:'list',taskId:'one',change:'complete',scope:undefined});
      await evaluate('document.activeElement.blur();undefined');await move('.sidebar-navigation');assert.equal((await metrics()).opacity,'1','Pending Complete stays visible without hover');assert.equal((await metrics()).disabled,true);await capture(`${width}-${appearance}-pending`);
      await evaluate('window.fail();undefined');await until('!!document.querySelector("[role=alert]")','Save error remains actionable');await capture(`${width}-${appearance}-error`);
      await evaluate('document.querySelector(".suggestion-open").focus();undefined');window.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});window.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});await until('document.activeElement.matches(".suggestion-complete-overlay:focus-visible")','Tab reaches Complete with keyboard focus');assert.equal((await metrics()).opacity,'1','Keyboard focus reveals Complete');assert.notEqual(await evaluate('getComputedStyle(document.activeElement).boxShadow'),'none','Shared visible keyboard highlight');await capture(`${width}-${appearance}-focus`);
      window.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});window.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});await until('document.activeElement.matches(".suggestion-snooze-overlay button:focus-visible")','Tab then reaches Snooze');await wait(250);await capture(`${width}-${appearance}-snooze-focus`);await evaluate('document.querySelector(".suggestion-complete-overlay").focus();undefined');
      window.webContents.sendInputEvent({type:'keyDown',keyCode:'Space'});window.webContents.sendInputEvent({type:'keyUp',keyCode:'Space'});await until('window.changes.length===2','Keyboard completion retries');
      await evaluate('window.finish();undefined');await until('document.querySelector(".suggestion-open").textContent.includes("Send the approved design")','Completion advances to next task');
      await click('.suggestion-complete-overlay');await until('window.changes.length===3','Next task can complete');await evaluate('window.finish();undefined');await until('!document.querySelector(".suggestion-complete-overlay")','Completed tasks leave the widget');
      await evaluate('window.collapse();undefined');await wait(300);assert.equal(await evaluate('document.querySelector(".suggestions-reveal").inert'),true);
    }
    console.log('PASS native hover, click and keyboard completion, pending/error recovery, both themes and sidebar widths. Evidence: '+evidence);
  }finally{window.destroy();}
  app.quit();
}
})().catch(error=>{console.error(error);app.exit(1);});
