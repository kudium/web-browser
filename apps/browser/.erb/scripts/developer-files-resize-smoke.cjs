// Disposable native check of the production Files tree/editor splitter.
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert/strict');
const { buildSync } = require('esbuild');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-files-resize-'));
app.setPath('userData', path.join(directory, 'profile'));
buildSync({ stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {Theme} from '@radix-ui/themes';
import {DeveloperFiles} from './src/components/UI/DeveloperFiles';
import './src/renderer/index.css';
window.electron={ipcRenderer:{sendMessage(){},on(){return ()=>{}}},siteDeveloper:{files:async (_source,request)=>request.action==='preview'
 ? {path:'example.ts',file:{name:'example.ts',path:'example.ts',text:'const value = 1;',size:9,version:'one'}}
 : {path:'',entries:[{name:'example.ts',path:'example.ts',kind:'file'}]}}};
createRoot(document.getElementById('root')).render(<Theme appearance="dark"><div style={{height:'100vh',display:'flex',padding:12,boxSizing:'border-box'}}><DeveloperFiles sourceId="resize" projectName="Project" toolbarHeading={<div className="developer-project-heading"><div className="developer-project-copy"><strong>Project</strong><div className="developer-project-alias"><span>@project</span><button aria-label="Copy AI alias">⧉</button></div></div></div>} /></div></Theme>);
` }, bundle: true, platform: 'browser', outfile: path.join(directory, 'fixture.js'), loader: { '.woff2': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' } });
fs.writeFileSync(path.join(directory, 'index.html'), '<link rel="stylesheet" href="fixture.css"><div id="root"></div><script src="fixture.js"></script>');
let window;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const run = code => window.webContents.executeJavaScript(code);
const until = async code => { for (let i=0;i<50;i++) { if(await run(`Boolean(${code})`))return; await wait(40); } throw new Error('Timeout: '+code); };
const geometry = () => run(`(()=>{const root=document.querySelector('.developer-files-content'),tree=root.querySelector('.developer-files-browser'),editor=root.querySelector('.developer-file-editor-pane'),handle=root.querySelector('[role=separator]');return {root:root.getBoundingClientRect().toJSON(),tree:tree.getBoundingClientRect().toJSON(),editor:editor.getBoundingClientRect().toJSON(),orientation:handle.getAttribute('aria-orientation')}})()`);
(async()=>{
 await app.whenReady();
 window = new BrowserWindow({show:false,width:900,height:650,useContentSize:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
 await window.loadFile(path.join(directory,'index.html'));
 await until(`document.querySelector('[role=tree]')`);
 await run(`Array.from(document.querySelectorAll('button')).find(button=>button.textContent==='example.ts').click()`);
 await until(`document.querySelector('.cm-content') && document.querySelector('[role=separator]')`);
 await wait(120);
 assert.equal(await run(`document.querySelector('.developer-project-heading').closest('.developer-files-toolbar')===document.querySelector('.developer-files-back').closest('.developer-files-toolbar')`),true,'Project context and file actions share one toolbar');
 const wide=await geometry();
 assert.equal(wide.orientation,'vertical');
 assert(wide.tree.width>100 && wide.editor.width>100);
 assert(Math.abs(wide.tree.right-wide.editor.left)<2,'Panes meet at the divider');
 await run(`document.querySelector('.cm-content').focus()`);
 await window.webContents.insertText('// draft\n');
 const draft = await run(`document.querySelector('.cm-content').textContent`);
 await run(`window.savedEditor=document.querySelector('.cm-content');window.savedTree=document.querySelector('[role=tree]');document.querySelector('[role=separator]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));`);
 await wait(80);
 const resized=await geometry();
 assert(resized.editor.width>wide.editor.width,'Keyboard resizing grows the editor');

 const handle = await run(`document.querySelector('[role=separator]').getBoundingClientRect().toJSON()`);
 const x=Math.round(handle.x+handle.width/2),y=Math.round(handle.y+handle.height/2);
 window.webContents.sendInputEvent({type:'mouseMove',x,y});
 window.webContents.sendInputEvent({type:'mouseDown',x,y,button:'left',clickCount:1});
 window.webContents.sendInputEvent({type:'mouseMove',x:x-30,y});
 window.webContents.sendInputEvent({type:'mouseUp',x:x-30,y,button:'left',clickCount:1});
 await wait(100);
 const dragged=await geometry();
 assert(dragged.editor.width>resized.editor.width+20,'Pointer drag resizes the editor');
 assert.equal(await run(`window.savedEditor===document.querySelector('.cm-content') && window.savedTree===document.querySelector('[role=tree]')`),true,'Resizing retains tree and editor');
 assert.equal(await run(`document.querySelector('.cm-content').textContent`),draft,'Resizing preserves unsaved text');
 assert(Number(await run(`localStorage.getItem('kudium-developer-files-editor-ratio')`))>.65);
 window.setContentSize(400,650);
 await until(`document.querySelector('.developer-files-content').dataset.stacked==='true'`);
 const narrow=await geometry();
 assert.equal(narrow.orientation,'horizontal');
 assert(narrow.tree.height>50 && narrow.editor.height>50);
 assert(Math.abs(narrow.tree.bottom-narrow.editor.top)<2,'Stacked panes meet at the divider');
 await run(`document.querySelector('[role=separator]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));`);
 await wait(80);
 assert(Math.abs(Number(await run(`localStorage.getItem('kudium-developer-files-editor-ratio')`))-.65)<.01);
 fs.writeFileSync(path.join(directory,'narrow.png'),(await window.capturePage()).toPNG());
 console.log(JSON.stringify({passed:true,wide,narrow,screenshot:path.join(directory,'narrow.png'),checks:['wide split','narrow stacked split','keyboard resize','native pointer drag','reset','saved ratio','retained editor and tree']}));
})().then(()=>{window.destroy();app.exit(0)}).catch(error=>{console.error(error);if(window&&!window.isDestroyed())window.destroy();app.exit(1)});
