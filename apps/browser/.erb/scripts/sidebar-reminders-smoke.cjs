// Review production reminders and spacing with disposable data.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-reminders-'));
const evidence = path.resolve('release', `local-reminders-${Date.now()}`);
app.setPath('userData', path.join(temporary, 'profile'));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app
  .whenReady()
  .then(async () => {
    await require('esbuild').build({
      stdin: {
        resolveDir: process.cwd(),
        loader: 'tsx',
        contents: `
 import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
 import {AppUpdateBanner} from './src/components/UI/AppUpdateBanner';import {BrowserRecommendations} from './src/components/UI/BrowserRecommendations';import {SuggestionsWidget} from './src/components/UI/SuggestionsWidget';import './src/renderer/index.css';
 window.operations=[];
 function Fixture(){const [expanded,setExpanded]=React.useState(true);window.collapse=()=>setExpanded(false);return <Theme appearance={window.appearance}><main className="workspace"><aside className="workspace-sidebar" style={{width:window.sidebarWidth,maxWidth:'none'}}><header className="sidebar-navigation"><button type="button" id="focus-start">Kudium</button></header><div className="sidebar-pager"/><AppUpdateBanner onWhatsNew={()=>true}/><SuggestionsWidget expanded={expanded} onHide={()=>setExpanded(false)}><BrowserRecommendations onMarketplace={()=>true}/></SuggestionsWidget><footer className="sidebar-bottom">Spaces</footer></aside></main></Theme>}
 createRoot(document.getElementById('root')).render(<Fixture/>);`,
      },
      bundle: true,
      outfile: path.join(temporary, 'renderer.js'),
      jsx: 'automatic',
      define: { 'process.env.NODE_ENV': '"production"' },
      plugins: [
        {
          name: 'fixture',
          setup(build) {
            build.onLoad({ filter: /browser\/client\.ts$/ }, () => ({
              loader: 'js',
              contents: `export const browser={nativeMenu:async()=>undefined,preferences:async()=>({}),onAppUpdates:f=>{window.pushUpdate=f;return()=>{};},appUpdates:async action=>{if(action!=='get'){window.operations.push(action);throw Error('offline');}return {status:'available',currentVersion:'1.0.1',version:'1.0.2'};}};`,
            }));
            build.onLoad({ filter: /AccountSyncSuggestion\.tsx$/ }, () => ({
              loader: 'js',
              contents: 'export const useSyncSuggestionEligibility=()=>true;',
            }));
          },
        },
      ],
    });
    fs.mkdirSync(evidence, { recursive: true });
    const win = new BrowserWindow({
      show: true,
      webPreferences: { sandbox: true, backgroundThrottling: false },
    });
    const run = (source) => win.webContents.executeJavaScript(source);
    win.webContents.debugger.attach('1.3');
    const tab = async () => {
      for (const type of ['keyDown', 'keyUp'])
        await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', {
          type,
          key: 'Tab',
          code: 'Tab',
          windowsVirtualKeyCode: 9,
        });
      await pause(30);
    };
    const until = async (source) => {
      for (let n = 0; n < 100; n++) {
        if (await run(source)) return;
        await pause(20);
      }
      throw Error('Timed out: ' + source);
    };
    const capture = async (name) => {
      await pause(80);
      fs.writeFileSync(
        path.join(evidence, name + '.png'),
        (await win.webContents.capturePage()).toPNG(),
      );
    };
    const metrics = () =>
      run(
        `(()=>{const row=document.querySelector('.app-update-reminder'),copy=document.querySelector('.app-update-copy'),dismiss=document.querySelector('.app-update-dismiss'),card=document.querySelector('.recommendation-card'),r=row.getBoundingClientRect(),c=copy.getBoundingClientRect(),d=dismiss?.getBoundingClientRect(),b=card.getBoundingClientRect();return{bounds:[r.left,r.right,b.left,b.right],gap:b.top-r.bottom,aligned:Math.abs(b.left-r.left)<1&&Math.abs(b.right-r.right)<1,opacity:dismiss&&getComputedStyle(dismiss).opacity,copy:[c.x,c.width],fits:!d||(d.left>=r.left&&d.right<=r.right),overflow:document.documentElement.scrollWidth>innerWidth,buttonBackground:getComputedStyle(document.querySelector('.app-update-button')).backgroundColor};})()`,
      );
    try {
      for (const width of [360, 240])
        for (const appearance of ['light', 'dark']) {
          win.setContentSize(width + 400, 500);
          fs.writeFileSync(
            path.join(temporary, 'index.html'),
            `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="renderer.css"><div id="root"></div><script>window.sidebarWidth=${width};window.appearance=${JSON.stringify(appearance)}</script><script src="renderer.js"></script>`,
          );
          await win.loadFile(path.join(temporary, 'index.html'));
          await run('localStorage.clear();undefined');
          await win.loadFile(path.join(temporary, 'index.html'));
          app.focus({ steal: true });
          win.focus();
          win.webContents.focus();
          await until(
            '!!document.querySelector(".app-update-reminder")&&!!document.querySelector(".suggestions-widget[data-open=true]")',
          );
          await pause(300);
          for (const status of [
            'available',
            'idle',
            'downloading',
            'ready',
            'restarting',
          ]) {
            await run(
              `window.pushUpdate({status:${JSON.stringify(status)},currentVersion:'1.0.1',version:'1.0.2',progress:42});undefined`,
            );
            await pause(80);
            win.webContents.sendInputEvent({
              type: 'mouseMove',
              x: width + 50,
              y: 20,
            });
            await pause(150);
            const before = await metrics();
            assert(
              before.gap >= 4 && before.gap <= 12,
              'Notice/card gap: ' + before.gap,
            );
            assert(before.aligned, 'Aligned edges: ' + JSON.stringify(before));
            assert(!before.overflow && before.fits);
            if (status === 'restarting') {
              assert.equal(before.opacity, null);
              await capture(`${width}-${appearance}-${status}`);
              continue;
            }
            assert.equal(before.opacity, '0');
            await capture(`${width}-${appearance}-${status}-normal`);
            const point = await run(
              `(()=>{const r=document.querySelector('.app-update-button').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`,
            );
            win.webContents.sendInputEvent({ type: 'mouseMove', ...point });
            await pause(150);
            const hover = await metrics();
            assert.equal(hover.opacity, '1');
            assert.deepEqual(hover.copy, before.copy);
            assert.equal(hover.buttonBackground, 'rgba(0, 0, 0, 0)');
            await capture(`${width}-${appearance}-${status}-hover`);
            await run(
              'document.querySelector("#focus-start").focus();undefined',
            );
            await tab();
            if (
              await run('document.activeElement.matches(".app-update-button")')
            ) {
              await tab();
            }
            await until(
              'document.activeElement.matches(".app-update-dismiss:focus-visible")',
            );
            assert.equal((await metrics()).opacity, '1');
            await capture(`${width}-${appearance}-${status}-focus`);
            await run('document.activeElement.blur();undefined');
          }
          await run(
            "window.pushUpdate({status:'available',currentVersion:'1.0.1',version:'1.0.2'});undefined",
          );
          await pause(50);
          await run(
            'document.querySelector(".app-update-button").click();undefined',
          );
          await until('!!document.querySelector(".app-update-error")');
          await capture(`${width}-${appearance}-error`);
          await run(
            'document.querySelector(".app-update-dismiss").click();undefined',
          );
          await until('!document.querySelector(".app-update-banner")');
          assert.deepEqual(await run('window.operations'), ['download']);
          await run(
            "window.pushUpdate({status:'idle',currentVersion:'1.0.1'});undefined",
          );
          await until('!!document.querySelector(".app-update-dismiss")');
          await run(
            'document.querySelector(".app-update-dismiss").click();undefined',
          );
          await until('!document.querySelector(".app-update-banner")');
          await run('window.collapse();undefined');
          await pause(300);
          assert.equal(
            await run(
              'document.querySelector(".suggestions-widget").getBoundingClientRect().height',
            ),
            0,
          );
        }
      console.log(
        'PASS: spacing, hover/focus, no reflow, update states, errors and dismissals at 360/240px in light/dark. Evidence: ' +
          evidence,
      );
    } finally {
      win.destroy();
      app.quit();
    }
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
app.once('will-quit', () =>
  fs.rmSync(temporary, { recursive: true, force: true }),
);
