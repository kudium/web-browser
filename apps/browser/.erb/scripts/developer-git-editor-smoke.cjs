// Compact embedded editor with real components, production CSS and disposable IPC.
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert/strict');
const { buildSync } = require('esbuild');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-git-editor-'));
app.setPath('userData', path.join(directory, 'profile'));
const text = JSON.stringify(Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`setting${i}`, i])), null, 2);
buildSync({ stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
  import React from 'react';
  import {createRoot} from 'react-dom/client';
  import {Theme} from '@radix-ui/themes';
  import {DeveloperFiles} from './src/components/UI/DeveloperFiles';
  import './src/renderer/index.css';
  let file={name:'kudium.workspace.json',path:'kudium.workspace.json',text:${JSON.stringify(text)},size:1000,version:'one'};
  window.electron={ipcRenderer:{sendMessage(){},on(){return ()=>{}}},siteDeveloper:{files:async (_source,request)=>{
    if(request.action==='save'){window.saved=request.text;file={...file,text:request.text,version:'two'};}
    return {path:file.path,file};
  }}};
  const root=createRoot(document.getElementById('root'));
  window.renderEditor=appearance=>root.render(<Theme appearance={appearance}>
    <section className="developer-git-file-pane" style={{height:'100vh',padding:12,boxSizing:'border-box'}}>
      <section className="developer-git-preview" style={{height:'100%'}}>
        <header><span>kudium.workspace.json</span><small>Working file</small></header>
        <DeveloperFiles sourceId="compact-editor" projectName="Project" previewOnly openFileRequest={{path:file.path,token:1}} />
      </section>
    </section></Theme>);
  window.renderEditor('dark');
` }, bundle: true, platform: 'browser', outfile: path.join(directory, 'fixture.js'),
  loader: { '.woff2': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' } });
fs.writeFileSync(path.join(directory, 'index.html'), '<link rel="stylesheet" href="fixture.css"><div id="root"></div><script src="fixture.js"></script>');
let window;
const run = code => window.webContents.executeJavaScript(code);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async code => { for (let i=0;i<60;i++) { if(await run(`Boolean(${code})`))return; await wait(40); } throw new Error('Timeout: '+code); };
const click = label => run(`Array.from(document.querySelectorAll('button')).find(button=>button.textContent===${JSON.stringify(label)}).click()`);
(async () => {
  await app.whenReady();
  window = new BrowserWindow({show:true,width:900,height:520,useContentSize:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  await window.loadFile(path.join(directory, 'index.html'));
  await until(`document.querySelector('.developer-format-content')`);
  for (const width of [900, 360]) {
    window.setContentSize(width, 520);
    for (const appearance of ['light', 'dark']) {
      await run(`window.renderEditor(${JSON.stringify(appearance)})`);
      await wait(80);
      await click('Preview');
      await until(`document.querySelector('.developer-format-content')`);
      const geometry = await run(`(()=>{
        const toolbar=document.querySelector('.developer-files-toolbar'),content=document.querySelector('.developer-files-content'),format=document.querySelector('.developer-format-content'),pane=document.querySelector('.developer-file-editor-pane');
        return {toolbar:toolbar.getBoundingClientRect().toJSON(),content:content.getBoundingClientRect().toJSON(),format:format.getBoundingClientRect().toJSON(),border:getComputedStyle(content).borderWidth,innerBorder:getComputedStyle(format).borderWidth,padding:getComputedStyle(pane).padding,controls:toolbar.querySelectorAll('.developer-preview-controls').length,overflow:format.scrollHeight>format.clientHeight};
      })()`);
      assert.equal(geometry.border, '0px');
      assert.equal(geometry.innerBorder, '0px');
      assert.equal(geometry.padding, '0px');
      assert.equal(geometry.controls, 1, 'Preview/Source share the actions toolbar');
      assert.equal(geometry.toolbar.height, 28);
      assert(Math.abs(geometry.toolbar.bottom-geometry.format.top)<2, 'No gap above the content');
      assert(Math.abs(geometry.content.bottom-geometry.format.bottom)<2, 'Content fills the preview');
      assert(geometry.overflow, 'JSON remains scrollable');
      fs.writeFileSync(path.join(directory, `${width}-${appearance}-preview.png`), (await window.capturePage()).toPNG());
      await click('Source');
      await until(`document.querySelector('.cm-content')`);
      assert(await run(`Math.abs(document.querySelector('.developer-files-toolbar').getBoundingClientRect().bottom-document.querySelector('.cm-editor').getBoundingClientRect().top)<2`), 'Source also starts directly below the toolbar');
      fs.writeFileSync(path.join(directory, `${width}-${appearance}-source.png`), (await window.capturePage()).toPNG());
    }
  }
  window.focus();window.webContents.focus();
  await run(`document.querySelector('.cm-content').focus()`);
  await window.webContents.insertText(' ');
  await until(`!document.querySelector('[aria-label="Save"]').disabled`);
  const draft = await run(`document.querySelector('.cm-content').textContent`);
  await click('Preview');await click('Source');
  await until(`document.querySelector('.cm-content')`);
  assert.equal(await run(`document.querySelector('.cm-content').textContent`), draft, 'Switching display retains edits');
  await run(`document.querySelector('[aria-label="Save"]').click()`);
  await until(`window.saved && document.querySelector('[aria-label="Save"]').disabled`);
  console.log('PASS: one compact toolbar, no nested borders or gaps, full-height scrolling, retained drafts and versioned Save at 360/900px in light/dark. Evidence: '+directory);
  window.destroy();app.quit();
})().catch(error=>{console.error(error);app.exit(1);});
