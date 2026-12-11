// Real Electron renderer, shared GroupPicker and production styles. Disposable data only.
const { app, BrowserWindow } = require('electron');
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  assert = require('assert');
const project = path.resolve(__dirname, '../..'),
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-external-settings-ui-'));
app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
fs.writeFileSync(
  path.join(root, 'entry.tsx'),
  `
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import '${project}/node_modules/@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';
import {ExternalAISettings} from '${project}/src/components/View/Settings/ExternalAISettings';
const empty=new URLSearchParams(location.search).get('empty')==='true';
let state={groups:[{id:'work',name:'Work',slug:'work'}],sessions:empty?[]:[{id:'one',name:'Codex',groupId:'work',working:true,stopped:false},{id:'two',name:'Claude Code with a long workspace name',groupId:'work',working:false,stopped:false}]};
let status={enabled:!empty,running:!empty,port:43187,url:'http://127.0.0.1:43187/mcp',clients:empty?[]:[{id:'one',name:'Codex with a long project name that needs all available width',createdAt:1,ceiling:'standard'},{id:'two',name:'Claude Code',createdAt:2}]};
window.calls=[];window.finishScope=()=>{state={...state,sessions:state.sessions.map(s=>s.id==='one'?{...s,groupId:null,working:false,pendingGroupId:undefined}:s)};window.emit(state);};
window.electron={ai:{
 mcpStatus:async()=>status,onMCP:f=>{window.emitMCP=f;return()=>{}},mcpUpdate:async patch=>{status={...status,...patch,running:patch.enabled};return status},
 personalAgents:async()=>({agents:[{id:'hermes',state:'available',configPath:'/fixture/hermes'},{id:'openclaw',state:'configured',configPath:'/fixture/openclaw'}]}),
 mcpConnection:async()=>({mcpServers:{kudiumbrowser:{url:status.url,headers:{Authorization:'Bearer disposable-fixture-token'}}}}),mcpExportAudit:async()=>({exported:false}),
 mcpClientCeiling:async(id,ceiling)=>{status={...status,clients:status.clients.map(c=>c.id===id?{...c,ceiling}:c)};return status.clients},
 mcpRevokeClient:async id=>new Promise(resolve=>{window.finishRevoke=()=>{status={...status,clients:status.clients.filter(c=>c.id!==id)};resolve(status.clients)}}),
 externalSessions:async request=>{window.calls.push(request);if(request){state={...state,sessions:state.sessions.map(s=>s.id===request.id?{...s,pendingGroupId:request.groupId}:s)};}return state;},onExternalSessions:f=>{window.emit=f;return()=>{};}}} as any;
createRoot(document.getElementById('root')).render(<Theme appearance={new URLSearchParams(location.search).get('theme') as any}><div className="preferences-shell" style={{display:'block',height:'100vh',overflow:'auto'}}><main className="preferences-main" style={{padding:16}}><div className="ai-preferences"><ExternalAISettings/></div></main></div></Theme>);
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
          show: false,
          width,
          height: 850,
          useContentSize: true,
          webPreferences: { contextIsolation: false, backgroundThrottling:false },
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
      const evidence = process.env.KUDIUM_EXTERNAL_SETTINGS_EVIDENCE;
      const capture = async (state) => {
        if (evidence) {
          fs.mkdirSync(evidence, { recursive: true });
          fs.writeFileSync(
            path.join(evidence, width + '-' + theme + '-' + state + '.png'),
            (await win.webContents.capturePage()).toPNG(),
          );
        }
      };
      const testTunnelHelp=async()=>{
        await run(`if(!document.querySelector('.ai-manual-connection').open)document.querySelector('.ai-manual-connection summary').click()`);await pause(100);
      await run(`(()=>{const e=document.getElementById('ai-mcp-format');e.value='tunnel';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(100);
      assert(await run(`(()=>{const e=document.getElementById('ai-mcp-tunnel-help'),row=e.closest('.preference-row'),r=e.getBoundingClientRect(),p=row.getBoundingClientRect();return r.width>=140&&r.left-p.left>=12&&p.bottom-r.bottom>=12&&document.querySelector('.preference-card-note > summary')?.textContent==='Tunnel requirements';})()`),'Tunnel help and requirements use padded settings content');
      await run(`document.getElementById('ai-mcp-tunnel').scrollIntoView({block:'center'})`);await pause(100);await capture('tunnel-help');
      };
      if(process.env.KUDIUM_CARD_HELP_ONLY==='1'){await testTunnelHelp();win.destroy();console.log('PASS padded tunnel help '+width+'px '+theme);continue;}
      assert.equal(await run(`document.querySelectorAll('[aria-label="Enable external control"]').length`),1);
      assert(await run(`![...document.querySelectorAll('button')].some(e=>e.textContent==='Enable')`));
      assert.equal(await run(`document.querySelectorAll('[aria-label^="Permission ceiling for"]').length`),2);
      const identity=await run(`JSON.stringify(document.querySelector('.ai-client-identity > span').getBoundingClientRect().toJSON())`);
      win.focus();win.webContents.focus();await pause(300);win.webContents.debugger.attach('1.3');await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});await pause(220);
      assert.equal(await run(`getComputedStyle(document.querySelector('.ai-client-revoke')).opacity`),'0');
      await capture('ready');
      win.focus();win.webContents.focus();await pause(80);
      await win.webContents.debugger.sendCommand('DOM.enable');await win.webContents.debugger.sendCommand('CSS.enable');
      const documentNode=(await win.webContents.debugger.sendCommand('DOM.getDocument')).root.nodeId;
      const clientNode=(await win.webContents.debugger.sendCommand('DOM.querySelector',{nodeId:documentNode,selector:'.ai-client-row'})).nodeId;
      const copyNode=(await win.webContents.debugger.sendCommand('DOM.querySelector',{nodeId:documentNode,selector:'.ai-setup-command-row'})).nodeId;
      const commandBounds=await run(`JSON.stringify(document.querySelector('.external-ai-setup-command span').getBoundingClientRect().toJSON())`);
      await win.webContents.debugger.sendCommand('CSS.forcePseudoState',{nodeId:copyNode,forcedPseudoClasses:['hover']});await pause(220);
      assert(await run(`Number(getComputedStyle(document.querySelector('.ai-setup-copy')).opacity)>.95`));
      assert.equal(await run(`JSON.stringify(document.querySelector('.external-ai-setup-command span').getBoundingClientRect().toJSON())`),commandBounds,'Copy hover preserves the full command width');
      await capture('copy-hover');
      await win.webContents.debugger.sendCommand('CSS.forcePseudoState',{nodeId:copyNode,forcedPseudoClasses:[]});
      await run(`document.querySelector('.ai-setup-copy').focus()`);await pause(220);
      assert(await run(`Number(getComputedStyle(document.querySelector('.ai-setup-copy')).opacity)>.95`));
      await capture('copy-focus');
      const row=await run(`document.querySelector('.ai-client-row').getBoundingClientRect().toJSON()`);
      await win.webContents.debugger.sendCommand('CSS.forcePseudoState',{nodeId:clientNode,forcedPseudoClasses:['hover']});await pause(180);
      assert(await run(`Number(getComputedStyle(document.querySelector('.ai-client-revoke')).opacity)>.95`));
      assert.equal(await run(`JSON.stringify(document.querySelector('.ai-client-identity > span').getBoundingClientRect().toJSON())`),identity,'Hover does not shorten the client name');
      await capture('hover');
      await win.webContents.debugger.sendCommand('CSS.forcePseudoState',{nodeId:clientNode,forcedPseudoClasses:[]});
      await run(`document.querySelector('.ai-client-revoke').focus()`);await pause(180);
      assert(await run(`Number(getComputedStyle(document.querySelector('.ai-client-revoke')).opacity)>.95`));
      await capture('focus');
      await run(`document.querySelector('.ai-client-revoke').click();document.querySelector('[aria-label="Enable external control"]').focus()`);await pause(180);
      assert(await run(`document.querySelector('.ai-client-revoke').disabled&&Number(getComputedStyle(document.querySelector('.ai-client-revoke')).opacity)>.95`));
      await capture('pending');
      await run('window.finishRevoke()');await pause(180);
      assert.equal(await run(`document.querySelectorAll('.ai-client-row').length`),1);
      assert.equal(await run(`document.querySelectorAll('.ai-external-sessions .group-picker-trigger').length`),2,'Client authorizations and live sessions remain separate');
      await run(`document.querySelector('.ai-manual-connection summary').click()`);await pause(100);
      assert(await run(`!!document.querySelector('[aria-label="MCP configuration"]').value.includes('disposable-fixture-token')`));
      await run(`document.querySelector('.ai-manual-connection').scrollIntoView({block:'start'})`);await pause(180);await capture('advanced');
      assert(await run(`document.documentElement.scrollWidth<=innerWidth`),'Full settings fit narrow screen');
      await testTunnelHelp();
      await win.loadFile(path.join(root,'index.html'),{query:{theme,empty:'true'}});await pause(160);
      assert.equal(await run(`document.querySelectorAll('.ai-clients').length`),0,'No duplicate empty client list');
      assert.equal(await run(`document.querySelectorAll('.feature-empty-state').length`),1);
      await capture('empty');
      win.destroy();
      console.log('PASS complete external settings '+width+'px '+theme+': one control, separate scopes/access, hover/focus/pending actions, compact empty state and advanced configuration.');
    }
  fs.rmSync(root, { recursive: true, force: true });
  app.exit(0);
})().catch((error) => {
  console.error(error);
  app.exit(1);
});
