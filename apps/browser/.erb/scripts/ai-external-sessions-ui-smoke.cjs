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
let state={groups:[{id:'work',name:'Work',slug:'work'}],sessions:[{id:'one',name:'Codex',groupId:'work',working:true,stopped:false},{id:'two',name:'Claude Code with a long workspace name',groupId:'work',working:false,stopped:false}]};
window.calls=[];window.finishScope=()=>{state={...state,sessions:state.sessions.map(s=>s.id==='one'?{...s,groupId:null,working:false,pendingGroupId:undefined}:s)};window.emit(state);};
window.electron={ai:{externalSessions:async request=>{window.calls.push(request);if(request){state={...state,sessions:state.sessions.map(s=>s.id===request.id?{...s,pendingGroupId:request.groupId}:s)};}return state;},onExternalSessions:f=>{window.emit=f;return()=>{};}}} as any;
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
