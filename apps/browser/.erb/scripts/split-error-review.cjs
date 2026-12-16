const { app, BrowserWindow } = require('electron');
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  assert = require('assert');
const project = path.resolve(__dirname, '../..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-split-error-'));
app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
fs.writeFileSync(
  path.join(root, 'entry.tsx'),
  `
import React from 'react';
import { createRoot } from 'react-dom/client';
import { Theme } from '@radix-ui/themes';
import '${project}/src/renderer/index.css';
import { PageStatus } from '${project}/src/components/UI/PageStatus';
const query = new URLSearchParams(location.search);
const status = <PageStatus state={{error:'ERR_CONNECTION_REFUSED',errorCode:-102,canGoBack:true} as any} url="http://127.0.0.1:61131" retry={()=>{window.retries=(window.retries||0)+1}} back={()=>{}}/>;
window.retries=0;
createRoot(document.getElementById('root')).render(<Theme appearance={query.get('theme') as any}>
<div className="browser-viewport" style={{position:'absolute',inset:0}}>
{query.has('split') ? <>{(['left','right'] as const).map((side)=><div key={side} className="page-panel" style={{left:side==='left'?0:'50%',width:'50%'}}>{status}</div>)}</> : status}
{query.has('drag') && <div className="split-drop-targets"><div className="panel-drop-preview" style={{left:'50%',top:0,width:'50%',height:'100%'}}/></div>}
</div></Theme>);
`
);
fs.writeFileSync(
  path.join(root, 'index.html'),
  '<html><head><link rel="stylesheet" href="preview.css"></head><body><div id="root"></div><script src="preview.js"></script></body></html>'
);
app.whenReady().then(async () => {
  try {
    await require(project + '/node_modules/esbuild').build({
      entryPoints: [path.join(root, 'entry.tsx')],
      bundle: true,
      outfile: path.join(root, 'preview.js'),
      platform: 'browser',
      jsx: 'automatic',
      nodePaths: [project + '/node_modules'],
    });
    let checks = 0;
    for (const theme of ['light', 'dark'])
      for (const width of [480, 840])
        for (const mode of ['drag', 'split']) {
          const win = new BrowserWindow({
            width,
            height: 650,
            useContentSize: true,
            show: false,
            webPreferences: { contextIsolation: false },
          });
          await win.loadFile(path.join(root, 'index.html'), {
            query: { theme, [mode]: '1' },
          });
          await new Promise((resolve) => setTimeout(resolve, 180));
          const run = (code) => win.webContents.executeJavaScript(code);
          if (mode === 'drag') {
            // The error stays readable while a landing area is drawn above it.
            assert(
              await run(
                `getComputedStyle(document.querySelector('.terminal-status-error')).visibility==='visible'`
              ),
              'Error disappears during a drag'
            );
            assert(
              await run(
                `(()=>{const p=document.querySelector('.panel-drop-preview'),r=p.getBoundingClientRect();return r.width>0&&r.height>0&&getComputedStyle(p).pointerEvents==='none'})()`
              ),
              'Landing area is missing or takes the pointer'
            );
          } else {
            assert(
              await run(`Array.from(document.querySelectorAll('.page-panel')).every(p=>{
          const r=p.getBoundingClientRect();return Array.from(p.querySelectorAll('h1,button,summary')).every(e=>{const b=e.getBoundingClientRect();return b.left>=r.left&&b.right<=r.right});
        })`),
              'Error content escapes its split pane'
            );
            assert(
              await run(
                `Array.from(document.querySelectorAll('.terminal-status-actions button')).every(b=>{const r=b.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===b})`
              ),
              'Recovery controls do not receive pointer input'
            );
            await run(
              `document.querySelector('.terminal-status-actions button').click()`
            );
            assert(await run(`window.retries===1`), 'Retry action failed');
          }
          fs.writeFileSync(
            path.join(root, `${theme}-${width}-${mode}.png`),
            (await win.webContents.capturePage()).toPNG()
          );
          checks++;
          win.destroy();
        }
    console.log(JSON.stringify({ checks, screenshots: root }));
    app.quit();
  } catch (error) {
    console.error(error);
    app.exit(1);
  }
});
