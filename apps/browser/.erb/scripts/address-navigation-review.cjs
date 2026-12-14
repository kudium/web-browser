// Production address suggestions with disposable tabs and mocked navigation.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), assert = require('node:assert/strict');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-address-navigation-'));
app.setPath('userData', path.join(root, 'profile'));
const evidence = process.env.KUDIUM_ADDRESS_EVIDENCE;
const bundle = require('esbuild').buildSync({ stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import '@radix-ui/themes/styles.css';import './src/renderer/index.css';import {AddressBar} from './src/components/UI/AddressBar';
const c=new URLSearchParams(location.search);
window.electron={platform:'darwin',browser:{preferences:async()=>({searchEngines:[{id:'duckduckgo',name:'DuckDuckGo',url:'https://duckduckgo.com/?q=%s'}]}),history:async()=>[],onHistory:()=>()=>{}}};
function Fixture(){const [value,setValue]=useState('');return <Theme appearance={c.get('theme')}><div style={{padding:12}}><AddressBar placement={c.get('placement')} inputProps={{value,onChange:e=>setValue(e.target.value)}} suggestionTabs={[{id:'existing',name:'Existing example page',url:'https://example.com/',icon:''}]} onSuggestionNavigate={value=>window.navigation=value} onSuggestionTab={tab=>window.selection=tab.id} onSubmit={e=>e.preventDefault()} onCopy={()=>{}} onCopyReference={()=>window.copiedReference=true} onSiteSettings={()=>{}} toolsDisabled={false} expanded={false} onToggleExtensions={()=>{}} extensions={null} tools={null}/></div></Theme>};createRoot(document.querySelector('#root')).render(<Fixture/>);
` }, bundle: true, write: false, outfile: path.join(root,'fixture.js'), format: 'iife', platform: 'browser', jsx: 'automatic' });
for (const output of bundle.outputFiles) fs.writeFileSync(path.join(root, output.path.endsWith('.css') ? 'fixture.css' : 'fixture.js'), output.text);
fs.writeFileSync(path.join(root, 'index.html'), '<meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><style>*,*::before,*::after{animation:none!important;transition:none!important}</style><div id="root"></div><script src="fixture.js"></script>');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:true,width:760,height:500,useContentSize:true});win.webContents.debugger.attach('1.3');let states=0;
 const run=source=>win.webContents.executeJavaScript(source);
 const type=async(text='example.com')=>{await pause(100);await run(`(()=>{const input=document.querySelector('input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'');input.dispatchEvent(new Event('input',{bubbles:true}))})()`);await pause(30);await run(`(()=>{const input=document.querySelector('input');input.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(text)});input.dispatchEvent(new Event('input',{bubbles:true}))})()`);await pause(120)};
 try {
  if(evidence)fs.mkdirSync(evidence,{recursive:true});
  for(const width of [760,360])for(const theme of ['light','dark'])for(const placement of ['header','sidebar']){
   win.setContentSize(width,500);await win.loadFile(path.join(root,'index.html'),{query:{theme,placement}});await pause(150);
   await run(`document.querySelector('[aria-label="Copy link"]').focus();document.querySelector('[aria-label="Copy link"]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))`);await pause(80);
   assert.deepEqual(await run(`Array.from(document.querySelectorAll('[role=menuitem]'),item=>item.textContent.trim())`),['Copy page URL','Copy for AI']);
   await run(`Array.from(document.querySelectorAll('[role=menuitem]')).find(item=>item.textContent==='Copy for AI').focus()`);
   if(evidence)fs.writeFileSync(path.join(evidence,`${width}-${theme}-${placement}-copy-menu.png`),(await win.webContents.capturePage()).toPNG());
   await run(`Array.from(document.querySelectorAll('[role=menuitem]')).find(item=>item.textContent==='Copy for AI').click()`);assert.equal(await run('window.copiedReference'),true);
   await type();
   const result=await run(`(()=>{const popup=document.querySelector('.address-suggestions'),r=popup.getBoundingClientRect();return{rows:Array.from(document.querySelectorAll('[role=option]'),row=>row.innerText),inside:r.left>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,overflow:popup.scrollWidth>popup.clientWidth}})()`);
   assert(result.rows[0].includes('Visit example.com'));assert(!result.rows.some(row=>row.includes('Search the web')));assert(result.rows[1].includes('Switch to tab'));assert(result.inside&&!result.overflow);
   if(evidence)fs.writeFileSync(path.join(evidence,`${width}-${theme}-${placement}.png`),(await win.webContents.capturePage()).toPNG());
   await run(`document.querySelectorAll('[role=option]')[0].click()`);assert.equal(await run('window.navigation'),'example.com');assert.equal(await run('window.selection'),undefined);
   await type('example productivity');await run(`document.querySelectorAll('[role=option]')[0].focus()`);
   if(evidence)fs.writeFileSync(path.join(evidence,`${width}-${theme}-${placement}-focus.png`),(await win.webContents.capturePage()).toPNG());
   await run(`document.querySelectorAll('[role=option]')[0].click()`);assert.equal(await run('window.navigation'),'example productivity');
   await type();await run(`document.querySelectorAll('[role=option]')[1].click()`);assert.equal(await run('window.selection'),'existing');states++;
  }
  console.log(JSON.stringify({states,visit:true,search:true,switch:true}));
 }finally{win.destroy();app.once('quit',()=>fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100}));app.quit()}
}).catch(error=>{console.error(error);app.exit(1)});
