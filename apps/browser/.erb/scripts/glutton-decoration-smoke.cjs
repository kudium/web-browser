// Real shared overlay, reviewed example, native Three.js and registry; disposable profile.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict'),
  esbuild = require('esbuild');
const root = process.cwd(),
  out = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-glutton-'));
app.setPath('userData', path.join(out, 'profile'));
const compile = (entry, name) => {
  const code = esbuild.buildSync({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    external: ['electron'],
    write: false,
    format: 'cjs',
  }).outputFiles[0].text;
  const file = path.join(out, name);
  fs.writeFileSync(file, code);
  return require(file);
};
const registry = compile('src/main/hookVisuals.ts', 'registry.cjs');
const { hookVisualExamples } = compile(
  '../../packages/hooks/visual-examples.ts',
  'examples.cjs',
);
let value;
const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
new AsyncFunction(
  'context',
  hookVisualExamples.find((e) => e.id === 'decoration-glutton').source,
)({
  decorations: {
    add: (v) => {
      value = v;
    },
  },
});
value.overlay = { idleMs: 1000, stepMs: 2000 };
value.script =
  `window.fixtureFrames=0;const fixtureRaf=window.requestAnimationFrame;window.requestAnimationFrame=callback=>fixtureRaf(time=>{fixtureFrames++;callback(time);});` +
  value.script;
value.script += `\nscene.on('overlay-changed',v=>window.fixtureOverlay=v);window.fixturePet={get mode(){return mode;},get x(){return x;},get growth(){return growth;}};`;
esbuild.buildSync({
  stdin: {
    resolveDir: root,
    loader: 'tsx',
    contents: `
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import {HookVisuals} from './src/components/UI/HookVisuals';
function App(){const [paused,setPaused]=useState(false),[group,setGroup]=useState('fixture');window.fixturePause=setPaused;window.fixtureGroup=setGroup;
return <Theme appearance="dark"><div className="workspace" style={{height:'100vh'}}><aside className="workspace-sidebar">
<nav style={{height:80,flexShrink:0}}>Atlas Studio · sample space</nav><input aria-label="Search space"/>
<div className="favorites-grid"><button>Design notes</button><button>References</button></div>
<div className="sidebar-apps" style={{flex:1}}><button id="tab" draggable>Project planning</button><input id="draft" defaultValue="Keep this draft"/><button>Research</button><button>Team resources</button></div>
<footer style={{height:64,flexShrink:0}}>Space controls</footer><HookVisuals groupId={group} paused={paused} theme={{spaceId:'fixture',primary:'#5aaca8',frame:'#243b38',contrast:'#ffffff'}}/>
</aside><main style={{flex:1,padding:32}}>Local fixture web page</main></div></Theme>};createRoot(document.getElementById('root')).render(<App/>);`,
  },
  bundle: true,
  outfile: path.join(out, 'fixture.js'),
  define: { 'process.env.NODE_ENV': '"production"' },
});
const css = fs
    .readFileSync('src/renderer/index.css', 'utf8')
    .replace(/^@import[^;]+;/, ''),
  theme = fs.readFileSync('node_modules/@radix-ui/themes/styles.css', 'utf8');
fs.writeFileSync(
  path.join(out, 'index.html'),
  `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src data:; style-src 'unsafe-inline'; script-src 'self'"><style>${theme}\n${css}\nhtml,body{margin:0}.workspace-sidebar{background:#243b38;backdrop-filter:none}.sidebar-apps{display:flex;flex-direction:column;gap:10px}.sidebar-apps button,.favorites-grid button{background:#ffffff18;border:0;border-radius:8px;color:white;padding:12px;text-align:left}.fixture-baseline .sidebar-apps>*,.fixture-baseline .favorites-grid>*{visibility:hidden}</style><div id="root"></div><script src="fixture.js"></script>`,
);
fs.writeFileSync(
  path.join(out, 'preload.cjs'),
  `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('electron',{hookVisuals:{get:()=>ipcRenderer.invoke('hook-visuals'),request:r=>ipcRenderer.invoke('hook-visuals',r),onChange:callback=>{const listener=(_event,state)=>callback(state);ipcRenderer.on('hook-visuals-changed',listener);return()=>ipcRenderer.removeListener('hook-visuals-changed',listener)}}});`,
);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
process.on('uncaughtException', (e) => {
  console.error(e);
  app.exit(1);
});
app.whenReady().then(async () => {
  let win, child, focusTimer;
  let keepFocus = true;
  try {
    win = new BrowserWindow({
      width: 850,
      height: 760,
      show: true,
      webPreferences: {
        preload: path.join(out, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    // Keep this foreground-only fixture stable when the test host briefly takes focus.
    win.on('blur', () => {
      clearTimeout(focusTimer);
      focusTimer = setTimeout(() => {
        if (keepFocus && !win.isDestroyed() && win.isVisible()) {
          app.focus({ steal: true });
          win.focus();
          win.webContents.focus();
        }
      }, 60);
    });
    const errors = [];
    win.webContents.on('console-message', (e) => {
      if (e.level === 'error') errors.push(e.message);
    });
    const evaluate = (s) => win.webContents.executeJavaScript(s);
    const until = async (check) => {
      for (let i = 0; i < 140; i++) {
        if (await (typeof check === 'string' ? evaluate(check) : check()))
          return;
        await delay(50);
      }
      console.error(
        'Fixture timeout state',
        JSON.stringify({
          ownerFocused: win.isFocused(),
          sceneVisible: child?.isVisible(),
          sceneDestroyed: child?.isDestroyed(),
          errors,
        }),
      );
      if (child && !child.isDestroyed())
        console.error(
          await child.webContents.executeJavaScript(
            'JSON.stringify({overlay:window.fixtureOverlay,canvas:window.scene?.canvas?.width})',
          ),
        );
      console.error(
        await evaluate(
          'JSON.stringify({cover:document.querySelectorAll(".decoration-cover-bite").length,focus:document.hasFocus(),active:document.activeElement?.id})',
        ),
      );
      throw Error('Timed out: ' + check);
    };
    const binding = {
      owner: win,
      source: win.webContents,
      groupId: 'fixture',
      token: 'fixture',
      hookId: 'snacker',
      authorized: () => true,
    };
    registry.registerHookVisualWindow(win);
    await win.loadFile(path.join(out, 'index.html'));
    if (!win.isFocused()) app.focus({ steal: true });
    win.focus();
    win.webContents.focus();
    await until(() => win.isFocused());
    win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
    });
    registry.setHookVisual(binding, 'decoration', value);
    await until(`!!document.querySelector('.decoration-cover')`);
    await until(() => {
      child = BrowserWindow.getAllWindows().find(
        (w) => w.getParentWindow() === win,
      );
      return child && child.isVisible();
    });
    child.webContents.on('console-message', (e) => {
      if (e.level === 'error') errors.push(e.message);
    });
    await until(() =>
      child.webContents.executeJavaScript(
        `!!window.scene && scene.canvas.width===240`,
      ),
    );
    await evaluate(
      `window.originalTab=document.getElementById('tab');window.originalDraft=document.getElementById('draft');window.originalHTML=document.querySelector('.sidebar-apps').outerHTML;void 0;`,
    );
    const restored = async () =>
      assert(
        await evaluate(
          `!document.querySelector('.decoration-cover-bite') && getComputedStyle(document.querySelector('.sidebar-apps')).opacity==='1' && getComputedStyle(document.querySelector('.sidebar-apps')).transform==='none' && document.querySelector('.sidebar-apps').outerHTML===window.originalHTML && document.getElementById('tab')===window.originalTab && document.getElementById('draft')===window.originalDraft && window.originalDraft.value==='Keep this draft'`,
        ),
        'Cover alone changes; content/draft/styles/identity stay intact: ' +
          (await evaluate(
            'JSON.stringify({cover:document.querySelectorAll(".decoration-cover-bite").length,opacity:getComputedStyle(document.querySelector(".sidebar-apps")).opacity,transform:getComputedStyle(document.querySelector(".sidebar-apps")).transform,identity:document.querySelector(".sidebar-apps").outerHTML===window.originalHTML,focus:document.hasFocus(),active:document.activeElement?.id})',
          )),
      );
    const leave = () =>
      evaluate(
        `document.activeElement?.blur();document.querySelector('.workspace-sidebar').dispatchEvent(new Event('pointerleave'));`,
      );
    const enter = async () => {
      if (!win.isFocused()) app.focus({ steal: true });
      win.focus();
      win.webContents.focus();
      await until(() => win.isFocused());
      await evaluate(
        `document.querySelector('.workspace-sidebar').dispatchEvent(new Event('pointerenter'));`,
      );
      await restored();
    };
    const bite = async () => {
      app.focus({ steal: true });
      win.focus();
      win.webContents.focus();
      await until(() => win.isFocused());
      await delay(180);
      await leave();
      let retry = Date.now();
      await until(async () => {
        if (!win.isFocused() && Date.now() - retry > 800) {
          retry = Date.now();
          app.focus({ steal: true });
          win.focus();
          win.webContents.focus();
          await delay(180);
          await leave();
        }
        return evaluate(
          "document.querySelectorAll('.decoration-cover-bite').length>=1",
        );
      });
    };
    await bite();
    await until(() =>
      child.webContents.executeJavaScript(
        `fixtureOverlay?.step===1 && fixtureOverlay.progress>0 && fixtureOverlay.progress<1`,
      ),
    );
    assert(
      await evaluate(
        `document.querySelector('.sidebar-apps').outerHTML===window.originalHTML && !document.querySelector('[data-glutton-food]')`,
      ),
    );
    await delay(1650);
    fs.writeFileSync(
      path.join(out, 'one-bite.png'),
      (await win.capturePage()).toPNG(),
    );
    fs.writeFileSync(
      path.join(out, 'cookie-cat.png'),
      (await child.capturePage()).toPNG(),
    );
    await until(
      `document.querySelectorAll('.decoration-cover-bite').length>=2`,
    );
    await child.webContents.executeJavaScript(
      'window.fixtureRandom=Math.random;Math.random=()=>0.2;void 0;',
    );
    await enter();
    await until(() =>
      child.webContents.executeJavaScript(
        `fixtureOverlay?.attention===true && fixtureOverlay.progress===0 && fixturePet.mode==='innocent'`,
      ),
    );
    await delay(450);
    fs.writeFileSync(
      path.join(out, 'innocent.png'),
      (await child.capturePage()).toPNG(),
    );
    // Native scene finishes a brief reaction, then sleeps until a random idle action.
    await delay(2400);
    const restingFrames =
      await child.webContents.executeJavaScript('fixtureFrames');
    await delay(300);
    assert.equal(
      await child.webContents.executeJavaScript('fixtureFrames'),
      restingFrames,
      'Sample must stop scheduling frames between reactions',
    );
    assert(
      await child.webContents.executeJavaScript(
        `typeof require==='undefined' && typeof window.electron==='undefined'`,
      ),
    );
    await child.webContents.executeJavaScript('Math.random=()=>0.75;void 0;');
    await bite();
    if (!win.isFocused()) app.focus({ steal: true });
    win.focus();
    win.webContents.focus();
    await until(() => win.isFocused());
    await evaluate(`document.getElementById('tab').focus();`);
    await restored();
    await until(() =>
      child.webContents.executeJavaScript("fixturePet.mode==='sorry'"),
    );
    await delay(450);
    fs.writeFileSync(
      path.join(out, 'sorry.png'),
      (await child.capturePage()).toPNG(),
    );
    await child.webContents.executeJavaScript(
      'Math.random=fixtureRandom;void 0;',
    );
    await bite();
    await evaluate(`window.dispatchEvent(new Event('dragstart'));`);
    await restored();
    await evaluate(`window.dispatchEvent(new Event('dragend'));`);
    await bite();
    await evaluate(
      `document.querySelector('.sidebar-apps').dispatchEvent(new Event('scroll'));`,
    );
    await restored();
    await bite();
    win.setSize(900, 800);
    await until(`!document.querySelector('.decoration-cover-bite')`);
    await restored();
    await bite();
    await evaluate(`window.fixturePause(true);`);
    await until(
      `document.querySelector('.hook-decoration-stage').hidden && !document.querySelector('.decoration-cover-bite')`,
    );
    await restored();
    await evaluate(`window.fixturePause(false);`);
    await until(() =>
      child.webContents.executeJavaScript(
        'fixtureOverlay?.attention===true && fixtureOverlay.progress===0',
      ),
    );
    await delay(100);
    await bite();
    await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await until(`!document.querySelector('.decoration-cover-bite')`);
    await restored();
    await leave();
    await delay(1200);
    await restored();
    await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
    });
    await delay(100);
    // Exact background alignment: compare cover pixels to a content-free fixture baseline.
    for (const background of [
      '#f0efee',
      'linear-gradient(135deg,#243b38,#517c6a) #243b38',
      'url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==") #243b38',
    ]) {
      await enter();
      await evaluate(
        `document.querySelector('.workspace-sidebar').style.background=${JSON.stringify(background)};document.body.classList.add('fixture-baseline');`,
      );
      await delay(100);
      const baseline = await win.capturePage();
      await evaluate(`document.body.classList.remove('fixture-baseline');`);
      await bite();
      await delay(1700);
      const points = await evaluate(
        `[...document.querySelectorAll('.decoration-cover-bite')].slice(0,1).map(n=>{const b=n.getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})`,
      );
      const shot = await win.capturePage(),
        size = shot.getSize(),
        [width, height] = win.getContentSize(),
        a = baseline.toBitmap(),
        b = shot.toBitmap();
      for (const p of points) {
        const x = Math.floor((p.x * size.width) / width),
          y = Math.floor((p.y * size.height) / height),
          offset = (y * size.width + x) * 4;
        for (let c = 0; c < 3; c++)
          assert(
            Math.abs(a[offset + c] - b[offset + c]) <= 2,
            'Cover must match solid/gradient/image paint at the same coordinates',
          );
      }
    }
    await enter();
    await evaluate(
      `document.querySelector('.workspace-sidebar').style.backdropFilter='blur(10px)';document.querySelector('.workspace-sidebar').style.background='rgba(30,40,50,.4)';`,
    );
    await leave();
    await delay(1400);
    await restored();
    await enter();
    await evaluate(
      `document.querySelector('.workspace-sidebar').style.backdropFilter='none';document.querySelector('.workspace-sidebar').style.background='#243b38';`,
    );
    await enter();
    for (const behavior of ['walk', 'scratch', 'stretch', 'nap', 'chase']) {
      await child.webContents.executeJavaScript(
        'play(' + JSON.stringify(behavior) + ',900);',
      );
      await delay(420);
      assert.equal(
        await child.webContents.executeJavaScript('fixturePet.mode'),
        behavior,
      );
      fs.writeFileSync(
        path.join(out, behavior + '.png'),
        (await child.capturePage()).toPNG(),
      );
      await delay(600);
    }
    await bite();
    await evaluate(`window.fixtureGroup('other');`);
    await until(`!document.querySelector('.decoration-cover')`);
    await restored();
    await evaluate(`window.fixtureGroup('fixture');`);
    await until(`!!document.querySelector('.decoration-cover')`);
    await delay(100);
    await bite();
    registry.removeHookVisuals(win.webContents);
    await until(`!document.querySelector('.decoration-cover')`);
    await restored();
    await until(() => BrowserWindow.getAllWindows().length === 1);
    assert.deepEqual(errors, []);
    console.log(
      'PASS gradual overlay + actual Three.js example: content untouched; safe progress; pointer/keyboard/drag/scroll/resize/pause/motion/group/removal; solid/gradient/image pixel alignment and blur fallback. ' +
        out,
    );
    keepFocus = false;
    clearTimeout(focusTimer);
    win.destroy();
    app.quit();
  } catch (e) {
    keepFocus = false;
    clearTimeout(focusTimer);
    console.error(e);
    if (win && !win.isDestroyed()) win.destroy();
    app.exit(1);
  }
});
