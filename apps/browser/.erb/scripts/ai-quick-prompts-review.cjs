const { app, BrowserWindow } = require('electron');
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  assert = require('assert');
const project = path.resolve(__dirname, '../..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-ai-quick-prompts-'));
app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
fs.writeFileSync(
  path.join(root, 'entry.tsx'),
  `
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import '@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';import {AISidebar} from '${project}/src/components/UI/AISidebar';
let queueListener=()=>{};let pending={messages:[],paused:false};window.sent=[];
const tab={id:'tab',slug:'ten-thousand-worlds',name:'Ten Thousand Worlds',url:'https://example.org/episode-338/'};
window.electron={siteDeveloper:{browseHookHints:async()=>new Promise((resolve,reject)=>{window.rejectBrowse=()=>reject(Error('Unavailable'));window.finishBrowse=()=>resolve([])}),pageHookHints:async()=>{if(window.fail)throw Error('Unavailable');if(!window.ready)return new Promise(resolve=>{window.complete=()=>{window.ready=true;resolve([{id:'focus',name:'Donghua Focus'}])}});return [{id:'focus',name:'Donghua Focus'}]},onPagesChanged:fn=>{window.refresh=fn;return ()=>{}}},ai:{attachContext:async ref=>ref.kind==='hook'?{...ref,groupId:'g',name:'Donghua Focus',hook:{tabId:'tab',groupId:'g',origin:'https://example.org',hookId:'focus'}}:{kind:'tab',id:'tab',groupId:'g',name:tab.name},settings:async()=>({endpoint:'https://api.openai.com/v1',model:'gpt-4.1',hasKey:true}),taskStatus:async()=>({busy:false,resumable:false}),mcpStatus:async()=>({running:true}),onMCP:()=>()=>{},onSettings:()=>()=>{},onEvent:fn=>{window.emit=fn;return ()=>{}},groups:async()=>({groups:[{id:'g',name:'Shows',slug:'shows',tabs:[tab,{...tab,id:'other',name:'Watch list',url:'https://stream.example.org/list/'}]},...['Browser','Services','Delivery','Personal'].map((name,i)=>({name,id:name,slug:name.toLowerCase(),tabs:[{...tab,id:name,name:name+' home'}]}))],groupId:null}),queue:async(r)=>{if(r?.action==='remove')pending={...pending,messages:pending.messages.filter(m=>m.id!==r.id)};return pending;},onQueue:f=>{queueListener=f;return()=>{};},run:async prompt=>{window.sent.push(prompt);pending={...pending,messages:[...pending.messages,{id:'second',prompt}]};queueListener(pending);return false;},stop:async()=>{},savedAttachments:async()=>[],skills:async()=>[]}} as any;
createRoot(document.getElementById('root')).render(<Theme appearance={new URLSearchParams(location.search).get('theme') as any}><AISidebar focusedTabId="tab" focusedTabURL={tab.url}/></Theme>);
`,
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
              'export const AppManager={getAll:()=>[{id:"tab",name:"Shows",url:"https://example.org/episode-338/"}]};export const ScreenManager={getLastAppId:()=>undefined};',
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
      },
    );
  },
};
app.whenReady().then(async () => {
  try {
    setTimeout(() => app.exit(2), 46000).unref();
    await require(project + '/node_modules/esbuild').build({
      entryPoints: [path.join(root, 'entry.tsx')],
      bundle: true,
      platform: 'browser',
      jsx: 'automatic',
      nodePaths: [project + '/node_modules'],
      outfile: path.join(root, 'preview.js'),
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
      '<html><head><link rel="stylesheet" href="preview.css"></head><body><div id="root"></div><script src="preview.js"></script></body></html>',
    );
    for (const theme of ['light', 'dark'])
      for (const width of [320, 560]) {
        const win = new BrowserWindow({
          width,
          height: 740,
          useContentSize: true,
          show: true,
          webPreferences: { contextIsolation: false },
        });
        const run = (code) => win.webContents.executeJavaScript(code);
        win.webContents.on('console-message', (e) => {
          if (e.level === 'error') console.log(e.message);
        });
        await win.loadFile(path.join(root, 'index.html'), { query: { theme } });
        win.webContents.debugger.attach();
        await win.webContents.debugger.sendCommand(
          'Emulation.setFocusEmulationEnabled',
          { enabled: true },
        );
        await new Promise((r) => setTimeout(r, 300));
        await run(`document.querySelector('.ai-sidebar').style.width='100%'`);
        const pause = () => new Promise((r) => setTimeout(r, 160));
        const capture = async (suffix) =>
          fs.writeFileSync(
            path.join(root, theme + width + suffix + '.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
        await pause();
        console.log(
          root,
          await run(
            "document.querySelector('.ai-quick-scroll')?.innerText||document.body.innerText.slice(-300)",
          ),
        );
        await capture('loading');
        assert(
          await run(
            "!!window.complete&&!document.querySelector('.ai-quick-scroll').textContent.includes('Edit hook')",
          ),
        );
        await run('window.complete()');
        await pause();
        await capture('');
        assert(
          await run(
            "document.querySelector('.ai-quick-scroll')?.textContent.includes('Manage Donghua Focus')",
          ),
        );
        const point = await run(
          "(()=>{const r=document.querySelector('.ai-quick-scroll button').getBoundingClientRect();return {x:Math.round(r.x+8),y:Math.round(r.y+8)}})()",
        );
        win.webContents.sendInputEvent({ type: 'mouseMove', ...point });
        await run(
          "document.querySelector('.ai-quick-scroll button:nth-child(2)').focus()",
        );
        await pause();
        await capture('focus');
        await run(
          "document.querySelector('.ai-quick-scroll button:focus').dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true}))",
        );
        await pause();
        await capture('end');
        assert(
          await run("document.activeElement.innerText==='Translate page'"),
        );
        await run('window.fail=true;window.refresh()');
        await pause();
        await run("document.querySelector('.ai-quick-scroll button').focus()");
        await pause();
        await capture('error');
        assert(
          await run(
            "!document.querySelector('.ai-quick-scroll').textContent.includes('Donghua')",
          ),
        );
        await run('window.fail=false;window.refresh()');
        await pause();
        await run(
          "document.querySelector('.ai-quick-scroll button:last-child').focus()",
        );
        await pause();
        const reply =
          'Done.\n```kudium-suggestions\n["Preview a compact playlist","Show the next episode"]\n```';
        await run(
          'window.emit(' +
            JSON.stringify({ type: 'message', text: reply }) +
            ')',
        );
        await pause();
        await capture('reply');
        assert(
          await run(
            "document.querySelector('.ai-quick-scroll').scrollLeft===0",
          ),
        );
        await run("document.querySelector('.ai-quick-scroll button').click()");
        await pause();
        await capture('draft');
        assert(
          await run(
            "document.querySelector('textarea').value==='Preview a compact playlist'&&!window.sent.length&&!document.querySelector('.ai-quick-prompts')",
          ),
        );
        await run(
          "(()=>{const el=document.querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'');el.dispatchEvent(new Event('input',{bubbles:true}))})()",
        );
        await pause();
        await run(
          "Array.from(document.querySelectorAll('.ai-quick-scroll button')).find(b=>b.textContent==='Edit hook').click()",
        );
        await pause();
        assert(
          await run(
            "document.querySelector('textarea').value.includes('preview')&&!window.sent.length",
          ),
        );
        assert(await run("!!document.querySelector('.ai-hook-attachment')"));
        await run(
          "document.querySelector('.ai-hook-attachment button').click()",
        );
        await pause();
        await run(
          `document.querySelector('[aria-label="Attach context"]').click()`,
        );
        await pause();
        const hookPoint = await run(
          "(()=>{const button=document.querySelector('.ai-context-hook');button.focus();const r=button.getBoundingClientRect();return {x:Math.round(r.x+12),y:Math.round(r.y+8)}})()",
        );
        win.webContents.sendInputEvent({ type: 'mouseMove', ...hookPoint });
        await pause();
        await capture('picker');
        const clickRow = (label) =>
          run(
            `Array.from(document.querySelectorAll('.ai-context-menu button')).find(el=>el.textContent.includes(${JSON.stringify(label)})).click()`,
          );
        await clickRow('Groups');
        await pause();
        await capture('groups');
        await clickRow('Tabs');
        await pause();
        await capture('tabs');
        await run(
          "(()=>{const el=document.querySelector('.ai-context-menu input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'unmatched');el.dispatchEvent(new Event('input',{bubbles:true}))})()",
        );
        await pause();
        await capture('empty');
        await run("document.querySelector('.ai-context-clear').click()");
        await clickRow('Hooks');
        await pause();
        await capture('pending');
        await run('window.rejectBrowse()');
        await pause();
        await capture('retry');
        await clickRow('Retry loading hooks');
        await run('window.finishBrowse()');
        await pause();
        assert(
          await run(
            "document.querySelector('.ai-context-menu').textContent.includes('No hooks on other tabs')",
          ),
        );
        await run("document.querySelector('.ai-context-hook').click()");
        await pause();
        await capture('reference');
        assert(
          await run(
            "document.querySelector('.ai-hook-name').textContent.includes('Donghua Focus')&&!document.querySelector('textarea').value.includes('Donghua Focus')&&document.querySelector('textarea').value.includes('preview')&&!window.sent.length",
          ),
        );
        await run(
          "document.querySelector('.ai-hook-attachment button').click()",
        );
        await pause();
        const input = async (text) =>
          run(
            `(()=>{const el=document.querySelector('textarea');el.focus();Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,${JSON.stringify(text)});el.setSelectionRange(el.value.length,el.value.length);el.dispatchEvent(new Event('input',{bubbles:true}))})()`,
          );
        await input('Edit /shows/ten-thousand-worlds/donghua');
        await pause();
        await capture('slash');
        assert(
          await run(
            "document.querySelector('#ai-skill-commands').textContent.includes('Donghua Focus')",
          ),
        );
        await run(
          "document.querySelector('textarea').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))",
        );
        await pause();
        await capture('attached');
        assert(
          await run(
            "document.querySelectorAll('.ai-hook-attachment').length===1&&document.querySelector('textarea').value==='Edit '&&!window.sent.length",
          ),
        );
        await run(
          "document.querySelector('.ai-hook-attachment button').click()",
        );
        await pause();
        await input('Edit @');
        await pause();
        const mentionPoint = await run(
          "(()=>{const options=document.querySelectorAll('#ai-mentions button');const r=Array.from(options).find(b=>b.textContent.includes('Donghua Focus')).getBoundingClientRect();return {x:Math.round(r.x+10),y:Math.round(r.y+8)}})()",
        );
        win.webContents.sendInputEvent({ type: 'mouseMove', ...mentionPoint });
        await pause();
        await capture('mentions');
        assert(
          await run(
            "document.querySelector('#ai-mentions').textContent.includes('Shows')&&document.querySelector('#ai-mentions').textContent.includes('Donghua Focus')",
          ),
        );
        await run(
          "document.querySelector('#ai-mentions .ai-hook-mention-icon').closest('button').click()",
        );
        await pause();
        assert(
          await run(
            "document.querySelector('.ai-hook-attachment')!==null&&document.querySelector('textarea').value==='Edit '",
          ),
        );
        await run(
          "document.querySelector('.ai-hook-attachment button').click()",
        );
        await pause();
        await input('Edit @shows/ten-thousand-worlds/donghua-focus');
        await pause();
        await capture('hookpath');
        assert(
          await run(
            "document.querySelectorAll('#ai-mentions button').length===1",
          ),
        );
        await run(
          "document.querySelector('textarea').dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',bubbles:true}))",
        );
        await pause();
        assert(
          await run(
            "document.querySelectorAll('.ai-hook-attachment').length===1&&document.querySelector('textarea').value==='Edit '&&!window.sent.length",
          ),
        );
        await input('Edit @focus');
        await pause();
        await run(
          "document.querySelector('textarea').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))",
        );
        await pause();
        assert(
          await run(
            "document.querySelectorAll('.ai-hook-attachment').length===1&&document.querySelector('textarea').value==='Edit '&&!window.sent.length",
          ),
        );
        win.destroy();
      }
    console.log(JSON.stringify({ checks: 4, screenshots: root }));
    app.exit(0);
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
