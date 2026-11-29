// Shared example picker and stylesheet; disposable desktop fixture, no network.
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),esbuild=require('esbuild');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kudium-hook-picker-'));app.setPath('userData',path.join(dir,'profile'));
esbuild.buildSync({stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import React from 'react';import{createRoot}from'react-dom/client';import{Theme}from'@radix-ui/themes';import{HookPresets}from'./src/components/UI/HookPresets';
createRoot(document.getElementById('root')).render(<Theme appearance="dark"><HookPresets disabled={false} stage="css" source="" canRun={true} onInsert={(source,stage)=>{window.fixtureInsert={source,stage};}} onEnable={example=>{window.fixtureEnable=example;}}/></Theme>);`},bundle:true,outfile:path.join(dir,'fixture.js'),define:{'process.env.NODE_ENV':'"production"'}});
const css=fs.readFileSync('src/renderer/index.css','utf8').replace(/^@import[^;]+;/,''),theme=fs.readFileSync('node_modules/@radix-ui/themes/styles.css','utf8');
fs.writeFileSync(path.join(dir,'index.html'),`<meta http-equiv="Content-Security-Policy" content="default-src 'self';style-src 'unsafe-inline';script-src 'self';img-src data:"><style>${theme}\n${css}\nhtml,body{margin:0}</style><div id="root"></div><script src="fixture.js"></script>`);
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));app.whenReady().then(async()=>{
 let win;
 try{
  win=new BrowserWindow({width:720,height:720,show:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});await win.loadFile(path.join(dir,'index.html'));
  const evaluate=s=>win.webContents.executeJavaScript(s),until=async s=>{for(let i=0;i<100;i++){if(await evaluate(s))return;await delay(50);}throw Error('Picker timeout: '+s);};
  await until("!!document.querySelector('button')");await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Examples')).click();void 0");await until("!!document.querySelector('[aria-label=\"Search hook examples\"]')");
  const geometry=await evaluate("(()=>{const d=document.querySelector('.hook-presets-dialog').getBoundingClientRect(),list=document.querySelector('.hook-preset-list'),search=document.querySelector('[type=search]').getBoundingClientRect();return{width:d.width,height:d.height,scroll:list.scrollHeight>list.clientHeight,searchWithin:search.left>=d.left&&search.right<=d.right}})()");
  assert(geometry.width<=440&&geometry.height<550&&geometry.scroll&&geometry.searchWithin);
  await delay(250);
  fs.writeFileSync(path.join(dir,'picker.png'),(await win.webContents.capturePage()).toPNG());
  await evaluate("(()=>{const input=document.querySelector('[type=search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'garden');input.dispatchEvent(new Event('input',{bubbles:true}));})()");
  await until("document.querySelector('.hook-preset-count').textContent==='1 example'");
  assert(await evaluate("!!document.querySelector('.hook-preset-hint')"));
  await delay(150);
  fs.writeFileSync(path.join(dir,'garden-search.png'),(await win.webContents.capturePage()).toPNG());
  win.setSize(340,620);await delay(150);
  assert(await evaluate("(()=>{const d=document.querySelector('.hook-presets-dialog').getBoundingClientRect();return d.left>=0&&d.right<=innerWidth&&d.bottom<=innerHeight&&document.querySelector('.site-hook-enable-actions').getBoundingClientRect().bottom<=d.bottom})()"));
  fs.writeFileSync(path.join(dir,'narrow-picker.png'),(await win.webContents.capturePage()).toPNG());
  await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Enable & run')).click();void 0");await until("!!window.fixtureEnable");assert.equal(await evaluate('fixtureEnable.id'),'decoration-space');
  win.destroy();console.log('PASS compact searchable picker, garden guidance, narrow layout and chosen enable action. '+dir);app.exit(0);
 }catch(error){console.error(error);if(win&&!win.isDestroyed())win.destroy();app.exit(1);}
});
