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
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import '${project}/node_modules/@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';import {AISidebar} from '${project}/src/components/UI/AISidebar';
let configuration={endpoint:'http://localhost:11434/v1',model:'qwen35-fast:latest',hasKey:false,richResponses:true};window.sent=[];window.replies=[];
window.electron={ipcRenderer:{on:()=>()=>{},sendMessage:()=>{}},ai:{
 settings:async patch=>{configuration={...configuration,...patch};window.configuration=configuration;return configuration;},onSettings:()=>()=>{},models:async()=>['qwen35-fast:latest'],
 permissions:async()=>({effectiveMode:'standard',mode:'standard'}),onPermissions:()=>()=>{},
 taskStatus:async()=>({busy:false,resumable:false}),mcpStatus:async()=>({running:false}),onMCP:()=>()=>{},
 onEvent:f=>{window.emit=f;return()=>{};},groups:async()=>({groups:[],groupId:null}),onScope:()=>()=>{},
 queue:async()=>({messages:[],paused:false}),onQueue:()=>()=>{},run:async prompt=>{window.sent.push(prompt);return true;},
 feedback:async(id,answer)=>{window.replies.push({id,answer});window.emit({type:'feedback',text:''});},
 stop:async()=>{},savedAttachments:async()=>[],skills:async()=>[]}} as any;
createRoot(document.getElementById('root')).render(<Theme appearance={new URLSearchParams(location.search).get('theme') as any}><AISidebar/></Theme>);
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
      for (const width of [368, 640]) {
        const win = new BrowserWindow({
          width,
          height: 740,
          useContentSize: true,
          show: true,
          webPreferences: { contextIsolation: false },
        });
        win.webContents.on('console-message',(_e,...args)=>console.log('Renderer:',...args));
        const run = (code) => win.webContents.executeJavaScript(code);
        await win.loadFile(path.join(root, 'index.html'), { query: { theme } });
        await new Promise((r) => setTimeout(r, 300));
        await run(`document.querySelector('.ai-sidebar').style.width='100%'`);
        const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
        const evidence=process.env.KUDIUM_REPLY_LAYOUT_EVIDENCE;
        const capture=async name=>{if(evidence){fs.mkdirSync(evidence,{recursive:true});fs.writeFileSync(path.join(evidence,`${width}-${theme}-${name}.png`),(await win.webContents.capturePage()).toPNG());}};
        if(!await run(`!!document.querySelector('[aria-label="AI model"]')`)) console.log(await run('document.body.innerText'));
        assert(await run(`!!document.querySelector('[aria-label="AI model"]')`),'Model picker missing');
        assert(await run(`!!document.querySelector('.ai-composer-controls [aria-label="AI permissions"]')`),'Permissions have their own footer control');
        assert(await run(`(()=>{const p=document.querySelector('[aria-label="AI permissions"]'),g=document.querySelector('[aria-label="AI scope"]'),m=document.querySelector('[aria-label="AI model"]');const bounds=[p,g,m].map(e=>e.getBoundingClientRect());return Math.max(...bounds.map(r=>r.top))-Math.min(...bounds.map(r=>r.top))<2&&bounds.every(r=>r.left>=0&&r.right<=innerWidth);})()`),'Permission, group and model controls fit the same footer row');
        await run(`document.querySelector('[aria-label="AI permissions"]').click()`);await pause(80);
        assert(await run(`!![...document.querySelectorAll('[role="option"]')].find(e=>e.textContent.includes('Full access'))`),'Permission choices open directly');
        assert(await run(`!document.querySelector('.group-picker-search input')`),'No group picker opened with permissions');
        await run(`document.querySelector('[aria-label="AI permissions"]').click()`);await pause(80);
        const modelAligned = `(()=>{const m=document.querySelector('[aria-label="AI model"]'),r=m.getBoundingClientRect(),c=m.querySelector('svg:last-child').getBoundingClientRect(),s=document.querySelector('.ai-send-button').getBoundingClientRect();return r.right-c.right<=8&&s.left-r.right<=8&&s.left>=r.right;})()`;
        assert(await run(modelAligned),'Model chevron fits its control and sits beside Send');
        await capture('idle');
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
        assert.equal(await run(`document.querySelector(${JSON.stringify(policySelector)}).value`),'ask-per-session');
        await run(`(()=>{const e=document.querySelector(${JSON.stringify(policySelector)});e.value='always-allow';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(100);
        assert.equal(await run('window.configuration.groupContextPolicy'),'always-allow');
        assert(await run(`(()=>{const e=document.querySelector(${JSON.stringify(policySelector)}),r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;})()`),'Group policy fits narrow model picker');
        await run(`document.querySelector(${JSON.stringify(policySelector)}).focus()`);await pause(40);
        await capture('settings');
        await run(`document.querySelector('[aria-label="AI model"]').click()`);await pause(100);
        const options=['Type the email associated with the account','Enter any known username variations',"Select Send link if it appeared",'Switch to the main Email field to test again','Skip'];
        await run(`window.emit({type:'message',text:'Where did the page take you?',feedbackId:'question-1',suggestions:${JSON.stringify(options)}});window.emit({type:'feedback',text:'',feedbackId:'question-1'})`);await pause(120);
        assert(await run(`document.querySelectorAll('.ai-reply-choices button').length===5`));
        assert(await run(`!document.querySelector('.ai-feedback-attention')`),'Repeated alert removed');
        assert(await run(`!document.querySelector('[aria-label="AI model"]')`),'Inactive controls hidden while replying');
        assert(await run(`document.querySelectorAll('.ai-message .ai-reply-choices').length===0`),'Choices have one home');
        assert(await run(`(()=>{const c=document.querySelector('.ai-composer'),r=c.getBoundingClientRect();return r.height<310&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth})()`),'Compact composer fits');
        await capture('reply');
        win.webContents.debugger.attach('1.3');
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
    console.log('PASS 4 native composer states: default-on opt-out, compact required replies, keyboard selection, replacement without duplicates, explicit Send and restored controls');
    app.quit();
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
