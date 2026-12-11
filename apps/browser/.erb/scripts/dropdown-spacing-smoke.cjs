// Production dropdowns and CSS, isolated bridge and disposable data.
const {app,BrowserWindow}=require('electron');const fs=require('fs'),path=require('path'),os=require('os'),assert=require('assert');
const project=path.resolve(__dirname,'../..'),root=fs.mkdtempSync(path.join(os.tmpdir(),'kudium-dropdowns-'));
app.setPath('userData',path.join(root,'profile'));app.on('window-all-closed',()=>{});
fs.writeFileSync(path.join(root,'entry.tsx'),`
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme,Select} from '@radix-ui/themes';
import '${project}/node_modules/@radix-ui/themes/styles.css';import '${project}/src/renderer/index.css';
import {AIProviderSelect} from '${project}/src/components/UI/AIProviderSelect';import {GroupPicker} from '${project}/src/components/UI/GroupPicker';import {AIGroupContextControl} from '${project}/src/components/UI/AIGroupContextControl';
window.electron={ai:{groups:async()=>({groups:[]})}} as any;
function Fixture(){const [engine,setEngine]=React.useState('opencode'),[model,setModel]=React.useState('long'),[policy,setPolicy]=React.useState('ask-per-session');return <Theme appearance={new URLSearchParams(location.search).get('theme') as any}><main style={{padding:16,display:'grid',gap:16,maxWidth:560}}>
<div className="ai-model-popover" style={{minWidth:0,width:'100%'}}><div className="ai-model-provider-controls"><div className="ai-model-setting-row"><label htmlFor="engine">Engine</label><AIProviderSelect id="engine" label="AI engine" value={engine} options={[{id:'opencode',label:'OpenCode'},{id:'direct',label:'Direct API'}]} onChange={setEngine}/></div><div className="ai-model-setting-row"><span>Model</span><GroupPicker label="Choose model" showTriggerIcon={false} triggerClassName="ai-model-selection" options={[{id:'long',name:'A model name long enough to need truncation on narrow screens'},{id:'short',name:'Short model'}]} value={model} onChange={setModel}/></div></div><AIGroupContextControl value={policy as any} onChange={setPolicy}/></div>
<div className="ai-preferences"><div className="preference-row"><label htmlFor="disabled">Disabled</label><AIProviderSelect id="disabled" label="Disabled provider" value="ollama" disabled onChange={()=>{}}/></div></div>
<Select.Root defaultValue="one"><Select.Trigger aria-label="Radix provider" style={{width:'100%'}}/><Select.Content><Select.Item value="one">Ollama</Select.Item><Select.Item value="two">OpenAI</Select.Item></Select.Content></Select.Root>
<select className="email-select" aria-label="Email provider"><option>Mail provider</option></select>
<div className="task-manager-sort"><span className="task-manager-sort-control"><select aria-label="Sort tasks"><option>Recently used</option></select></span></div>
<select dir="rtl" aria-label="RTL provider"><option>Provider</option></select>
<select multiple aria-label="Multiple models"><option>Model one</option><option>Model two</option></select>
</main></Theme>};createRoot(document.getElementById('root')).render(<Fixture/>);
`);
(async()=>{try{
await require('esbuild').build({entryPoints:[path.join(root,'entry.tsx')],bundle:true,platform:'browser',jsx:'automatic',nodePaths:[path.join(project,'node_modules')],outfile:path.join(root,'entry.js'),define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'fixture',setup(build){build.onLoad({filter:/\/client\.ts$/},()=>({contents:'export const browser={tooltip:async()=>{},nativeMenu:async()=>undefined};'}));}}]});
fs.writeFileSync(path.join(root,'index.html'),'<html><head><link rel="stylesheet" href="entry.css"></head><body><div id="root"></div><script src="entry.js"></script></body></html>');await app.whenReady();const pause=ms=>new Promise(r=>setTimeout(r,ms));
for(const theme of ['light','dark'])for(const width of [560,360]){
const win=new BrowserWindow({show:false,width,height:800,useContentSize:true,webPreferences:{contextIsolation:false,backgroundThrottling:false}}),run=code=>win.webContents.executeJavaScript(code);
await win.loadFile(path.join(root,'index.html'),{query:{theme}});await pause(180);
assert(await run(`([...document.querySelectorAll('select:not([multiple])')].every(e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return s.paddingInlineStart==='12px'&&s.paddingInlineEnd==='36px'&&s.backgroundImage.includes('svg')&&s.backgroundSize==='14px 14px'&&s.backgroundPosition.includes('12px')&&s.appearance==='none'&&r.left>=0&&r.right<=innerWidth;}))`),'Native selects share text space and an inset caret');
assert(await run(`([...document.querySelectorAll('.group-picker-trigger,.rt-SelectTrigger')].every(e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect(),i=e.querySelector('svg:last-child').getBoundingClientRect();return s.paddingInlineStart==='12px'&&s.paddingInlineEnd==='12px'&&r.right-i.right>=12&&r.right<=innerWidth;}))`),'Shared custom dropdowns inset both sides and their caret');
assert(await run(`getComputedStyle(document.querySelector('[dir="rtl"]')).backgroundPosition.startsWith('12px')&&getComputedStyle(document.querySelector('[multiple]')).backgroundImage==='none'&&document.getElementById('disabled').disabled`),'RTL, native multiple selects and disabled controls remain intact');
assert(await run(`document.documentElement.scrollWidth<=innerWidth`),'No horizontal overflow');
await run(`document.getElementById('engine').focus();`);await pause(80);
assert(await run(`document.activeElement.id==='engine'&&getComputedStyle(document.activeElement).backgroundImage.includes('svg')`),'Focus retains the caret and its geometry');
const dir=process.env.KUDIUM_DROPDOWN_EVIDENCE;if(dir){fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,`${width}-${theme}.png`),(await win.webContents.capturePage()).toPNG());}
await run(`(()=>{const e=document.getElementById('engine');e.value='direct';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(50);assert(await run(`document.getElementById('engine').value==='direct'`),'Shared native picker retains selection events');
await run(`document.querySelector('[aria-label="Choose model"]').click()`);await pause(100);assert(await run(`!!document.querySelector('[role="option"]')&&document.documentElement.scrollWidth<=innerWidth`),'Shared model picker still opens its bounded dropdown');
win.webContents.debugger.attach('1.3');await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});
assert(await run(`getComputedStyle(document.getElementById('engine')).appearance==='auto'&&getComputedStyle(document.getElementById('engine')).backgroundImage==='none'`),'Forced colors restore the native caret');win.destroy();
}
console.log('PASS shared dropdown spacing at 560/360px in light/dark: native, GroupPicker, Radix, email, task sort, focus, disabled, RTL and forced colors');app.quit();
}catch(error){console.error(error);app.exit(1);}})();
