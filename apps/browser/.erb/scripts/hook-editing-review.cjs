// node .erb/scripts/background-electron.cjs hook-editing-review.cjs
const { app, BrowserWindow, nativeTheme } = require('electron');
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const root = fs.mkdtempSync(
  path.join(require('node:os').tmpdir(), 'hook-editing-'),
);
app.setPath('userData', path.join(root, 'profile'));
const source = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {Theme} from '@radix-ui/themes';
import '@radix-ui/themes/styles.css';
import './src/renderer/index.css';
import {HookEditingBar} from './src/components/UI/HookEditingBar';
const state={original:false,tabId:'t',sessionId:'s',name:'Donghua Focus',agent:'Codex',dirty:true,undo:true,redo:false,revision:1};
let update;
window.electron={browser:{tooltip:async()=>{}},siteDeveloper:{onEditing(fn){update=fn;return ()=>{}},editing:async(id,action)=>{
 if(!id)return [state];
 if(action==='capture')throw Error('Open this hook’s panel before capturing it.');
 update([{...state,original:action==='original',picking:action==='pick'}])
}}};
const root=createRoot(document.getElementById('root'));
window.paint=(theme,pending,prepared=false)=>{root.render(<Theme appearance={theme} accentColor="teal">
<main style={{padding:8,background:'var(--color-background)',height:'100vh','--shell':'var(--gray-3)','--panel-radius':'10px'}}><HookEditingBar tabId="t"/></main></Theme>);
 if(update)update([{...state,busy:pending,prepared,dirty:!prepared}])};
`;
require('esbuild').buildSync({
  stdin: { contents: source, loader: 'tsx', resolveDir: process.cwd() },
  bundle: true,
  platform: 'browser',
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  outfile: path.join(root, 'fixture.js'),
});
fs.writeFileSync(
  path.join(root, 'index.html'),
  '<link rel="stylesheet" href="fixture.css"><style>:root{--kudium-primary:#65d6c1;--kudium-primary-contrast:#102b29}</style><div id="root"></div><script src="fixture.js"></script>',
);
app
  .whenReady()
  .then(async () => {
    const win = new BrowserWindow({
      width: 780,
      height: 220,
      show: true,
      useContentSize: true,
    });
    const wc = win.webContents,
      run = (js) => wc.executeJavaScript(js),
      pause = () => new Promise((r) => setTimeout(r, 180));
    wc.on('console-message', (e) => {
      if (e.level === 'error') console.error(e.message);
    });
    await win.loadFile(path.join(root, 'index.html'));
    console.log(root);
    wc.debugger.attach();
    await wc.debugger.sendCommand('Emulation.setFocusEmulationEnabled', {
      enabled: true,
    });
    for (const theme of ['light', 'dark'])
      for (const width of [780, 340]) {
        nativeTheme.themeSource = theme;
        win.setContentSize(width, 220);
        await run('paint("' + theme + '",false)');
        await pause();
        const point = await run(
          `(()=>{const el=document.querySelector('.hook-compare button');const r=el.getBoundingClientRect();return {x:Math.round(r.x+10),y:Math.round(r.y+6)}})()`,
        );
        wc.sendInputEvent({ type: 'mouseMove', ...point });
        wc.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' });
        wc.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
        await pause();
        const shot = async (suffix) =>
          fs.writeFileSync(
            path.join(root, theme + width + suffix + '.png'),
            (await wc.capturePage()).toPNG(),
          );
        await shot('');
        assert(
          await run(
            "Array.from(document.querySelectorAll('button')).every(b=>b.getBoundingClientRect().right<=innerWidth)",
          ),
        );
        await run("document.querySelector('.hook-compare button').click()");
        await pause();
        assert(
          await run(
            "document.querySelector('.hook-compare button').getAttribute('aria-pressed')==='true'",
          ),
        );
        await run(
          'document.querySelector(\'[aria-label="Capture page"]\').click()',
        );
        await pause();
        await shot('error');
        await run("document.querySelector('.hook-compare button').click()");
        await run('paint("' + theme + '",true)');
        await pause();
        await shot('busy');
        assert(
          await run("document.querySelector('.hook-compare button').disabled"),
        );
        await run('paint("' + theme + '",false,true)');
        await pause();
        await run("document.querySelector('.hook-primary').focus()");
        await pause();
        assert.notEqual(
          await run(
            "getComputedStyle(document.querySelector('.hook-primary')).boxShadow",
          ),
          'none',
        );
        await shot('publish');
        assert(
          await run(
            "document.querySelector('.hook-primary').matches(':focus-visible')",
          ),
        );
        assert(
          await run(
            "document.querySelector('.hook-primary').getBoundingClientRect().top-document.querySelector('.hook-compare').getBoundingClientRect().top<6",
          ),
        );
      }
    wc.debugger.detach();
    const media = { exports: {} };
    const bundle = require('esbuild').buildSync({
      entryPoints: ['src/main/hookSessionMedia.ts'],
      platform: 'node',
      bundle: true,
      write: false,
      external: ['electron', './hookPanels'],
    });
    new Function('module', 'exports', 'require', bundle.outputFiles[0].text)(
      media,
      media.exports,
      (id) => (id === './hookPanels' ? {} : require(id)),
    );
    const frame = await wc.capturePage();
    const image = media.exports.compose([frame, frame], {
      redact: [{ x: 360, y: 0, width: 20, height: 20 }],
      crop: { x: 361, y: 1, width: 12, height: 12 },
    });
    assert.equal(image.width, 12);
    assert.deepEqual(
      [
        ...require('electron')
          .nativeImage.createFromBuffer(image.png)
          .toBitmap()
          .subarray(0, 4),
      ],
      [30, 30, 30, 255],
    );
    await run(
      `document.body.innerHTML='<button id="target" style="width:120px;height:80px" onclick="window.clicked=true">Test</button>'`,
    );
    const picked = new Promise((resolve) =>
      media.exports.pickElement(wc, resolve),
    );
    await pause();
    for (const type of ['mouseDown', 'mouseUp'])
      wc.sendInputEvent({ type, x: 36, y: 28, button: 'left', clickCount: 1 });
    assert.equal(
      await Promise.race([picked, new Promise((r) => setTimeout(r, 1500))]),
      '#target',
    );
    assert.equal(await run('!!window.clicked'), false);
    win.destroy();
    app.exit(0);
  })
  .catch((e) => {
    console.error(e);
    app.exit(1);
  });
