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
let relay={enabled:true,paired:true,connected:true,relayUrl:'https://browser.kudium.com',urls:{path:'wss://browser.kudium.com/relay/d/fixture/mcp'},allowProjectTools:false,connectors:[],quickTunnel:{running:false,available:true,ready:false,url:undefined}};
window.calls=[];window.finishScope=()=>{state={...state,sessions:state.sessions.map(s=>s.id==='one'?{...s,groupId:null,working:false,pendingGroupId:undefined}:s)};window.emit(state);};
window.electron={ai:{
 mcpRelay:async request=>{if(request.action==='quickTunnel')relay={...relay,quickTunnel:{...relay.quickTunnel,running:request.running,ready:request.running,url:request.running?'https://fixture.trycloudflare.com':undefined}};return relay},onMCPRelay:f=>{window.emitRelay=f;return()=>{}},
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
      const select = async (id, value) => {await run(`(()=>{const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(150);};
      const testTunnelHelp=async()=>{
        await run(`window.emitRelay({enabled:true,paired:true,connected:true,relayUrl:'https://browser.kudium.com',urls:{path:'wss://browser.kudium.com/relay/d/fixture/mcp'},allowProjectTools:false,connectors:[],quickTunnel:{running:false,available:true,ready:false}})`);await pause(150);

        await select('ai-mcp-format','tunnel');
        assert(await run(`document.getElementById('ai-tunnel-source').value==='cloudflare'&&!![...document.querySelectorAll('button')].find(e=>e.textContent==='Start tunnel')&&document.querySelector('[aria-label="MCP configuration"]').value===''&&!document.querySelector('.ai-relay-heading')`),'Cloudflare is offered without a custom endpoint or empty snippet');
        await run(`document.querySelector('.ai-config-toolbar').scrollIntoView({block:'start'})`);await pause(100);await capture('cloudflare-off');
        await run(`document.querySelector('[aria-label="About Tunnel requirements"]').focus();document.querySelector('[aria-label="About Tunnel requirements"]').click()`);await pause(150);
        assert(await run(`!!document.querySelector('.preference-hint-content')&&document.querySelector('.preference-hint-content').textContent.includes('preserve Authorization')`),'Requirements use shared hint');await capture('tunnel-hint');
        await run(`document.querySelector('[aria-label="About Tunnel requirements"]').click()`);await pause(100);
        await run(`[...document.querySelectorAll('button')].find(e=>e.textContent==='Start tunnel').click()`);await pause(150);
        assert(await run(`document.querySelector('[aria-label="MCP configuration"]').value.includes('https://fixture.trycloudflare.com/mcp')`),'Cloudflare generates usable configuration');await capture('cloudflare-ready');
        await select('ai-tunnel-source','custom');
        assert(await run(`!!document.getElementById('ai-mcp-tunnel')&&document.querySelector('[aria-label="MCP configuration"]').value===''`),'Custom source hides Cloudflare snippet');
        await run(`document.querySelector('.ai-config-toolbar').scrollIntoView({block:'start'})`);await pause(100);await capture('custom-endpoint');
        assert(await run(`document.documentElement.scrollWidth<=innerWidth&&document.querySelector('[aria-label="MCP configuration"]').getBoundingClientRect().height<=80&&document.querySelector('[aria-label="MCP configuration"]').placeholder.includes('Save your HTTPS endpoint')`),'Pending snippet stays compact with setup guidance');
      };
      const testCloudConfiguration = async () => {

      await run(`(()=>{const e=document.getElementById('ai-mcp-format');e.value='relay';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(150);
      assert(await run(`(()=>{const e=document.querySelector('[aria-label="MCP configuration"]');return JSON.stringify(JSON.parse(e.value))===JSON.stringify({mcpServers:{kudiumbrowser:{url:'https://browser.kudium.com/relay/d/fixture/mcp'}}})&&!document.querySelector('.ai-connection-config > .ai-config-footer button')&&document.querySelector('.ai-connection-config > .ai-config-footer').textContent.includes('OAuth');})()`),'Cloud option produces HTTPS OAuth snippet without local credentials');
      assert(await run(`document.querySelector('.ai-config-address code').textContent==='https://browser.kudium.com/relay/d/fixture/mcp'`),'Displayed endpoint also normalizes legacy WebSocket URLs');
      await run(`document.querySelector('.ai-config-toolbar').scrollIntoView({block:'start'})`);await pause(100);await capture('cloud-configuration');
      assert(await run(`document.documentElement.scrollWidth<=innerWidth`),'Cloud configuration fits narrow screen');
      await run(`window.emitRelay({enabled:false,paired:true,connected:false,relayUrl:'https://browser.kudium.com',allowProjectTools:false,connectors:[],quickTunnel:{running:false,available:false}})`);await pause(100);
      assert(await run(`document.getElementById('ai-mcp-format').value==='relay'&&document.querySelector('[aria-label="MCP configuration"]').value===''&&document.querySelector('.ai-config-toolbar button').disabled`),'Turning off relay clears copy and retains selection');
      };
      if(process.env.KUDIUM_CONNECTION_PICKER_ONLY==='1'){
        assert(await run(`!!document.querySelector('.ai-mcp-connection')&&!document.querySelector('.ai-mcp-connection').closest('details')&&!!document.querySelector('[aria-label="MCP configuration"]')`),'MCP setup is visible without opening a disclosure');
        await testTunnelHelp();await testCloudConfiguration();
        await run(`window.emitRelay({...${JSON.stringify({ enabled:false,paired:false,connected:false,relayUrl:'https://browser.kudium.com',account:{available:true,signedIn:false},allowProjectTools:false,connectors:[],quickTunnel:{running:false,available:true}})}})`);await pause(150);
        assert(await run(`!![...document.querySelectorAll('button')].find(e=>e.textContent==='Sign in')&&!document.getElementById('ai-mcp-tunnel')&&!document.getElementById('ai-mcp-port')&&!document.querySelector('[aria-label="MCP configuration"]')`),'Selected cloud relay offers sign-in only');await capture('cloud-sign-in');
        await run(`document.querySelector('.ai-relay-diagnostics summary').click()`);await pause(100);
        assert(await run(`!document.querySelector('.ai-relay-diagnostics details')&&!!document.getElementById('ai-relay-token')`),'Connection details has no nested disclosure');await capture('cloud-details');
        await select('ai-mcp-format','http');
        assert(await run(`!!document.getElementById('ai-mcp-port')&&![...document.querySelectorAll('button')].some(e=>e.textContent==='Sign in')`),'Switching hides unrelated account controls');
        win.destroy();console.log('PASS harmonized connection picker '+width+'px '+theme);continue;
      }
      if(process.env.KUDIUM_CLOUD_CONFIG_ONLY==='1'){await testCloudConfiguration();win.destroy();console.log('PASS cloud MCP configuration '+width+'px '+theme);continue;}
      if(process.env.KUDIUM_CARD_HELP_ONLY==='1'){await testTunnelHelp();win.destroy();console.log('PASS padded tunnel help '+width+'px '+theme);continue;}
      assert.equal(await run(`document.querySelectorAll('[aria-label="Enable external control"]').length`),1);
      assert(await run(`![...document.querySelectorAll('button')].some(e=>e.textContent==='Enable')`));
      assert.equal(await run(`document.querySelectorAll('[aria-label^="Permission ceiling for"]').length`),2);
      const identity=await run(`(()=>{const r=document.querySelector('.ai-clients .ai-client-identity > span').getBoundingClientRect();return JSON.stringify({x:r.x,width:r.width,height:r.height})})()`);
      win.focus();win.webContents.focus();await pause(300);win.webContents.debugger.attach('1.3');await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent',{type:'mouseMoved',x:0,y:0});await pause(220);
      assert.equal(await run(`getComputedStyle(document.querySelector('.ai-clients .ai-client-revoke')).opacity`),'0');
      await capture('ready');
      win.focus();win.webContents.focus();await pause(80);
      await win.webContents.debugger.sendCommand('DOM.enable');await win.webContents.debugger.sendCommand('CSS.enable');
      const documentNode=(await win.webContents.debugger.sendCommand('DOM.getDocument')).root.nodeId;
      const clientNode=(await win.webContents.debugger.sendCommand('DOM.querySelector',{nodeId:documentNode,selector:'.ai-clients .ai-client-row'})).nodeId;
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
      await win.webContents.debugger.sendCommand('CSS.forcePseudoState',{nodeId:clientNode,forcedPseudoClasses:['hover']});await pause(180);
      assert(await run(`Number(getComputedStyle(document.querySelector('.ai-clients .ai-client-revoke')).opacity)>.95`));
      assert.equal(await run(`(()=>{const r=document.querySelector('.ai-clients .ai-client-identity > span').getBoundingClientRect();return JSON.stringify({x:r.x,width:r.width,height:r.height})})()`),identity,'Hover does not shorten the client name');
      await capture('hover');
      await win.webContents.debugger.sendCommand('CSS.forcePseudoState',{nodeId:clientNode,forcedPseudoClasses:[]});
      await run(`document.querySelector('.ai-clients .ai-client-revoke').focus()`);await pause(180);
      assert(await run(`Number(getComputedStyle(document.querySelector('.ai-clients .ai-client-revoke')).opacity)>.95`));
      await capture('focus');
      await run(`document.querySelector('.ai-clients .ai-client-revoke').click();document.querySelector('[aria-label="Enable external control"]').focus()`);await pause(180);
      const pendingState=await run(`({disabled:document.querySelector('.ai-clients .ai-client-revoke').disabled,opacity:getComputedStyle(document.querySelector('.ai-clients .ai-client-revoke')).opacity,pending:document.querySelector('.ai-clients .ai-client-row').dataset.pending,ready:typeof window.finishRevoke,error:document.querySelector('[role=alert]')?.textContent})`);
      assert(pendingState.disabled&&Number(pendingState.opacity)>.95,JSON.stringify(pendingState));
      await capture('pending');
      await run('window.finishRevoke()');await pause(180);
      assert.equal(await run(`document.querySelectorAll('.ai-clients .ai-client-row').length`),1);
      assert.equal(await run(`document.querySelectorAll('.ai-external-sessions .group-picker-trigger').length`),2,'Client authorizations and live sessions remain separate');
      await pause(100);
      assert(await run(`document.querySelector('[aria-label="MCP configuration"]').value.includes('disposable-fixture-token')`));
      await run(`document.querySelector('.ai-mcp-connection').scrollIntoView({block:'start'})`);await pause(180);await capture('advanced');
      assert(await run(`document.documentElement.scrollWidth<=innerWidth`),'Full settings fit narrow screen');
      await testCloudConfiguration();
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
