// Production settings markup and stylesheet, disposable bridge data only.
const {app,BrowserWindow}=require('electron');
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert');
const project=path.resolve(__dirname,'../..'),root=fs.mkdtempSync(path.join(os.tmpdir(),'kudium-model-settings-'));
app.setPath('userData',path.join(root,'profile'));app.on('window-all-closed',()=>{});
fs.writeFileSync(path.join(root,'entry.tsx'),`
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import '${project}/node_modules/@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';
import {AISettingsPage} from '${project}/src/components/View/Settings/AISettingsPage';
let config={endpoint:'https://api.openai.com/v1',model:'direct-model',hasKey:true,remembered:true};
window.electron={ai:{settings:async patch=>{if(patch?.groupContextPolicy==='disallow')throw new Error('Permission setting could not be saved.');config={...config,...patch};window.config=config;return config;},onSettings:()=>()=>{},localModels:async()=>({installed:false,running:false,brew:false,platform:'darwin',choices:[],models:[],licenceAcknowledged:{}}),models:async({engine})=>engine==='t3'?['codex/first','claudeAgent/second']:['fixture/first','fixture/second','other/model-with-a-very-long-name-that-must-not-break-the-settings-layout']}} as any;
createRoot(document.getElementById('root')).render(<Theme appearance={new URLSearchParams(location.search).get('theme') as any}><div className="preferences-shell" style={{display:'block',height:'100vh',overflow:'auto'}}><main className="preferences-main" style={{padding:16}}><AISettingsPage/></main></div></Theme>);
`);
(async()=>{try{
await require('esbuild').build({entryPoints:[path.join(root,'entry.tsx')],bundle:true,platform:'browser',jsx:'automatic',nodePaths:[path.join(project,'node_modules')],outfile:path.join(root,'entry.js'),define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',setup(build){
build.onLoad({filter:/\/(ExternalAISettings|AISkillsSettings)\.tsx$/},({path:p})=>({contents:`export const ${path.basename(p,'.tsx')}=()=>null;`}));
build.onLoad({filter:/\/client\.ts$/},()=>({contents:'export const browser={preferences:async()=>({}),tooltip:async()=>{}};'}));
}}]});
fs.writeFileSync(path.join(root,'index.html'),'<html><head><link rel="stylesheet" href="entry.css"></head><body><div id="root"></div><script src="entry.js"></script></body></html>');
await app.whenReady();const pause=ms=>new Promise(r=>setTimeout(r,ms));
for(const theme of ['light','dark'])for(const width of [1200,360]){
const win=new BrowserWindow({show:false,width,height:800,useContentSize:true,webPreferences:{contextIsolation:false,backgroundThrottling:false}}),run=code=>win.webContents.executeJavaScript(code);
win.webContents.on('console-message',(_event,...args)=>console.log('Renderer:',...args));
await win.loadFile(path.join(root,'index.html'),{query:{theme}});await pause(200);
const change=async(id,value)=>{await run(`(()=>{const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(120);};
const capture=async name=>{const dir=process.env.KUDIUM_MODEL_SETTINGS_EVIDENCE;if(dir){fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,`${width}-${theme}-${name}.png`),(await win.webContents.capturePage()).toPNG());}};
assert(await run(`document.getElementById('ai-engine').value==='direct'&&!!document.getElementById('ai-key')`));await capture('direct');
for(const engine of ['opencode','t3']){
await change('ai-engine',engine);
assert(await run(`document.getElementById('ai-engine').value===${JSON.stringify(engine)}&&!document.getElementById('ai-key')&&!document.getElementById('ai-endpoint')`),'Harness hides direct credentials');
assert(await run(`(()=>{const e=document.getElementById('ai-engine-help'),row=e.closest('.preference-row'),r=e.getBoundingClientRect(),p=row.getBoundingClientRect(),label=row.querySelector('label').getBoundingClientRect();return r.left-p.left>=12&&p.bottom-r.bottom>=12&&Math.abs(r.top-label.bottom-6)<1&&!document.querySelector('#ai-model-panel .preference-card > p');})()`),'Engine help has a clear label gap and padded row insets');
await capture(engine);
assert(await run(`(()=>{const rows=[...document.querySelectorAll('#ai-model-panel .preference-row')],edge=rows[0].querySelector('select').getBoundingClientRect();return rows.length===3&&rows.every(row=>{const label=row.querySelector('label'),control=row.querySelector('select'),r=control.getBoundingClientRect();return r.width>80&&r.right<=innerWidth&&Math.abs(r.left-edge.left)<1&&Math.abs(r.right-edge.right)<1&&label.getBoundingClientRect().left>=0;})&&document.documentElement.scrollWidth<=innerWidth;})()`),'Engine, provider and bounded model dropdown align without overflow');
await capture(engine);
if(engine==='opencode')await change('ai-engine-provider','other');
await run(`document.querySelector('#ai-model-panel form').requestSubmit()`);await pause(100);
assert(await run(`window.config.endpoint==='https://api.openai.com/v1'&&window.config.model==='direct-model'&&window.config.hasKey`),'Saving harness retains direct keys and model');
}
await change('ai-engine','direct');assert(await run(`document.getElementById('ai-model').value==='direct-model'&&!!document.getElementById('ai-key')`));
await run(`(()=>{const e=document.querySelector('.ai-group-context-control select');e.value='disallow';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(100);
assert(await run(`(()=>{const e=document.querySelector('.ai-display-preferences > p[role="alert"]'),r=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect(),s=getComputedStyle(e);return r.left>=p.left&&parseFloat(s.paddingLeft)>=12&&parseFloat(s.paddingTop)>=12&&parseFloat(s.paddingBottom)>=12;})()`),'Standalone card errors retain shared padding');
await run(`document.querySelector('.local-model-toggle button').click()`);await pause(100);
assert(await run(`(()=>{const e=document.querySelector('.local-model-steps > .preference-note'),s=getComputedStyle(e);return parseFloat(s.paddingLeft)>=12&&parseFloat(s.paddingBottom)>=12;})()`),'Ollama setup note has horizontal and bottom spacing');
await capture('setup-and-error');win.destroy();
}
console.log('PASS 4 production model settings layouts: shared engine/provider controls, bounded models, retained direct credentials and engine switching');app.quit();
}catch(error){console.error(error);app.exit(1);}})();
