const { app, BrowserWindow } = require('electron');
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  assert = require('assert');
const project = path.resolve(__dirname, '../..');
const root = fs.mkdtempSync(
  path.join(os.tmpdir(), 'kudium-ai-reply-layout-')
);
app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
fs.writeFileSync(
  path.join(root, 'entry.tsx'),
  `
import {developerProjectStore} from '${project}/src/browser/developerProjectStore';
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import '${project}/node_modules/@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';import {AISidebar} from '${project}/src/components/UI/AISidebar';
let configuration={endpoint:'http://localhost:11434/v1',model:'qwen35-fast:latest',hasKey:false,richResponses:true,providers:[{endpoint:'http://localhost:11434/v1',model:'qwen35-fast:latest',hasKey:false,remembered:false},{endpoint:'https://api.openai.com/v1',model:'gpt-fixture',hasKey:true,remembered:true}]};window.sent=[];window.replies=[];window.preferenceOpens=0;
window.workspaceOpens=0;
window.electron={browser:{managedWorkspace:async action=>{if(action==='open')window.workspaceOpens++;return {path:'/profile/Kudium Workspace'}}},ipcRenderer:{on:()=>()=>{},sendMessage:()=>{}},ai:{
 openPreferences:async()=>{window.preferenceOpens++;},settings:async patch=>{configuration={...configuration,...patch,hasKey:patch?.endpoint?configuration.providers.find(p=>p.endpoint===patch.endpoint)?.hasKey||false:configuration.hasKey};window.configuration=configuration;return configuration;},onSettings:()=>()=>{},models:async config=>config?.engine==='t3'||(!config&&configuration.engine==='t3')?['codex/model-one','claudeAgent/model-two']:config?.engine==='opencode'||(!config&&configuration.engine==='opencode')?['fixture/model-one','fixture/model-two','second/model-three']:configuration.endpoint.startsWith('http://localhost')?['qwen35-fast:latest']:['gpt-fixture','gpt-other',...Array.from({length:1200},(_,i)=>'catalog-model-'+i)],
 permissions:async()=>({effectiveMode:'standard',mode:'standard'}),onPermissions:()=>()=>{},
 taskStatus:async()=>({busy:false,resumable:false}),mcpStatus:async()=>({running:false}),onMCP:()=>()=>{},
 onEvent:f=>{window.emit=f;return()=>{};},groups:async next=>({groups:[{id:'atlas',name:'Atlas Studio',slug:'atlas',tabs:[{id:'atlas-tab',name:'Preview',url:'https://example.test'}]}],groupId:next===undefined?'atlas':next}),onScope:()=>()=>{},
 queue:async()=>({messages:[],paused:false}),onQueue:()=>()=>{},run:async prompt=>{window.sent.push(prompt);return true;},
 feedback:async(id,answer)=>{window.replies.push({id,answer});window.emit({type:'feedback',text:''});},
 stop:async()=>{},activityLog:async()=>[],activityDebug:async value=>{if(value!==undefined){window.debugCapture=value;window.debugChanged?.(value);}return !!window.debugCapture;},onActivityDebug:f=>{window.debugChanged=f;return()=>{window.debugChanged=undefined;};},onActivityLog:f=>{window.logUpdate=f;return()=>{window.logUpdate=undefined;};},savedAttachments:async()=>[],skills:async()=>[]},siteDeveloper:{project:async(id,action)=>{if(action==='folder'){window.folderOpens=(window.folderOpens||0)+1;return {name:'Atlas Studio',path:'/atlas',available:true};}if(action==='link'){window.linkCalls=(window.linkCalls||0)+1;return {name:'Atlas Studio',path:'/atlas',available:true};}return null;},onPagesChanged:()=>()=>{}}} as any;window.setProject=p=>developerProjectStore.set('atlas-tab',p);
if(${process.argv.includes('--engine-send-only')}){
  window.currentChat={selectedId:'first',history:[],draft:'',conversations:[]};
  window.engineScopeChanges=[];
  const groups=window.electron.ai.groups;
  window.electron.ai.groups=async next=>{
    if(next!==undefined)window.engineScopeChanges.push(next);
    return groups(next);
  };
  window.electron.ai.attachContext=async ({id})=>({kind:'tab',id,name:'Preview',groupId:'atlas',icon:'',tabCount:1});
  window.electron.ai.conversations=async request=>{
    if(request.action==='workspace'){
      window.currentChat=request.groupId===null
        ? {selectedId:'browser',workspaceScope:'kudium:browser',history:[],draft:'',conversations:[]}
        : window.originalChat;
    }
    return window.currentChat;
  };
  window.electron.ai.onConversations=fn=>{window.updateChat=fn;return()=>{};};
  window.electron.ai.savedAttachments=async()=>{throw Error("No handler registered for 'ai-saved-attachments'")};
  window.refreshWorkspace=()=>developerProjectStore.refresh('atlas-tab');
}
if(${process.argv.includes('--reactions-only')}){
window.reactionHistory=[];window.reactionRequests=[];
window.electron.ai.run=async task=>{window.sent.push(task);setTimeout(()=>window.emit({type:'done',text:'',conversationId:'fixture-chat'}),20);return !window.queueReaction;};
window.electron.ai.conversations=async request=>{
 if(request.action==='react'){
  window.reactionRequests.push(request);
  if(window.deferReaction)await new Promise((resolve,reject)=>{window.finishReaction=resolve;window.failReaction=reject;});
  const message=window.reactionHistory.find(e=>e.messageId===request.messageId);
  if(request.reaction===null)delete message.reaction;else message.reaction=request.reaction;
 }
 return {selectedId:'fixture-chat',history:window.reactionHistory.map(e=>({...e})),draft:'',conversations:[{id:'fixture-chat',title:'Feedback fixture',updatedAt:1,paused:false}]};
};window.electron.ai.onConversations=()=>()=>{};
}
function Fixture(){const [activeTabId,setActiveTab]=React.useState(undefined);window.setFixtureTab=setActiveTab;const [workingTabs,setWorkingTabs]=React.useState([]);window.setWorkingTabs=setWorkingTabs;return <Theme appearance={new URLSearchParams(location.search).get('theme') as any}><AISidebar activeTabId={activeTabId} workingTabs={workingTabs}/></Theme>;}
createRoot(document.getElementById('root')).render(<Fixture/>);
`
);
const plugin = {
  name: 'fixture',
  setup(build) {
    build.onLoad(
      { filter: /\/(AppManager|groupAccess|client|DeveloperTerminal)\.tsx?$/ },
      ({ path: p }) => {
        if (p.endsWith('/AppManager.ts'))
          return {
            contents:
              'export const AppManager={getAll:()=>[]};export const ScreenManager={getLastAppId:()=>undefined};',
          };
        if (p.endsWith('/groupAccess.ts'))
          return {
            contents:
              'export const useGroupAccess=()=>({ready:true,protected:[],unlocked:[],available:true});export const lockedGroup=()=>false;',
          };
        if (p.endsWith('/client.ts'))
          return {
            contents:
              'export const browser={onState:()=>()=>{},onTabRequest:()=>()=>{},command:()=>{},tooltip:async()=>{},nativeMenu:async()=>undefined};',
          };
        return { contents: 'export const DeveloperTerminal=()=>null;' };
      }
    );
  },
};
app.whenReady().then(async () => {
  try {
    await require(project + '/node_modules/esbuild').build({
      entryPoints: [path.join(root, 'entry.tsx')],
      bundle: true,
      platform: 'browser',
      jsx: 'automatic',
      nodePaths: [project + '/node_modules'],
      outdir: root, entryNames:'preview', format:'esm', splitting:true,
      define:{'process.env.NODE_ENV':'"production"'},
      plugins: [plugin],
      loader: {
        '.woff2': 'dataurl',
        '.woff': 'dataurl',
        '.ttf': 'dataurl',
        '.svg': 'dataurl',
        '.png': 'dataurl',
      },
    });
    fs.writeFileSync(
      path.join(root, 'index.html'),
      '<html><head><link rel="stylesheet" href="preview.css"></head><body><div id="root"></div><script type="module" src="preview.js"></script></body></html>'
    );
    for (const theme of ['light', 'dark'])
      for (const width of (process.argv.includes('--reactions-only')?[260,640]:[368,640])) {
        const win = new BrowserWindow({
          width,
          height: 740,
          useContentSize: true,
          show: true,
          webPreferences: { contextIsolation: false },
        });
        win.webContents.on('console-message',(_e,...args)=>console.log('Renderer:',...args));
        const run = async (code) => {
          try { return await win.webContents.executeJavaScript(code); }
          catch (error) { console.error('Failed composer UI expression:', code); throw error; }
        };
        await win.loadFile(path.join(root, 'index.html'), { query: { theme } });
        await new Promise((r) => setTimeout(r, 300));
        await run(`document.querySelector('.ai-sidebar').style.width='100%'`);
        const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        const evidence=process.env.KUDIUM_REPLY_LAYOUT_EVIDENCE;
        const capture=async name=>{if(evidence){if(process.argv.includes('--reactions-only'))await pause(100);fs.mkdirSync(evidence,{recursive:true});fs.writeFileSync(path.join(evidence,`${width}-${theme}-${name}.png`),(await win.webContents.capturePage()).toPNG());}};
        if(process.argv.includes('--engine-send-only')){
          await require('./ai-engine-send-acceptance.cjs')({win,run,pause,capture,assert});
          win.destroy();
          continue;
        }
        if(process.argv.includes('--reactions-only')){
          const until=async code=>{for(let n=0;n<100;n++){if(await run(code))return;await pause(20);}throw Error('Reaction fixture timed out: '+code);};
          await run("const message={type:'message',text:'Here is a clear answer with one useful next step.',messageId:'reply',conversationId:'fixture-chat'};window.reactionHistory.push(message);window.emit(message);undefined");
          await until(String.raw`!!document.querySelector("[aria-label=\"Loved it\"]")`);
          app.focus({steal:true});win.focus();win.webContents.focus();await pause(100);win.webContents.sendInputEvent({type:'mouseMove',x:1,y:1});await pause(100);
          const metrics=()=>run("(()=>{const text=document.querySelector('.ai-markdown'),actions=document.querySelector('.ai-message-actions'),r=text.getBoundingClientRect(),buttons=[...actions.querySelectorAll('button')].map(e=>e.getBoundingClientRect());return {text:[r.width,r.height],opacity:getComputedStyle(actions).opacity,fit:buttons.every(b=>b.left>=0&&b.right<=innerWidth),overflow:document.documentElement.scrollWidth>innerWidth};})()");
          const before=await metrics();assert.equal(before.opacity,'0');assert(before.fit&&!before.overflow);await capture('reactions-normal');
          await run(`(()=>{const input=document.querySelector('[aria-label="Task for AI"]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'Keep this draft');input.dispatchEvent(new Event('input',{bubbles:true}));})();undefined`);
          const point=await run("(()=>{const r=document.querySelector('.ai-message').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()");
          win.webContents.sendInputEvent({type:'mouseMove',...point});await until("getComputedStyle(document.querySelector('.ai-message-actions')).opacity==='1'");assert.equal((await metrics()).opacity,'1');assert.deepEqual((await metrics()).text,before.text);await capture('reactions-hover');
          const click=async label=>{const selector=JSON.stringify('[aria-label="'+label+'"]');const hover=await run('(()=>{const r=document.querySelector('+selector+').closest(".ai-message").getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()');win.webContents.sendInputEvent({type:'mouseMove',...hover});await until('getComputedStyle(document.querySelector('+selector+').parentElement).opacity==="1"');if(label==='Go ahead'){assert(await run('(()=>{const buttons=[...document.querySelector('+selector+').parentElement.querySelectorAll("button")];return buttons.every(e=>e.getBoundingClientRect().right<=innerWidth)})()'));await capture('reactions-decision-hover');}const point=await run('(()=>{const r=document.querySelector('+selector+').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()');win.webContents.sendInputEvent({type:'mouseMove',...point});win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});await pause(100);};
          await click('Helpful');await until(String.raw`document.querySelector("[aria-label=\"Helpful\"]").getAttribute("aria-pressed")==="true"`);
          win.webContents.sendInputEvent({type:'mouseMove',x:1,y:1});await pause(120);assert.equal((await metrics()).opacity,'1');assert.deepEqual((await metrics()).text,before.text);await capture('reactions-selected');
          await click('Helpful');await until(String.raw`document.querySelector("[aria-label=\"Helpful\"]").getAttribute("aria-pressed")==="false"`);
          await run(String.raw`window.deferReaction=true;undefined`);await click('Loved it');await until(String.raw`document.querySelector("[aria-label=\"Loved it\"]").disabled`);await capture('reactions-pending');
          await run(String.raw`window.deferReaction=false;window.failReaction(new Error("Save unavailable"));undefined`);await until(String.raw`!!document.querySelector(".ai-message-reaction-error")`);await capture('reactions-error');
          await click('Loved it');await until(String.raw`document.querySelector("[aria-label=\"Loved it\"]").getAttribute("aria-pressed")==="true"`);
          app.focus({steal:true});win.focus();win.webContents.focus();await pause(100);
          await until(String.raw`!document.querySelector("[aria-label=\"Helpful\"]").disabled`);
          await run(String.raw`document.querySelector("[aria-label=\"Loved it\"]").focus();undefined`);
          if(!win.webContents.debugger.isAttached())win.webContents.debugger.attach('1.3');
          for(const type of ['keyDown','keyUp'])await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent',{type,key:'ArrowLeft',code:'ArrowLeft',windowsVirtualKeyCode:37});
          await pause(100);
          assert(await run(String.raw`document.activeElement.matches("[aria-label=\"Loved it\"]:focus-visible")`),'Keyboard focus is visible');assert.notEqual(await run(String.raw`getComputedStyle(document.activeElement).boxShadow`),'none','Shared keyboard highlight');await capture('reactions-focus');
          assert.deepEqual(await run(String.raw`window.reactionRequests.map(r=>[r.id,r.messageId,r.reaction])`),[['fixture-chat','reply','helpful'],['fixture-chat','reply',null],['fixture-chat','reply','love'],['fixture-chat','reply','love']]);
          assert.equal(await run(String.raw`window.sent.length`),2);
          assert.equal(await run(String.raw`document.querySelector("[aria-label=\"Task for AI\"]").value`),'Keep this draft','Reactions retain the draft');
          assert.deepEqual(await run(String.raw`[...document.querySelectorAll('.ai-user .ai-message-content')].map(e=>e.textContent.trim())`),['👍 Helpful','❤️ Loved it'],'Feedback stays concise in the transcript');
          assert(await run(String.raw`window.sent.every(task=>task.conversationId==='fixture-chat'&&task.attachmentIds.length===0)`),'Feedback stays in the selected chat');
          assert(await run(String.raw`window.sent[0].prompt.includes('acknowledge briefly')&&!window.sent[0].prompt.includes('Go ahead')`),'Helpful feedback does not grant approval');
          await run("const decision={type:'message',text:'Should I continue with the proposed next step?',messageId:'decision',feedbackId:'question-yes',suggestions:['Yes','No'],conversationId:'fixture-chat'};window.reactionHistory.push(decision);window.emit(decision);window.emit({type:'feedback',text:'',feedbackId:'question-yes',conversationId:'fixture-chat'});undefined");
          await until(String.raw`!!document.querySelector("[aria-label=\"Go ahead\"]")`);
          assert(await run(String.raw`!document.querySelector('.ai-reply-choices')`),'Decision choices have one quick action path');
          await run(String.raw`document.querySelector("[aria-label=\"Go ahead\"]").closest('.ai-message').scrollIntoView({block:'center'});undefined`);await pause(150);await capture('reactions-decision');
          await click('Go ahead');await until(String.raw`window.replies.length===1`);
          assert.deepEqual(await run(String.raw`window.replies[0]`),{id:'question-yes',answer:'Go ahead with the proposed next step.'});
          await run("const revision={type:'message',text:'Proceed with these changes?',messageId:'revision',feedbackId:'question-no',suggestions:['Continue','Cancel'],conversationId:'fixture-chat'};window.reactionHistory.push(revision);window.emit(revision);window.emit({type:'feedback',text:'',feedbackId:'question-no',conversationId:'fixture-chat'});undefined");
          await until(String.raw`!!document.querySelector("[aria-label=\"Revise\"]")`);
          await run(String.raw`document.querySelector("[aria-label=\"Revise\"]").closest('.ai-message').scrollIntoView({block:'center'});undefined`);await pause(150);
          await click('Revise');await until(String.raw`window.replies.length===2`);
          assert.deepEqual(await run(String.raw`window.replies[1]`),{id:'question-no',answer:'Please revise the proposed next step and show me the updated plan before proceeding.'});
          assert.equal(await run(String.raw`window.sent.length`),2,'Decisions answer the pending request, not a new task');
          await run(String.raw`const proposal={type:'message',text:'I can improve the page.\n\nWould you like me to implement this?',messageId:'proposal',conversationId:'fixture-chat'};window.reactionHistory.push(proposal);window.emit(proposal);window.emit({type:'done',text:'',conversationId:'fixture-chat'});undefined`);
          await until(String.raw`!!document.querySelector("[aria-label=\"Go ahead\"]")`);
          await run(String.raw`document.querySelector("[aria-label=\"Go ahead\"]").closest('.ai-message').scrollIntoView({block:'center'});undefined`);await pause(120);await capture('reactions-proposal');
          await click('Go ahead');await until(String.raw`window.sent.length===3`);
          assert(await run(String.raw`window.sent[2].responseReaction.decision===true&&window.sent[2].responseReaction.messageId==='proposal'&&window.sent[2].prompt.startsWith('Go ahead with the proposed next step.')`),'A finished proposal starts an explicit continuation turn');
          assert.equal(await run(String.raw`[...document.querySelectorAll('.ai-user .ai-message-content')].at(-1).textContent.trim()`),'👍 Go ahead');

          assert(await run(String.raw`!!document.querySelector("[aria-label=\"Reply to\"]")`));win.destroy();continue;
        }
        if(!await run(`!!document.querySelector('[aria-label="AI model"]')`)) console.log(await run('document.body.innerText'));
        assert(await run(`!!document.querySelector('[aria-label="AI model"]')`),'Model picker missing');
        assert(await run(`document.querySelector('.ai-project-breadcrumb button').textContent.includes('Kudium Workspace')`),'Direct API shows the managed workspace before linking');
        assert(await run(`!!document.querySelector('.ai-composer-controls [aria-label="AI permissions"]')`),'Permissions have their own footer control');
        assert(await run(`(()=>{const p=document.querySelector('[aria-label="AI permissions"]'),g=document.querySelector('[aria-label="AI scope"]'),m=document.querySelector('[aria-label="AI model"]');const bounds=[p,g,m].map(e=>e.getBoundingClientRect());return Math.max(...bounds.map(r=>r.top))-Math.min(...bounds.map(r=>r.top))<2&&bounds.every(r=>r.left>=0&&r.right<=innerWidth);})()`),'Permission, group and model controls fit the same footer row');
        await run(`document.querySelector('[aria-label="AI permissions"]').click()`);await pause(80);
        assert(await run(`!![...document.querySelectorAll('[role="option"]')].find(e=>e.textContent.includes('Full access'))`),'Permission choices open directly');
        assert(await run(`!document.querySelector('.group-picker-search input')`),'No group picker opened with permissions');
        await run(`document.querySelector('[aria-label="AI permissions"]').click()`);await pause(80);
        const modelAligned = `(()=>{const m=document.querySelector('[aria-label="AI model"]'),r=m.getBoundingClientRect(),c=m.querySelector('svg:last-child').getBoundingClientRect(),s=document.querySelector('.ai-send-button').getBoundingClientRect();return r.right-c.right<=16&&s.left-r.right<=8&&s.left>=r.right;})()`;
        assert(await run(modelAligned),'Model chevron fits its control and sits beside Send');
        await run(`document.querySelector('[aria-label="AI model"]').click()`);await pause(240);
        await capture('preferences-shortcut');
        assert(await run(`(()=>{const e=document.querySelector('[aria-label="Open AI preferences"]'),r=e.getBoundingClientRect();return e.textContent==='AI preferences'&&Math.abs(r.height-28)<1&&r.left>=0&&r.right<=innerWidth&&r.width>100;})()`),'Model options include a compact preferences shortcut within the popover');
        await run(`document.querySelector('[aria-label="Open AI preferences"]').focus()`);await pause(80);await capture('preferences-shortcut');
        await run(`document.querySelector('[aria-label="Open AI preferences"]').click()`);await pause(240);
        assert(await run(`window.preferenceOpens===1&&!document.querySelector('[aria-label="Open AI preferences"]')&&window.sent.length===0`),'Shortcut closes the popup, opens the existing AI preferences route once, and never sends');
        if(process.env.KUDIUM_MODEL_SHORTCUT_ONLY==='1'){win.destroy();continue;}


        await run(`window.emit({type:'user',text:'Earlier user message'});window.emit({type:'message',text:'Earlier AI reply\\nSecond line'});`);await pause(80);
        await run(`(()=>{const e=document.querySelector('[aria-label="Task for AI"]');const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;setter.call(e,'My new reply');e.dispatchEvent(new Event('input',{bubbles:true}));document.activeElement?.blur();})()`);
        win.webContents.sendInputEvent({type:'mouseMove',x:1,y:1});await pause(180);
        assert.equal(await run(`getComputedStyle(document.querySelector('.ai-user .ai-message-actions')).opacity`),'0','Message actions stay hidden at rest');
        const messageBounds=await run(`(()=>{const e=document.querySelector('.ai-user'),c=e.querySelector('.ai-message-content');return [e.offsetHeight,e.offsetWidth,c.offsetWidth];})()`);
        const hover=await run(`(()=>{const r=document.querySelector('.ai-user').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()`);
        win.focus();win.webContents.focus();if(!win.webContents.debugger.isAttached())win.webContents.debugger.attach('1.3');// Hover styles apply asynchronously; a loaded release Mac can take longer than one frame.
        for(let n=0;n<20;n++){await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseMoved',...hover});await pause(100);if(await run(`getComputedStyle(document.querySelector('.ai-user .ai-message-actions')).opacity==='1'`))break;}
        assert.equal(await run(`getComputedStyle(document.querySelector('.ai-user .ai-message-actions')).opacity`),'1','User message reveals Edit on hover: '+JSON.stringify(await run(`(()=>{const p=${JSON.stringify(hover)};return {hit:document.elementFromPoint(p.x,p.y)?.outerHTML,hover:[...document.querySelectorAll(':hover')].map(e=>e.className)};})()`)));
        assert.deepEqual(await run(`(()=>{const e=document.querySelector('.ai-user'),c=e.querySelector('.ai-message-content');return [e.offsetHeight,e.offsetWidth,c.offsetWidth];})()`),messageBounds,'Overlay never shrinks or shifts message text');
        assert(await run(`(()=>{const e=document.querySelector('.ai-user [aria-label="Edit"]'),r=e.getBoundingClientRect(),i=e.querySelector('svg').getBoundingClientRect();return r.height===26&&r.width===26&&i.width===14&&!e.querySelector('span')&&getComputedStyle(e).backgroundColor!=='rgba(0, 0, 0, 0)'&&r.left>=0&&r.right<=innerWidth;})()`),'Message action reuses compact controls and stays in bounds');
        await capture('message-hover');
        const clickAction=async label=>{const point=await run(`(()=>{const r=document.querySelector('[aria-label="'+${JSON.stringify(label)}+'"]' ).getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()`);win.webContents.sendInputEvent({type:'mouseMove',...point});win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});await pause(100);};
        await clickAction('Edit');
        assert.equal(await run(`document.querySelector('[aria-label="Task for AI"]').value`),'My new reply\n\nEarlier user message');
        win.webContents.sendInputEvent({type:'mouseMove',x:1,y:1});
        win.focus();win.webContents.focus();await pause(30);
        await run(`document.querySelector('[aria-label="Reply to"]').focus()`);await pause(180);
        assert.equal(await run(`getComputedStyle(document.querySelector('[aria-label="Reply to"]').parentElement).opacity`),'1','Keyboard focus reveals Reply to');
        assert(await run(`(()=>{const u=document.querySelector('.ai-user'),a=document.querySelector('[aria-label="Edit"]'),b=document.querySelector('[aria-label="Reply to"]'),m=b.closest('.ai-message');return Math.abs(u.getBoundingClientRect().right-a.getBoundingClientRect().right-12)<=2&&Math.abs(b.getBoundingClientRect().left-m.getBoundingClientRect().left-12)<=2;})()`),'User and assistant actions align with opposite text edges');
        assert(await run(`(()=>{const b=document.querySelector('[aria-label="Reply to"]'),m=b.closest('.ai-message'),r=b.getBoundingClientRect(),q=m.getBoundingClientRect();return r.top>=q.bottom+3&&getComputedStyle(m).marginBottom==='38px';})()`),'Action sits below its message with stable space before the next message');
        await capture('message-focus');
        if(!win.webContents.debugger.isAttached())win.webContents.debugger.attach('1.3');
        for(const type of ['keyDown','char','keyUp'])await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,...(type==='char'?{text:'\r'}:{})});await pause(100);
        assert.equal(await run(`document.querySelector('[aria-label="Task for AI"]').value`),'> Earlier AI reply\n> Second line\n\nMy new reply\n\nEarlier user message','Reply to quotes the response and preserves the existing draft');
        assert(await run(`document.activeElement===document.querySelector('[aria-label="Task for AI"]')`),'Message actions focus the composer');
        assert.equal(await run('window.sent.length'),0,'Reusing a message never sends it automatically');
        await run(`document.querySelector('.ai-send-button').click()`);await pause(100);
        assert.equal(await run('window.sent[0]'),'> Earlier AI reply\n> Second line\n\nMy new reply\n\nEarlier user message','Explicit Send includes the quoted context with the new reply');
        await run(`window.emit({type:'done',text:''});window.sent=[]`);await pause(80);
        await run(`(()=>{const e=document.querySelector('[aria-label="Task for AI"]');const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;setter.call(e,'');e.dispatchEvent(new Event('input',{bubbles:true}));})()`);await pause(80);
        if(process.env.KUDIUM_MESSAGE_ACTIONS_ONLY==='1'){win.destroy();continue;}
        await capture('idle');
        const idleHeight = await run(`document.querySelector('.ai-composer').getBoundingClientRect().height`);
        await run('document.activeElement?.blur()');win.webContents.sendInputEvent({type:'mouseMove',x:1,y:1});await pause(400);await run(`window.setWorkingTabs([{id:'working-one',name:'A long working page title',active:true,agentName:'External AI',agentIds:['external-one']}])`);await pause(80);
        assert(await run(`(()=>{const b=document.querySelector('.ai-working-tabs-banner'),f=document.querySelector('.ai-composer'),r=b.getBoundingClientRect(),c=f.getBoundingClientRect();return b.parentElement===f&&r.height===28&&Math.abs((r.left+r.right-c.left-c.right)/2)<2&&Math.abs((r.top+r.bottom)/2-c.top+8)<2&&r.left>=0&&r.right<=innerWidth&&getComputedStyle(b.querySelector('.ai-working-tabs-label')).display!=='none'&&getComputedStyle(b,'::before').animationName==='ai-activity-border'&&document.elementFromPoint((r.left+r.right)/2,r.top+3)?.closest('.ai-working-tabs-banner')===b;})()`),'Aurora pill overlaps the composer top edge, is centered, visible and clickable');
        assert.equal(await run(`document.querySelector('.ai-composer').getBoundingClientRect().height`),idleHeight,'Activity does not add an empty composer row');
        assert(await run(modelAligned),'Model remains beside Send with activity visible');
        await capture('working-tabs');
        await run(`document.querySelector('.ai-working-tabs-banner').focus();document.querySelector('.ai-working-tabs-banner').click()`);await pause(100);
        assert(await run(`!!document.querySelector('.ai-working-tab-row')`),'Overlapping activity pill opens the shared working-pages list');
        await run(`document.querySelector('.ai-working-tabs-log').click()`);await pause(100);
        assert(await run(`!!document.querySelector('#ai-chat-activity-log:not([hidden])')&&!document.querySelector('.ai-working-tabs-popover[data-state="open"]')`),'View Activity log closes the popup and opens the existing log');
        await clickAction('Debug capture');
        assert(await run(`document.querySelector('[aria-label="Debug capture"]').getAttribute('aria-pressed')==='true'`),'Native click enables explicit debug capture');
        await run(`window.logUpdate({id:1,time:Date.now(),source:'external',agent:'Fixture',tool:'evaluate',kind:'tool',status:'completed',summary:'evaluate',debug:{arguments:'{"n":41}',script:'return args.n + 0 /* redacted */'}})`);await pause(80);
        await run(`document.querySelector('.ai-activity-log-entry > summary').click();document.querySelector('.ai-activity-log-technical > summary').click();document.querySelector('.ai-activity-log-technical details > summary').click()`);await pause(80);
        assert(await run(`(()=>{const p=document.querySelector('.ai-activity-log-technical details pre'),r=p.getBoundingClientRect(),b=document.querySelector('[aria-label="Debug capture"]').getBoundingClientRect();return p.textContent.includes('41')&&r.left>=0&&r.right<=innerWidth&&b.right<=innerWidth;})()`),'Redacted expandable inputs and debug control fit the production layout');await capture('activity-debug');
        await clickAction('Debug capture');
        assert(await run(`!document.querySelector('.ai-activity-log-technical details')`),'Disabling removes captured inputs from retained rows');

        await run(`document.querySelector('[aria-label="Activity log"]').click()`);await pause(80);
        await run(`window.setWorkingTabs([])`);await pause(100);
        const modelName = await run(`document.querySelector('.ai-model-picker .group-picker-label').textContent`);
        await run(`document.querySelector('.ai-model-picker .group-picker-label').textContent='provider/a-very-long-model-name-with-a-large-context-window:latest'`);
        assert(await run(modelAligned),'Long model names truncate while retaining Send alignment');
        await capture('long-model');
        await run(`document.querySelector('.ai-model-picker .group-picker-label').textContent=${JSON.stringify(modelName)}`);
        await run(`document.querySelector('[aria-label="AI model"]').click()`);await pause(100);
        assert(await run(`document.querySelector('[aria-label="Rich responses"]').getAttribute('aria-checked')==='true'`));
        await run(`document.querySelector('[aria-label="Rich responses"]').click()`);await pause(100);
        assert(await run(`document.querySelector('[aria-label="Rich responses"]').getAttribute('aria-checked')==='false'`));
        assert(await run(`!document.body.innerText.includes('Manage context')`),'One context control, no duplicate toggle');
        const windowSelector = await run(`(()=>{const label=[...document.querySelectorAll('label')].find(e=>e.textContent==='Context window');return '#'+CSS.escape(label.htmlFor);})()`);
        assert.equal(await run(`document.querySelector(${JSON.stringify(windowSelector)}).value`),'0');
        assert.equal(await run(`document.querySelector(${JSON.stringify(windowSelector)}).options[0].textContent`),'Auto');
        await run(`(()=>{const e=document.querySelector(${JSON.stringify(windowSelector)});e.value='16384';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(80);
        assert.equal(await run('window.configuration.contextWindow'),16384);
        assert(await run(`(()=>{const r=document.querySelector(${JSON.stringify(windowSelector)}).getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;})()`),'Context selector fits');
        const policySelector = await run(`(()=>{const label=[...document.querySelectorAll('label')].find(e=>e.textContent==='Group context');return '#'+CSS.escape(label.htmlFor);})()`);
        assert.equal(await run(`document.querySelector(${JSON.stringify(policySelector)}).value`),'always-allow');
        await run(`(()=>{const e=document.querySelector(${JSON.stringify(policySelector)});e.value='always-allow';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(100);
        assert.equal(await run('window.configuration.groupContextPolicy'),'always-allow');
        assert(await run(`(()=>{const e=document.querySelector(${JSON.stringify(policySelector)}),r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;})()`),'Group policy fits narrow model picker');
        await run(`document.querySelector(${JSON.stringify(policySelector)}).focus()`);await pause(40);
        await capture('settings');
        assert.equal(await run(`document.querySelector('[aria-label="AI provider"]').value`),'http://localhost:11434/v1');
        await run(`(()=>{const p=document.querySelector('[aria-label="AI provider"]');p.value='https://api.openai.com/v1';p.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(120);
        assert.equal(await run('window.configuration.endpoint'),'https://api.openai.com/v1');
        assert.equal(await run('window.configuration.model'),'gpt-fixture','Provider restores its saved model');
        assert(await run(`!document.querySelector('.ai-model-popover .group-picker-results')&&!document.querySelector('[aria-label="Search ai model"]')`),'Large model catalogs do not mount in the main settings popup');
        assert(await run(`(()=>{const r=document.querySelector('[aria-label="AI provider"]').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;})()`),'Shared provider selector fits narrow layouts');
        await capture('provider');
        assert(await run(`(()=>{const p=document.querySelector('[aria-label="AI provider"]').getBoundingClientRect(),m=document.querySelector('[aria-label="Choose AI model"]').getBoundingClientRect(),rows=[...document.querySelectorAll('.ai-model-provider-controls .ai-model-setting-row')],first=rows[0].firstElementChild.getBoundingClientRect(),second=rows[1].firstElementChild.getBoundingClientRect(),settings=document.querySelector('.ai-model-settings .ai-model-setting-row label').getBoundingClientRect();return Math.abs(p.left-m.left)<1&&Math.abs(p.right-m.right)<1&&p.height===m.height&&Math.abs(first.left-second.left)<1&&Math.abs(first.left-settings.left)<1;})()`),'Provider, Model and settings labels share aligned edges and equal control dimensions');
        await run(`document.querySelector('[aria-label="Choose AI model"]').click()`);await pause(100);
        assert(await run(`document.querySelector('.ai-model-list-popover .group-picker-results').textContent.includes('gpt-other')&&!document.querySelector('.ai-model-list-popover .group-picker-results').textContent.includes('qwen35')`),'Nested model list refreshes for the selected provider');
        assert(await run(`document.querySelectorAll('.ai-model-list-popover [role="option"]').length<=100`),'Large catalogs use the existing bounded model list');
        await run(`(()=>{const e=document.querySelector('[aria-label="Search choose ai model"]');const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(e,'catalog-model-1199');e.dispatchEvent(new Event('input',{bubbles:true}));})()`);await pause(80);
        assert(await run(`document.querySelector('.ai-model-list-popover [role="option"]').textContent.includes('catalog-model-1199')`),'Search reaches models beyond the initial render cap');
        await capture('model-list');
        await run(`document.querySelector('.ai-model-list-popover [role="option"]').click()`);await pause(100);
        assert.equal(await run('window.configuration.model'),'catalog-model-1199');
        assert(await run(`!!document.querySelector('[aria-label="AI provider"]')`),'Choosing a model retains the compact settings popup');
        await run(`(()=>{const p=document.querySelector('[aria-label="AI provider"]');p.value='http://localhost:11434/v1';p.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(120);
        assert.equal(await run('window.configuration.model'),'qwen35-fast:latest','Switching back restores the local model');
        await run(`(()=>{const e=document.querySelector('[aria-label="AI engine"]');e.value='opencode';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(180);
        assert.equal(await run('window.configuration.engine'),'opencode');
        assert.equal(await run('window.configuration.openCodeModel'),'fixture/model-one');
        await run(`(()=>{const e=document.querySelector('[aria-label="AI provider"]');e.value='second';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(120);
        assert.equal(await run('window.configuration.openCodeModel'),'second/model-three');await capture('opencode');
        await run(`document.querySelector('[aria-label="AI model"]').click()`);await pause(80);
        assert(await run(`!document.querySelector('.ai-composer .ai-engine-project')`),'Project details occupy no composer row or badge');
        await run(`document.querySelector('[aria-label="AI scope"]').click()`);await pause(80);
        const typePrompt = async text => {
          await run(`(()=>{const input=document.querySelector('.ai-composer textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,${JSON.stringify(text)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
          await pause(100);
        };
        await typePrompt('Summarize my tabs');
        assert(await run(`!!document.querySelector('.ai-engine-project [aria-label="Link project folder"]')&&!document.querySelector('.ai-send-button').disabled`),'OpenCode accepts a prompt without a linked folder');
        await typePrompt('');
        await run(`document.querySelector('.ai-engine-project button').click()`);await pause(120);
        assert.equal(await run('window.linkCalls'),1);assert(await run(`document.querySelector('.ai-engine-project').textContent.includes('Atlas Studio')`),'Linked folder appears only in scope dropdown');await capture('project-linked');
        await run(`document.querySelector('[aria-label="AI scope"]').click()`);await pause(80);
        // Radix retains closing content through its exit animation. Bound the wait
        // to its actual removal rather than asserting during that animation.
        for(let attempt=0;attempt<40&&await run(`!!document.querySelector('.ai-engine-project')`);attempt++)await pause(25);
        await capture('project-compact');
        assert(await run(`!document.querySelector('.ai-engine-project')&&!!document.querySelector('.ai-project-breadcrumb')`),'Closed scope keeps only the small breadcrumb: '+JSON.stringify(await run(`({scope:document.querySelector('[aria-label="AI scope"]')?.outerHTML,project:document.querySelector('.ai-engine-project')?.outerHTML,breadcrumb:document.querySelector('.ai-project-breadcrumb')?.outerHTML})`)));
        await run(`document.querySelector('[aria-label="AI model"]').click()`);await pause(80);
        await run(`(()=>{const e=document.querySelector('[aria-label="AI engine"]');e.value='t3';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(120);
        assert.equal(await run('window.configuration.t3Model'),'codex/model-one');
        await run(`(()=>{const e=document.querySelector('[aria-label="AI provider"]');e.value='claudeAgent';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(120);assert.equal(await run('window.configuration.t3Model'),'claudeAgent/model-two');await capture('t3');
        await run(`document.querySelector('[aria-label="AI model"]').click()`);await pause(80);
        await run(`document.querySelector('[aria-label="AI scope"]').click()`);await pause(80);assert(await run(`document.querySelector('.ai-engine-project').textContent.includes('Atlas Studio')`),'T3 reuses linked project');
        await run(`window.setProject({name:'Atlas Studio',path:'/atlas',available:false})`);await pause(80);assert(await run(`document.querySelector('.ai-engine-project').textContent.includes('Folder unavailable')`));await capture('project-unavailable');
        await run(`document.querySelector('.ai-engine-project button').click()`);await pause(80);
        await run(`[...document.querySelectorAll('[role="option"]')].find(e=>e.textContent.trim()==='All groups').click()`);await pause(80);
        await run(`window.setProject(null)`);await pause(80);
        const linkPoint=await run(`(()=>{const r=document.querySelector('.ai-project-breadcrumb button').getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()`);
        win.focus();win.webContents.sendInputEvent({type:'mouseMove',...linkPoint});win.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...linkPoint});win.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...linkPoint});await pause(80);assert.equal(await run('window.workspaceOpens'),1);
        await run(`document.querySelector('[aria-label="AI scope"]').click()`);await pause(100);await capture('project-choose-group');
        await run(`[...document.querySelectorAll('[role="option"]')].find(e=>e.textContent.includes('Atlas Studio')).click()`);await pause(160);
        assert.equal(await run('window.linkCalls'),2,'Choosing a workspace never forces a folder picker');
        await run(`document.querySelector('[aria-label="AI scope"]').click()`);await pause(100);
        await run(`document.querySelector('.ai-engine-project button').click()`);await pause(100);
        assert.equal(await run('window.linkCalls'),3,'Explicit linking still opens the folder picker');
        await run(`document.querySelector('[aria-label="AI scope"]').click()`);await pause(120);
        assert(await run(`!document.querySelector('.ai-composer .ai-engine-project')`));await capture('project-clear-composer');
        await run(`document.querySelector('[aria-label="AI model"]').click()`);await pause(80);

        await run(`(()=>{const e=document.querySelector('[aria-label="AI engine"]');e.value='direct';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(120);
        assert.equal(await run('window.configuration.model'),'qwen35-fast:latest','Engine switching preserves the direct provider model');
        assert(await run(`document.querySelector('.ai-project-breadcrumb').textContent.includes('Atlas Studio')`),'Direct API retains the linked folder after switching engines');

        await run(`document.querySelector('[aria-label="AI model"]').click()`);await pause(250);
        const options=['Type the email associated with the account','Enter any known username variations',"Select Send link if it appeared",'Switch to the main Email field to test again','Skip'];
        await run(`window.emit({type:'message',text:'Where did the page take you?',feedbackId:'question-1',suggestions:${JSON.stringify(options)}});window.emit({type:'feedback',text:'',feedbackId:'question-1'})`);await pause(120);
        assert(await run(`document.querySelectorAll('.ai-reply-choices button').length===5`));
        assert(await run(`document.querySelector('.ai-project-breadcrumb').textContent.includes('Atlas Studio')`),'Project breadcrumb remains visible while replying to a question');
        await run(`document.querySelector('.ai-project-breadcrumb button').click()`);await pause(100);
        assert.equal(await run('window.folderOpens'),1,'Question reply opens the linked project in Finder');
        assert(!await run("!!document.querySelector('.ai-engine-project')"));
        for(let attempt=0;attempt<40&&await run(`!!document.querySelector('.ai-engine-project')`);attempt++)await pause(25);
        assert(await run(`!document.querySelector('.ai-feedback-attention')`),'Repeated alert removed');
        assert(await run(`!document.querySelector('[aria-label="AI model"]')`),'Inactive controls hidden while replying');
        assert(await run(`document.querySelectorAll('.ai-message .ai-reply-choices').length===0`),'Choices have one home');
        assert(await run(`(()=>{const c=document.querySelector('.ai-composer'),r=c.getBoundingClientRect();return r.height<310&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth})()`),'Compact composer fits');
        await capture('reply');
        if(!win.webContents.debugger.isAttached())win.webContents.debugger.attach('1.3');
        win.focus();win.webContents.focus();await pause(30);
        await run(`document.querySelector('.ai-reply-choices button').focus()`);
        for(const type of ['keyDown','char','keyUp'])await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,...(type==='char'?{text:'\r'}:{})});
        await pause(80);
        assert(await run(`document.querySelector('textarea').value===${JSON.stringify(options[0])}`));
        assert(await run(`window.replies.length===0&&window.sent.length===0`),'Selection never sends');
        await run(`document.querySelectorAll('.ai-reply-choices button')[1].click()`);await pause(60);
        assert(await run(`document.querySelector('textarea').value===${JSON.stringify(options[1])}`),'Changing a selection replaces the prior choice');
        await capture('selected');
        await run(`document.querySelector('[aria-label="Send reply"]').click()`);await pause(60);
        assert.deepEqual(await run('window.replies'),[{id:'question-1',answer:options[1]}]);
        assert(await run(`document.querySelector('textarea').value===''`),'Sent reply cleared');
        assert(await run(`!!document.querySelector('[aria-label="AI model"]')`),'Normal controls restored');
        win.destroy();
      }
    console.log(process.argv.includes('--engine-send-only')?'PASS T3 and OpenCode Send, optional service failure, automatic All groups routing and draft recovery in four layouts':process.argv.includes('--reactions-only')?'PASS 4 reaction layouts: immediate feedback, explicit pending decisions, saved/cleared choice, pending/error/retry, hover/focus, stable text width and both themes':process.env.KUDIUM_MODEL_SHORTCUT_ONLY==='1'?'PASS 4 model preferences shortcuts: visible compact control, bounded layout, focus, existing preferences route, popup dismissal and no send':process.env.KUDIUM_MESSAGE_ACTIONS_ONLY==='1'?'PASS 4 native message action layouts: text alignment, stable footer spacing, icon controls, hover, focus, draft reuse and explicit Send':'PASS 4 native composer layouts: engine/provider/model switching, bounded dropdowns, aligned controls, aurora activity, compact replies and keyboard selection');
    app.quit();
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
