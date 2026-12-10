// Production AI settings markup/styles with a disposable profile and local settings mock.
const { app, BrowserWindow } = require('electron');
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  assert = require('assert');
const project = path.resolve(__dirname, '../..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-group-context-ui-'));
app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
fs.writeFileSync(
  path.join(root, 'entry.tsx'),
  `
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import '${project}/node_modules/@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';
import {AISettingsPage} from '${project}/src/components/View/Settings/AISettingsPage';
let saved={endpoint:'https://api.openai.com/v1',model:'gpt-4.1',hasKey:false,remembered:false};
window.calls=[];window.fail=false;
window.electron={browser:{preferences:async()=>({showStats:true})},ai:{
 settings:async patch=>{if(patch){window.calls.push(patch);if(window.fail)throw Error('Could not save group context. Try again.');saved={...saved,...patch};}return saved;},onSettings:()=>()=>{},
 personalAgents:async()=>({agents:[]}),mcpStatus:async()=>({enabled:false,running:false}),onMCP:()=>()=>{},models:async()=>[]}} as any;
createRoot(document.getElementById('root')).render(<Theme appearance={new URLSearchParams(location.search).get('theme') as any}>
<div className="preferences-shell" style={{display:'block',height:'100vh',overflow:'auto'}}><main className="preferences-main" style={{padding:16}}><AISettingsPage/></main></div></Theme>);
`,
);
require('esbuild').buildSync({
  entryPoints: [path.join(root, 'entry.tsx')],
  bundle: true,
  platform: 'browser',
  jsx: 'automatic',
  nodePaths: [path.join(project, 'node_modules')],
  outfile: path.join(root, 'entry.js'),
});
fs.writeFileSync(
  path.join(root, 'index.html'),
  '<html><head><link rel="stylesheet" href="entry.css"></head><body><div id="root"></div><script src="entry.js"></script></body></html>',
);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
(async () => {
  await app.whenReady();
  for (const theme of ['light', 'dark'])
    for (const width of [900, 360]) {
      const win = new BrowserWindow({
        show: true,
        width,
        height: 800,
        useContentSize: true,
        webPreferences: { contextIsolation: false },
      });
      const run = (code) => win.webContents.executeJavaScript(code);
      await win.loadFile(path.join(root, 'index.html'), { query: { theme } });
      await pause(350);
      assert.equal(
        await run(
          'document.querySelector(".ai-group-context-control select").value',
        ),
        'ask-per-session',
      );
      assert.equal(
        await run(
          'document.querySelectorAll(".ai-group-context-control option").length',
        ),
        4,
      );
      win.focus();
      win.webContents.focus();
      win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' });
      win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
      await pause(40);
      await run(
        `document.querySelector('.ai-group-context-control').scrollIntoView({block:'center'});document.querySelector('.ai-group-context-control select').focus()`,
      );
      await pause(60);
      assert(
        await run(
          `(()=>{const row=document.querySelector('.ai-group-context-control'),e=row.querySelector('select'),r=e.getBoundingClientRect(),l=row.querySelector('label').getBoundingClientRect();return r.right<=innerWidth&&r.left>l.right&&Math.abs(r.top-(l.top+(l.height-r.height)/2))<2&&getComputedStyle(e).boxShadow!=='none';})()`,
        ),
        'Group context fits and has visible keyboard focus',
      );
      for (const policy of [
        'always-allow',
        'disallow',
        'ask-every-time',
        'ask-per-session',
      ]) {
        await run(
          `(()=>{const e=document.querySelector('.ai-group-context-control select');e.value=${JSON.stringify(policy)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`,
        );
        await pause(60);
        assert.equal(
          await run('window.calls.at(-1).groupContextPolicy'),
          policy,
        );
        assert.equal(
          await run(
            'document.querySelector(".ai-group-context-control select").value',
          ),
          policy,
        );
      }
      const evidence = process.env.KUDIUM_GROUP_CONTEXT_EVIDENCE;
      if (evidence) {
        fs.mkdirSync(evidence, { recursive: true });
        fs.writeFileSync(
          path.join(evidence, `${width}-${theme}-settings.png`),
          (await win.webContents.capturePage()).toPNG(),
        );
      }
      await run(
        `window.fail=true;const e=document.querySelector('.ai-group-context-control select');e.value='disallow';e.dispatchEvent(new Event('change',{bubbles:true}));`,
      );
      await pause(60);
      assert.equal(
        await run(
          'document.querySelector(".ai-group-context-control select").value',
        ),
        'ask-per-session',
      );
      assert(
        await run(
          `[...document.querySelectorAll('[role="alert"]')].some(e=>e.textContent.includes('Could not save group context'))`,
        ),
      );
      win.destroy();
      console.log(
        `PASS: Group context settings ${width}px ${theme}, defaults, four modes, focus, persistence and save failure.`,
      );
    }
  fs.rmSync(root, { recursive: true, force: true });
  app.exit(0);
})().catch((error) => {
  console.error(error);
  app.exit(1);
});
