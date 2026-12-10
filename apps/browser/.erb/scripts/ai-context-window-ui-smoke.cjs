// Production shared model settings and stylesheet, disposable local data only.
const {app,BrowserWindow}=require('electron');
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert');
const project=path.resolve(__dirname,'../..');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'kudium-context-window-ui-'));
app.setPath('userData',path.join(root,'profile'));app.on('window-all-closed',()=>{});
fs.writeFileSync(path.join(root,'entry.tsx'),`
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import '${project}/node_modules/@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';
import {AIThinkingSlider} from '${project}/src/components/UI/AIThinkingSlider';
const params=new URLSearchParams(location.search);window.changes=[];window.setBusy=()=>{};
function Fixture(){const [size,setSize]=React.useState(0),[busy,setBusy]=React.useState(false);window.setBusy=setBusy;
 return <Theme appearance={params.get('theme') as any}><div className="ai-model-popover" style={{margin:12,padding:12,border:'1px solid var(--gray-a6)',borderRadius:12}}>
 <AIThinkingSlider options={[{id:'auto',name:'Auto'},{id:'off',name:'Off'},{id:'on',name:'On'}]} value="off" disabled={busy} onChange={async()=>{}}
 contextWindow={size as any} contextWindowLimit={params.get('provider')==='apple'?4096:undefined}
 onContextWindowChange={async next=>{window.changes.push(next);setSize(next);}}
 onRichResponsesChange={async()=>{}} onGroupContextPolicyChange={async()=>{}} />
 </div></Theme>;}createRoot(document.getElementById('root')).render(<Fixture/>);
`);
require('esbuild').buildSync({entryPoints:[path.join(root,'entry.tsx')],bundle:true,platform:'browser',jsx:'automatic',nodePaths:[project+'/node_modules'],outfile:path.join(root,'entry.js')});
fs.writeFileSync(path.join(root,'index.html'),'<html><head><link rel="stylesheet" href="entry.css"></head><body><div id="root"></div><script src="entry.js"></script></body></html>');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
app.whenReady().then(async()=>{try{
 for(const theme of ['light','dark'])for(const width of [360,640])for(const provider of ['cloud','ollama','apple']){
  const win=new BrowserWindow({width,height:360,useContentSize:true,show:true,webPreferences:{contextIsolation:false}});
  const run=code=>win.webContents.executeJavaScript(code);
  await win.loadFile(path.join(root,'index.html'),{query:{theme,provider}});await pause(160);
  const selector=await run(`(()=>{const label=[...document.querySelectorAll('label')].find(e=>e.textContent==='Context window');return '#'+CSS.escape(label.htmlFor);})()`);
  assert.equal(await run(`document.querySelector(${JSON.stringify(selector)}).value`),'0');
  assert.equal(await run(`document.querySelectorAll('.ai-model-setting-row').length`),4);
  assert(await run(`!document.body.innerText.includes('Manage context')`));
  assert(await run(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return r.width>20&&r.height>20&&r.right<=innerWidth&&r.left>=0;})()`));
  await run(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.value=${JSON.stringify(provider==='apple'?'4096':'32768')};e.dispatchEvent(new Event('change',{bubbles:true}));e.focus();})()`);await pause(40);
  assert.deepEqual(await run('window.changes'),[provider==='apple'?4096:32768]);
  const evidence=process.env.KUDIUM_CONTEXT_WINDOW_EVIDENCE;
  if(evidence){fs.mkdirSync(evidence,{recursive:true});fs.writeFileSync(path.join(evidence,`${width}-${theme}-${provider}.png`),(await win.webContents.capturePage()).toPNG());}
  await run('window.setBusy(true)');await pause(40);
  assert(await run(`document.querySelector(${JSON.stringify(selector)}).disabled`));win.destroy();
 }
 console.log('PASS shared context selector: 12 cloud/Ollama/Apple, light/dark, normal/narrow renders, Auto, manual selection, focus and disabled state.');app.quit();
}catch(error){console.error(error);app.exit(1);}});
