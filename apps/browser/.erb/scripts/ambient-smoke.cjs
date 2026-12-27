const { app, BrowserWindow, WebContentsView, ipcMain } = require('electron');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  assert = require('node:assert/strict'),
  esbuild = require('esbuild');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-ambient-'));
app.setPath('userData', temp);
const root = process.cwd(),
  sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const server = require('node:http').createServer((_req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end(`<body style="margin:0;background:black"><video muted autoplay playsinline style="width:100%;height:100vh"></video><script>
  const c=document.createElement('canvas');c.width=1920;c.height=1080;
  const g=c.getContext('2d'),v=document.querySelector('video');
  let frames=0;
  function paint(){frames++;g.fillStyle='#ff0000';g.fillRect(0,0,640,1080);g.fillStyle='rgb('+Math.round(127+120*Math.sin(frames/17))+',255,0)';g.fillRect(640,0,640,1080);g.fillStyle='#0000ff';g.fillRect(1280,0,640,1080);requestAnimationFrame(paint)}paint();
  v.srcObject=c.captureStream(30);
  </script>`);
});
app
  .whenReady()
  .then(async () => {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const entry = path.join(temp, 'native.js');
    esbuild.buildSync({
      stdin: {
        contents:
          "export * from './src/main/ambient'; export * from './src/main/siteDeveloperPreloadSource';",
        resolveDir: root,
      },
      platform: 'node',
      bundle: true,
      external: ['electron'],
      outfile: entry,
    });
    const { followAmbient, developerPreloadSource } = require(entry);
    const preload = path.join(temp, 'page.cjs');
    fs.writeFileSync(
      preload,
      developerPreloadSource.replace(
        /(slow = performance.now\(\) - start > 5)/,
        "ipc.send('fixture-time',performance.now()-start); $1",
      ),
    );
    const chrome = path.join(temp, 'chrome.cjs');
    fs.writeFileSync(
      chrome,
      `const {ipcRenderer,contextBridge}=require('electron'); contextBridge.exposeInMainWorld('electron',{appTheme:{onAmbient:fn=>{ipcRenderer.on('ambient-palette',(_e,v)=>fn(v)); return ()=>{};}}});`,
    );
    for (const name of [
      'page-translation',
      'personal-data-autofill-popup-position',
      'personal-data-autofill-position',
      'personal-data-autofill-enabled',
      'personal-data-autofill-focus',
    ])
      ipcMain.handle(name, () => false);
    ipcMain.on('site-developer-config', (e) => {
      e.returnValue = {
        token: 'fixture',
        before: '',
        css: '',
        enabled: true,
        after:
          'context.ambient.onChange(s=>{document.title=s?JSON.stringify(s):"idle"})',
      };
    });
    const ui = path.join(temp, 'ui.js');
    esbuild.buildSync({
      stdin: {
        resolveDir: root,
        loader: 'tsx',
        contents: `
  import {useState} from 'react';import{createRoot}from'react-dom/client';import {Theme} from '@radix-ui/themes';
  import '@radix-ui/themes/styles.css';import './src/renderer/index.css';
  import {SpaceSettingsForm} from './src/components/UI/SpaceSettingsForm';
  import {AmbientLight} from './src/components/UI/AmbientLight';
  function Fixture(){const [value,set]=useState({name:'Studio',color:'iris'});
  const [mode,change]=useState('light');window.mode=change;
  return <Theme appearance={mode}><div className="workspace space-iris" style={{'--sidebar-width':'260px'}}>{value.ambient&&<AmbientLight settings={value.ambient}/>}<div className="space-settings-dialog" style={{width:'min(420px, 100%)',background:'var(--color-panel-solid)',margin:'auto',zIndex:15,maxHeight:'100vh',overflow:'auto'}}><SpaceSettingsForm value={value} creating={false} onChange={p=>set(v=>({...v,...p}))} onSave={()=>{}} onCancel={()=>{}}/></div></div></Theme>}
  createRoot(document.getElementById('root')).render(<Fixture/>);`,
      },
      bundle: true,
      jsx: 'automatic',
      outfile: ui,
    });
    fs.writeFileSync(
      path.join(temp, 'ui.html'),
      '<link href="ui.css" rel="stylesheet"><div id="root"></div><script src="ui.js"></script>',
    );
    const owner = new BrowserWindow({
      width: 520,
      height: 840,
      webPreferences: { preload: chrome },
    });
    const run = (s) => owner.webContents.executeJavaScript(s);
    await owner.loadFile(path.join(temp, 'ui.html'));
    await sleep(250);
    await run(
      "document.querySelector('.workspace-theme-customize summary').click()",
    );
    await run(
      "Array.from(document.querySelectorAll('label')).find(l=>l.textContent==='3D ambient').click()",
    );
    await sleep(350);
    for (const [w, mode] of [
      [520, 'light'],
      [340, 'dark'],
      [340, 'light'],
      [520, 'dark'],
    ]) {
      owner.setContentSize(w, 840);
      await run('mode("' + mode + '")');
      await sleep(160);
      const target = await run(`(() => {
        const slider = document.querySelector('[role=slider]');
        slider.focus();
        const rect = document.querySelector('.ambient-options button').getBoundingClientRect();
        return {x:Math.round(rect.x+5),y:Math.round(rect.y+5)};
      })()`);
      owner.webContents.sendInputEvent({type:'mouseMove',...target});
      owner.webContents.sendInputEvent({type:'keyDown',keyCode:'Right'});
      owner.webContents.sendInputEvent({type:'keyUp',keyCode:'Right'});
      await sleep(130);
      assert.equal(await run("document.activeElement.getAttribute('aria-label')"),'Ambient intensity');
      assert.equal(await run("document.querySelector('output').innerText"),'65%');
      assert(
        await run(
          "document.querySelector('.ambient-options').scrollWidth<=document.querySelector('.ambient-options').clientWidth+1",
        ),
      );
      fs.writeFileSync(
        path.join(temp, mode + w + '.png'),
        (await owner.webContents.capturePage()).resize({ width: w }).toPNG(),
      );
      owner.webContents.sendInputEvent({type:'keyDown',keyCode:'Left'});
      owner.webContents.sendInputEvent({type:'keyUp',keyCode:'Left'});
      await sleep(70);
    }
    await run(
      'document.querySelector(\'[aria-label="About 3D ambient"]\').click()',
    );
    await sleep(300);
    assert(await run("document.body.innerText.includes('Private windows')"));
    fs.writeFileSync(
      path.join(temp, 'hint.png'),
      (await owner.webContents.capturePage()).resize({ width: 520 }).toPNG(),
    );
    await run(
      "document.querySelector('[aria-label=\"About 3D ambient\"]').click(); document.querySelector('.space-settings-dialog').style.display='none'",
    );
    console.log('Review', temp);
    owner.setContentSize(1200, 840);
    const page = new WebContentsView({ webPreferences: { preload } });
    owner.contentView.addChildView(page);
    page.setBounds({ x: 260, y: 40, width: 932, height: 792 });
    const web = page.webContents;
    web.on('preload-error', (_e, _p, err) => console.error(err));
    let samples = 0;
    const times = [];
    web.ipc.on('fixture-time', (_e, ms) => times.push(ms));
    web.ipc.on('ambient-palette', (_e, v) => {
      if (v) samples++;
    });
    await web.loadURL('http://127.0.0.1:' + server.address().port);
    await sleep(800);
    async function measure() {
      const read = () =>
        web.executeJavaScript(
          '[performance.now(),frames,v.getVideoPlaybackQuality().totalVideoFrames,v.getVideoPlaybackQuality().droppedVideoFrames]',
        );
      const before = await read();
      await sleep(3200);
      const after = await read();
      return after.map((n, i) => n - before[i]);
    }
    console.log('ms, animation frames, video frames, dropped', await measure());
    assert.equal(samples, 0);
    followAmbient(owner, web);
    console.log('enabled', await measure(), samples, web.getTitle());
    console.log('readback times', times);
    assert(samples > 1 && samples <= 14);
    const colors = JSON.parse(web.getTitle());
    assert(
      parseInt(colors.left.slice(1, 3), 16) > 220 &&
        parseInt(colors.right.slice(-2), 16) > 220,
    );
    assert.equal(
      await run(
        "document.querySelector('.ambient-light').style.getPropertyValue('--ambient-left')",
      ),
      colors.left,
    );
    fs.writeFileSync(
      path.join(temp, 'video.png'),
      (await owner.webContents.capturePage()).resize({ width: 720 }).toPNG(),
    );
    owner.blur();
    await sleep(350);
    assert.equal(web.getTitle(), 'idle');
    owner.focus();
    await sleep(700);
    assert.equal(JSON.parse(web.getTitle()).source, 'video');
    followAmbient(owner);
    await sleep(320);
    assert.equal(web.getTitle(), 'idle');
    const stopped = samples;
    await sleep(600);
    assert.equal(stopped, samples);
    console.log('PASS');
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
