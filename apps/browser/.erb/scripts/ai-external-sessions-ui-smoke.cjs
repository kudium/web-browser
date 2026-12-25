// Real Electron renderer, shared GroupPicker and production styles. Disposable data only.
const { app, BrowserWindow } = require('electron');
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  assert = require('assert');
const project = path.resolve(__dirname, '../..'),
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-external-sessions-ui-'));
app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
fs.writeFileSync(
  path.join(root, 'entry.tsx'),
  `
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import '${project}/node_modules/@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';
import {ExternalAISessions} from '${project}/src/components/View/Settings/ExternalAISessions';
let state={groups:[{id:'work',name:'Work',slug:'work'}],sessions:[{id:'one',name:'Codex',sessionFullAccess:true,accessMode:'full',groupId:'work',working:true,stopped:false},{id:'two',name:'Claude Code with a long workspace name',accessMode:'standard',accessLimit:'Client permission ceiling',groupId:'work',working:false,stopped:false}]};
window.addConnections=()=>{state={...state,sessions:Array.from({length:6},(_,i)=>({id:'muse000'+i+'-connection',clientId:'muse-client',name:'Muse',sessionFullAccess:i===1,accessMode:i===1?'full':'standard',groupId:'work',working:i===0,stopped:false,lastTool:'read_page',tabName:'Project dashboard with a long title',startedAt:Date.now()-60000,lastUsedAt:Date.now()}))};window.emit(state);};window.calls=[];window.finishScope=()=>{state={...state,sessions:state.sessions.map(s=>s.id==='one'?{...s,groupId:null,working:false,pendingGroupId:undefined}:s)};window.emit(state);};
window.electron={ai:{externalSessions:async request=>{window.calls.push(request);if(request?.action==='full-access')throw Error('Connection changed. Try again.');if(request){state={...state,sessions:request.action==='disconnect'?state.sessions.filter(s=>s.id!==request.id):state.sessions.map(s=>s.id===request.id?{...s,pendingGroupId:request.groupId}:s)};}return state;},onExternalSessions:f=>{window.emit=f;return()=>{};}}} as any;
createRoot(document.getElementById('root')).render(<Theme appearance={new URLSearchParams(location.search).get('theme') as any}><div className="preferences-shell" style={{display:'block',height:'100vh',overflow:'auto'}}><main className="preferences-main" style={{padding:16}}><div className="ai-preferences"><ExternalAISessions/></div></main></div></Theme>);
`,
);
const build = require('esbuild').build({
  entryPoints: [path.join(root, 'entry.tsx')],
  bundle: true,
  platform: 'browser',
  jsx: 'automatic',
  nodePaths: [path.join(project, 'node_modules')],
  outfile: path.join(root, 'entry.js'),
  plugins: [
    {
      name: 'fixture',
      setup(build) {
        build.onLoad({ filter: /\/AppManager\.ts$/ }, () => ({
          contents: 'export const AppManager={getAll:()=>[]};',
        }));
      },
    },
  ],
});
fs.writeFileSync(
  path.join(root, 'index.html'),
  '<html><head><link rel="stylesheet" href="entry.css"></head><body><div id="root"></div><script src="entry.js"></script></body></html>',
);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  await build;
  await app.whenReady();
  for (const theme of ['light', 'dark'])
    for (const width of [800, 360]) {
      const win = new BrowserWindow({
          show: true,
          width,
          height: 500,
          useContentSize: true,
          webPreferences: { contextIsolation: false },
        }),
        run = (code) => win.webContents.executeJavaScript(code);
      await win.loadFile(path.join(root, 'index.html'), { query: { theme } });
      await pause(220);
      assert(
        await run(
          `document.querySelectorAll('.ai-external-sessions .group-picker-trigger').length===2`,
        ),
      );
      assert(
        await run(
          `document.querySelector('.ai-external-sessions').scrollWidth<=document.querySelector('.ai-external-sessions').clientWidth`,
        ),
        'Session rows fit',
      );
      const evidence = process.env.KUDIUM_EXTERNAL_SESSIONS_EVIDENCE;
      const capture = async (state) => {
        if (evidence) {
          fs.mkdirSync(evidence, { recursive: true });
          fs.writeFileSync(
            path.join(evidence, width + '-' + theme + '-' + state + '.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
        }
      };
      assert.equal(await run(`document.querySelector('.ai-session-access').textContent`),'Remove Full access');
      await capture('ready');
      await run(
        `document.querySelector('[aria-label="Group for Codex (1)"]').click()`,
      );
      await pause(80);
      assert.equal(
        await run('window.calls.filter(Boolean).length'),
        0,
        'Opening the picker performs no request',
      );
      await run(
        `[...document.querySelectorAll('[role="option"]')].find(e=>e.textContent==='All groups').click()`,
      );
      await pause(80);
      assert(
        await run(
          `document.querySelector('[role="status"]').textContent.includes('Changing after')`,
        ),
      );
      assert(
        await run(
          `document.querySelector('[aria-label="Group for Claude Code with a long workspace name (2)"]').textContent.includes('Work')`,
        ),
        'Other session context is retained',
      );
      await capture('pending');
      await run('window.finishScope()');
      await pause(80);
      assert(
        await run(
          `document.querySelector('[aria-label="Group for Codex (1)"]').textContent.includes('All groups')&&!document.querySelector('[role="status"]')`,
        ),
      );
      await capture('changed');
      await run('window.addConnections()');
      await pause(80);
      assert(
        await run(
          `document.querySelectorAll('.ai-external-client-summary').length===1 && document.querySelector('.ai-external-client-summary').textContent.includes('6 connections') && !document.querySelector('.ai-external-connections')`,
        ),
        'Six connections show one collapsed AI',
      );
      assert(await run(`document.querySelector('.ai-external-client-summary').textContent.includes('1 with Full access')`));
      await capture('grouped');
      await run(
        `document.querySelector('.ai-external-client-summary').click()`,
      );
      await pause(80);
      assert(
        await run(
          `document.querySelectorAll('.ai-external-connections .ai-client-row').length===6`,
        ),
      );
      win.webContents.debugger.attach('1.3');
      await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
        type: 'mouseMoved', x: 2, y: 2,
      });
      await pause(300);
      const bounds = await run(
        `(()=>{const e=document.querySelector('.ai-client-identity > span');const r=e.getBoundingClientRect();return {x:r.x,width:r.width};})()`,
      );
      assert.equal(
        await run(
          `getComputedStyle(document.querySelector('.ai-client-revoke')).opacity`,
        ),
        '0',
        'Disconnect hidden at rest',
      );
      const target = await run(
        `(()=>{const r=document.querySelector('.ai-client-identity').getBoundingClientRect();return {x:r.x+8,y:r.y+8};})()`,
      );
      win.focus();
      win.webContents.focus();

      await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: target.x,
        y: target.y,
      });
      for (let attempt = 0; attempt < 30; attempt++) {
        await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: target.x,
          y: target.y,
        });
        if (
          await run(
            `Number(getComputedStyle(document.querySelector('.ai-client-revoke')).opacity) > 0.99`,
          )
        )
          break;
        await pause(50);
      }
      assert(
        await run(
          `Number(getComputedStyle(document.querySelector('.ai-client-revoke')).opacity) > 0.99`,
        ),
        'Hover shows shared action',
      );
      assert.deepEqual(
        await run(
          `(()=>{const r=document.querySelector('.ai-client-identity > span').getBoundingClientRect();return {x:r.x,width:r.width};})()`,
        ),
        bounds,
        'Hover keeps label width',
      );
      await capture('hover');
      await run(`document.querySelector('.ai-client-revoke').focus()`);
      assert(
        await run(
          `Number(getComputedStyle(document.querySelector('.ai-client-revoke')).opacity) > 0.99`,
        ),
        'Keyboard shows shared action',
      );
      await capture('focus');
      const position = await run(`(()=>{const r=document.querySelector('.ai-session-access').getBoundingClientRect();return {x:r.x+4,y:r.y+5}})()`);
      await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type:'mouseMoved', ...position });
      await pause(100);
      await capture('access-hover');
      await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', {type:'keyDown',key:'Tab',windowsVirtualKeyCode:9});
      await run(`document.querySelector('.ai-session-access').focus()`);
      await pause(100);
      await capture('access');
      await run(`document.querySelector('.ai-session-access').click()`);
      await pause(80);
      assert.deepEqual(await run('window.calls.at(-1)'), {action:'full-access',id:'muse0000-connection',enabled:true});
      assert(await run(`document.querySelector('[role="alert"]').textContent.includes('Connection changed')`));
      await capture('access-error');
      await run(`document.querySelector('.ai-client-revoke').click()`);
      await pause(80);
      assert(
        await run(
          `document.querySelectorAll('.ai-external-connections .ai-client-row').length===5`,
        ),
        'Disconnect removes only one connection',
      );
      win.destroy();
      console.log(
        'PASS external session context ' +
          width +
          'px ' +
          theme +
          ': shared picker, isolated selection, pending feedback and event update.',
      );
    }
  fs.rmSync(root, { recursive: true, force: true });
  app.exit(0);
})().catch((error) => {
  console.error(error);
  app.exit(1);
});
