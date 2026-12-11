// Production preview, CSS and real pointer events in a disposable Electron window.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const assert = require('node:assert/strict');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-preview-pointer-'));
app.setPath('userData', path.join(temporary, 'profile'));
require('esbuild').buildSync({
  stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
    import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
    import {AnchoredTabPreview} from './src/components/UI/AnchoredTabPreview';
    const noop=()=>{};const entries=Array.from({length:20},(_,i)=>({id:'tab-'+i,title:'Reference '+i,detail:'example.test',icon:''}));
    const anchor=document.querySelector('#anchor');
    createRoot(document.querySelector('#root')).render(<Theme appearance={window.appearance}><AnchoredTabPreview
      target={{kind:'session',id:'fixture',anchor,interaction:'click'}} title="Studio references"
      entries={entries} selectedId="tab-0" onSelect={noop} onRemove={noop} onNewTab={noop}
      onBack={noop} onClose={noop} onEnter={noop} onLeave={noop}/></Theme>);
  ` }, bundle: true, outfile: path.join(temporary, 'fixture.js'),
  define: { 'process.env.NODE_ENV': '"production"' },
});
fs.writeFileSync(path.join(temporary, 'fixture.css'), fs.readFileSync(require.resolve('@radix-ui/themes/styles.css'), 'utf8') + '\n' + fs.readFileSync('src/renderer/index.css', 'utf8').replace(/^@import[^;]+;/, ''));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: true, webPreferences: { backgroundThrottling: false } });
  win.webContents.on('console-message', event => { if (event.level === 'error') console.error(event.message); });
  win.webContents.debugger.attach('1.3');
  const evaluate = async code => {
    try { return await win.webContents.executeJavaScript(code); }
    catch (error) { console.error('Preview expression:', code); console.error(await win.webContents.executeJavaScript('document.body.innerText')); throw error; }
  };
  const move = (x, y) => win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  try {
    for (const appearance of ['light', 'dark']) for (const width of [900, 360]) {
      win.setContentSize(width, 640);
      fs.writeFileSync(path.join(temporary, 'index.html'), `<meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><button id="anchor" style="position:absolute;left:12px;top:12px">Studio</button><div id="root"></div><script>window.appearance=${JSON.stringify(appearance)}</script><script src="fixture.js"></script>`);
      await win.loadFile(path.join(temporary, 'index.html'));
      win.focus(); win.webContents.focus();
      await wait(250);
      await evaluate(`document.activeElement.blur();const list=document.querySelector('.tab-preview-list');list.scrollTop=16;list.dispatchEvent(new Event('scroll'));undefined`);
      await wait(100);
      const state = () => evaluate(`(()=>{const list=document.querySelector('.tab-preview-list'),r=list.getBoundingClientRect();return{scroll:list.scrollTop,focus:document.activeElement.tagName,top:r.top,left:r.left,height:r.height,selected:document.querySelector('.tab-preview-row [aria-current="page"]')?.getAttribute('aria-label')}})()`);
      const before = await state();
      assert.equal(before.scroll, 16);
      for (let i = 0; i < 8; i++) {
        await move(before.left + 70, i % 2 ? before.top + 4 : before.top + before.height - 4);
        await wait(45);
        assert.deepEqual(await state(), before, 'Hovering clipped preview rows never scrolls, focuses or selects another tab');
      }
      fs.writeFileSync(path.join(temporary, `${width}-${appearance}-pointer.png`), (await win.capturePage()).toPNG());
      await evaluate(`document.querySelector('[aria-label="Search preview"]').focus();undefined`);
      for (const type of ['keyDown', 'keyUp']) await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type, key: 'End', code: 'End', windowsVirtualKeyCode: 35 });
      await wait(100);
      assert((await state()).scroll > 16, 'Explicit keyboard navigation still reveals its highlighted row');
      fs.writeFileSync(path.join(temporary, `${width}-${appearance}-keyboard.png`), (await win.capturePage()).toPNG());
    }
    console.log('PASS preview pointer sweeps preserve scroll/focus/selection; keyboard End reveals its row at 900/360px in light/dark. Evidence: ' + temporary);
  } finally { win.destroy(); app.quit(); }
}).catch(error => { console.error(error); app.exit(1); });
