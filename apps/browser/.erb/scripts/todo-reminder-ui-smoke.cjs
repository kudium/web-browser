// Actual reminder settings and attention cue; fictional data, disposable profile.
const fs = require('fs'), os = require('os'), path = require('path');
const {spawnSync} = require('child_process');
const root = path.resolve(__dirname, '../..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-reminder-ui-'));
const output = path.join(root, 'release', `local-todo-reminders-${Date.now()}`);
fs.mkdirSync(output, {recursive:true});
(async () => {
try {
  await require('esbuild').build({
    stdin:{resolveDir:root,loader:'tsx',contents:`
      import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
      import {TodoReminderSettings} from './src/components/UI/TodoReminderSettings';
      import {SuggestionsWidget} from './src/components/UI/SuggestionsWidget';
      import {defaultTodoReminders} from './src/browser/reminders';import './src/renderer/index.css';
      function Fixture(){const [value,setValue]=useState({...defaultTodoReminders,enabled:true});return <Theme appearance={location.search?'dark':'light'}><main style={{padding:16,width:250,boxSizing:'content-box'}}><div className="activity-settings-popover" style={{padding:12,background:'var(--gray-2)',borderRadius:12}}><h3>Activity settings</h3><TodoReminderSettings value={value} disabled={false} onChange={next=>{window.schedule=next;setValue(next)}} /></div><div style={{marginTop:24}}><SuggestionsWidget expanded onHide={()=>{}}><article className="recommendation-card" style={{padding:16,borderRadius:12,background:'var(--gray-3)'}}>Review the launch checklist</article></SuggestionsWidget></div></main></Theme>};createRoot(document.getElementById('root')).render(<Fixture/>);
    `},outfile:path.join(temporary,'renderer.js'),bundle:true,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},loader:{'.png':'dataurl','.svg':'dataurl'},plugins:[{
      name:'mock-browser',setup(build){build.onResolve({filter:/browser\/client$/},()=>({path:'mock-browser',namespace:'fixture'}));build.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const browser={nativeMenu:async()=>undefined};',loader:'js'}));}
    }]
  });
  fs.writeFileSync(path.join(temporary,'index.html'),'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="renderer.css"><div id="root"></div><script src="renderer.js"></script>');
  fs.writeFileSync(path.join(temporary,'main.cjs'),`
    const {app,BrowserWindow}=require('electron'),fs=require('fs'),path=require('path'),assert=require('assert');
    app.setPath('userData',path.join(__dirname,'profile'));app.on('window-all-closed',()=>{});const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    app.whenReady().then(async()=>{
      for(const dark of [false,true]){
        const window=new BrowserWindow({width:300,height:600,useContentSize:true,show:false,webPreferences:{sandbox:true}});
        await window.loadFile(path.join(__dirname,'index.html'),{query:dark?{dark:'1'}:{}});
        for(let attempt=0;attempt<50;attempt++){if(await window.webContents.executeJavaScript('!!document.querySelector(".reminder-days")'))break;await wait(20);}
        const layout=await window.webContents.executeJavaScript(\`(()=>{const controls=[...document.querySelectorAll('input,select,.reminder-days button')];return{overflow:document.documentElement.scrollWidth>innerWidth,fit:controls.every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth}),start:document.querySelector('input').value,glow:!!document.querySelector('.suggestions-aurora')}})()\`);
        assert(!layout.overflow&&layout.fit,'Compact controls fit without horizontal scroll');assert.equal(layout.start,'09:00');assert(!layout.glow,'No continuous attention animation');
        await window.webContents.executeJavaScript(\`document.querySelector('select').value='30';document.querySelector('select').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('.recommendation-card').dispatchEvent(new Event('kudiumbrowser-suggestion-attention',{bubbles:true}));undefined\`);await wait(100);
        assert.equal(await window.webContents.executeJavaScript('window.schedule.intervalMinutes'),30);
        const cue=await window.webContents.executeJavaScript(\`(()=>{const e=document.querySelector('.suggestions-aurora'),s=getComputedStyle(e);return{duration:s.animationDuration,pointer:s.pointerEvents}})()\`);
        assert.equal(cue.duration,'4s');assert.equal(cue.pointer,'none');
        fs.writeFileSync(path.join(${JSON.stringify(output)},dark?'dark.png':'light.png'),(await window.webContents.capturePage()).toPNG());
        window.webContents.debugger.attach('1.3');await window.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
        assert.equal(await window.webContents.executeJavaScript(\`getComputedStyle(document.querySelector('.suggestions-aurora')).display\`),'none');window.destroy();
      }
      console.log('PASS actual reminder controls, compact layout, event-only aurora and reduced motion. Evidence: '+${JSON.stringify(output)});app.quit();
    }).catch(error=>{console.error(error);app.exit(1)});
  `);
  const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;
  const result=spawnSync(require('electron'),[path.join(temporary,'main.cjs')],{cwd:root,env,stdio:'inherit',timeout:60000});
  if(result.error)throw result.error;process.exitCode=result.status || 0;
} finally {fs.rmSync(temporary,{recursive:true,force:true});}

})().catch(error => {console.error(error);process.exitCode=1;});
