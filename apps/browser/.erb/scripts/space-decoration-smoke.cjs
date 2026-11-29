// Actual shared canvas example, native registry and React host. Disposable profile.
const { app, BrowserWindow, WebContentsView, ipcMain } = require('electron');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict'),
  esbuild = require('esbuild');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-space-decoration-'));
app.setPath('userData', path.join(dir, 'profile'));
function compile(entry, name) {
  const file = path.join(dir, name);
  fs.writeFileSync(
    file,
    esbuild.buildSync({
      entryPoints: [entry],
      bundle: true,
      platform: 'node',
      external: ['electron'],
      write: false,
      format: 'cjs',
    }).outputFiles[0].text,
  );
  return require(file);
}
const registry = compile('src/main/hookVisuals.ts', 'registry.cjs');
const { hookVisualExamples } = compile(
  '../../packages/hooks/visual-examples.ts',
  'examples.cjs',
);
let scene;
new (Object.getPrototypeOf(async () => {}).constructor)(
  'context',
  hookVisualExamples.find((e) => e.id === 'decoration-space').source,
)({
  decorations: {
    add: (v) => {
      scene = v;
    },
  },
});
scene.surface.idleMs = 1000;
scene.script += ';window.fixtureReady=true;';
esbuild.buildSync({
  stdin: {
    resolveDir: process.cwd(),
    loader: 'tsx',
    contents: `
import React from 'react';import{createRoot}from'react-dom/client';import{Theme}from'@radix-ui/themes';import{HookVisuals}from'./src/components/UI/HookVisuals';
createRoot(document.getElementById('root')).render(<Theme appearance="dark"><div className="workspace" style={{height:'100vh'}}><aside className="workspace-sidebar"><nav style={{height:100,flexShrink:0}}>Atlas Studio</nav><div className="sidebar-page" data-sidebar-page="fixture" style={{flex:1,minHeight:0}}><div className="favorites-grid"><button>Favorite</button></div><input aria-label="Search space"/><div className="sidebar-apps" style={{flex:1}}><button id="tab">Research</button><input id="draft" defaultValue="Unchanged draft"/><button>Planning</button></div></div><footer style={{height:64,flexShrink:0}}>Space controls</footer><HookVisuals groupId="fixture" paused={false} theme={{spaceId:'fixture',primary:'#5aaca8',frame:'#243b38',contrast:'#fff'}}/></aside><main style={{flex:1}}>Local webpage</main></div></Theme>);`,
  },
  bundle: true,
  outfile: path.join(dir, 'fixture.js'),
  define: { 'process.env.NODE_ENV': '"production"' },
});
const css = fs
    .readFileSync('src/renderer/index.css', 'utf8')
    .replace(/^@import[^;]+;/, ''),
  theme = fs.readFileSync('node_modules/@radix-ui/themes/styles.css', 'utf8');
fs.writeFileSync(
  path.join(dir, 'index.html'),
  `<meta http-equiv="Content-Security-Policy" content="default-src 'self';style-src 'unsafe-inline';script-src 'self';img-src data:"><style>${theme}\n${css}\nhtml,body{margin:0}.sidebar-apps{display:flex;flex-direction:column;gap:10px}.sidebar-apps>*{padding:12px}.workspace-sidebar{background:#243b38}</style><div id="root"></div><script src="fixture.js"></script>`,
);
fs.writeFileSync(
  path.join(dir, 'preload.cjs'),
  `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('electron',{hookVisuals:{get:()=>ipcRenderer.invoke('hook-visuals'),request:r=>ipcRenderer.invoke('hook-visuals',r),onChange:callback=>{const listener=(_e,v)=>callback(v);ipcRenderer.on('hook-visuals-changed',listener);return()=>ipcRenderer.removeListener('hook-visuals-changed',listener)}}});`,
);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
process.on('uncaughtException', (e) => {
  console.error(e);
  app.exit(1);
});
app.whenReady().then(async () => {
  let owner,
    source,
    child,
    focusTimer,
    keepFocus = true;
  try {
    if (process.platform === 'darwin') {
      app.setActivationPolicy('regular');
      await app.dock.show();
    }
    owner = new BrowserWindow({
      width: 1000,
      height: 900,
      show: true,
      webPreferences: {
        preload: path.join(dir, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    owner.on('blur', () => {
      clearTimeout(focusTimer);
      focusTimer = setTimeout(() => {
        if (keepFocus && !owner.isDestroyed() && owner.isVisible()) {
          app.focus({ steal: true });
          owner.focus();
          owner.webContents.focus();
        }
      }, 60);
    });
    source = new BrowserWindow({ show: false });
    const evaluate = (s) => owner.webContents.executeJavaScript(s),
      until = async (f) => {
        for (let i = 0; i < 160; i++) {
          if (await f()) return;
          await delay(50);
        }
        throw Error('Timed out');
      };
    registry.registerHookVisualWindow(owner);
    await owner.loadFile(path.join(dir, 'index.html'));
    app.focus({ steal: true });
    owner.focus();
    await until(() => evaluate("!!document.querySelector('.sidebar-apps')"));
    await evaluate(
      "window.original=document.querySelector('.sidebar-apps').outerHTML;window.originalTab=document.getElementById('tab');void 0",
    );
    registry.setHookVisual(
      {
        owner,
        source: source.webContents,
        groupId: 'fixture',
        token: 'fixture',
        hookId: 'garden',
        authorized: () => true,
      },
      'decoration',
      scene,
    );
    // Reproduce native-page focus after a real sidebar button was focused.
    const page = new WebContentsView({
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    owner.contentView.addChildView(page);
    page.setBounds({ x: 600, y: 100, width: 300, height: 600 });
    await page.webContents.loadURL(
      'data:text/html,<button>Local native page</button>',
    );
    app.focus({ steal: true });
    owner.focus();
    await evaluate("document.getElementById('tab').focus();void 0");
    owner.webContents.sendInputEvent({ type: 'mouseMove', x: 800, y: 500 });
    page.webContents.focus();
    await until(() => {
      child = BrowserWindow.getAllWindows().find(
        (w) => w.getParentWindow() === owner,
      );
      return child?.isVisible();
    });
    await until(() =>
      child.webContents.executeJavaScript('window.fixtureReady===true'),
    );
    const viewport = await evaluate(
      "(()=>{const b=document.querySelector('.sidebar-page').getBoundingClientRect(),s=document.querySelector('.workspace-sidebar').getBoundingClientRect();return{left:Math.max(b.left,s.left),top:Math.max(b.top,s.top),right:Math.min(b.right,s.right),bottom:Math.min(b.bottom,s.bottom)}})()",
    );
    const bounds = child.getBounds(),
      base = owner.getContentBounds();
    assert(bounds.height > 256, 'Content viewport exceeds character size');
    assert(
      bounds.x >= base.x + viewport.left &&
        bounds.y >= base.y + viewport.top &&
        bounds.x + bounds.width <= base.x + viewport.right + 1 &&
        bounds.y + bounds.height <= base.y + viewport.bottom + 1,
    );
    assert.deepEqual(
      await child.webContents.executeJavaScript(
        '[scene.canvas.width,scene.canvas.height,typeof scene.restore,typeof window.electron,typeof require]',
      ),
      [320, 768, 'function', 'undefined', 'undefined'],
    );
    // Full coverage includes favorites and search, excluding browser chrome/footer.
    assert(
      await evaluate(
        `(()=>{const p=document.querySelector('.sidebar-page').getBoundingClientRect(),f=document.querySelector('.favorites-grid').getBoundingClientRect(),q=document.querySelector('[aria-label="Search space"]').getBoundingClientRect();return p.top<=f.top&&p.top<=q.top&&p.bottom>=q.bottom})()`,
      ),
    );
    await child.webContents.executeJavaScript(
      'window.fixtureResizes=0;scene.on("resize",()=>fixtureResizes++);void 0',
    );
    async function roundMoon() {
      await delay(120);
      const capture=await child.webContents.capturePage(),size=capture.getSize(),data=capture.toBitmap();
      const scale=Math.sqrt(data.length/4/(size.width*size.height));
      const png={width:Math.round(size.width*scale),height:Math.round(size.height*scale),data};
      let left = png.width,
        top = png.height,
        right = -1,
        bottom = -1;
      for (let y = 0; y < png.height; y++)
        for (let x = 0; x < png.width; x++) {
          const i = (y * png.width + x) * 4,
            d = png.data;
          if (
            Math.abs(d[i + 2] - 243) < 6 &&
            Math.abs(d[i + 1] - 223) < 6 &&
            Math.abs(d[i] - 176) < 6 &&
            d[i + 3] > 240
          ) {
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
        }
      assert(right > left && bottom > top, 'Moon is painted');
      assert(
        Math.abs((right - left) / (bottom - top) - 1) < 0.08,
        'Moon remains round in the actual viewport',
      );
    }
    await roundMoon();
    owner.setSize(1000, 760);
    await until(() => child.isVisible());
    await until(() => child.webContents.executeJavaScript('fixtureResizes>0'));
    await roundMoon();
    owner.setSize(1000, 900);
    await until(() => child.isVisible());
    await roundMoon();
    owner.webContents.focus();
    await evaluate("document.getElementById('tab').blur();void 0");
    // Refocusing the owner can deliver a hover event at the physical cursor.
    // Explicitly leave the sidebar before checking the idle reveal.
    owner.webContents.sendInputEvent({ type: 'mouseMove', x: 800, y: 500 });
    await until(() => child.isVisible());
    fs.writeFileSync(
      path.join(dir, 'garden.png'),
      (await owner.webContents.capturePage()).toPNG(),
    );
    fs.writeFileSync(
      path.join(dir, 'canvas.png'),
      (await child.webContents.capturePage()).toPNG(),
    );
    await child.webContents.executeJavaScript('scene.restore();void 0');
    await until(() => !child.isVisible());
    owner.setSize(1010, 900);
    await delay(200);
    assert(!child.isVisible(), 'Resize cannot bypass own-scene restore');
    owner.webContents.sendInputEvent({ type: 'mouseMove', x: 80, y: 300 });
    await delay(100);
    owner.webContents.sendInputEvent({ type: 'mouseMove', x: 800, y: 500 });
    await until(() => child.isVisible());
    owner.webContents.sendInputEvent({ type: 'mouseMove', x: 80, y: 300 });
    await until(() => !child.isVisible());
    owner.webContents.sendInputEvent({ type: 'mouseMove', x: 800, y: 500 });
    await until(() => child.isVisible());
    await evaluate("document.getElementById('draft').focus();void 0");
    await until(() => !child.isVisible());
    await evaluate("document.getElementById('draft').blur();void 0");
    await until(() => child.isVisible());
    await evaluate(
      "window.popup=document.createElement('div');popup.setAttribute('data-native-overlay-content','');popup.style.cssText='position:fixed;left:600px;top:100px;width:180px;height:100px;background:orange';document.body.append(popup);void 0",
    );
    await delay(200);
    assert(child.isVisible(), 'Unrelated popup does not hide scene');
    await evaluate("popup.style.left='20px';popup.style.top='300px';void 0");
    await until(() => !child.isVisible());
    await evaluate('popup.remove();void 0');
    await until(() => child.isVisible());
    assert(
      await evaluate(
        "document.querySelector('.sidebar-apps').outerHTML===original&&document.getElementById('tab')===originalTab&&document.getElementById('draft').value==='Unchanged draft'",
      ),
    );
    ipcMain.emit('hook-scene-restore', {
      sender: owner.webContents,
      senderFrame: owner.webContents.mainFrame,
    });
    await delay(100);
    assert(child.isVisible(), 'Foreign sender cannot restore scene');
    await child.webContents.executeJavaScript(
      'scene.canvas.width=99999;scene.canvas.height=99999;void 0',
    );
    assert.deepEqual(
      await child.webContents.executeJavaScript(
        '[scene.canvas.width,scene.canvas.height]',
      ),
      [320, 768],
    );
    registry.removeHookVisuals(source.webContents);
    assert(child.isDestroyed());
    // Reuse this stable foreground host to verify the actual silent Three.js cat.
    let cat;
    new (Object.getPrototypeOf(async () => {}).constructor)(
      'context',
      hookVisualExamples.find((e) => e.id === 'decoration-glutton').source,
    )({
      decorations: {
        add: (v) => {
          cat = v;
        },
      },
    });
    cat.overlay = { idleMs: 1000, stepMs: 2000 };
    cat.script += ';window.fixturePet={get mode(){return mode;}};';
    registry.setHookVisual(
      {
        owner,
        source: source.webContents,
        groupId: 'fixture',
        token: 'fixture',
        hookId: 'cat',
        authorized: () => true,
      },
      'decoration',
      cat,
    );
    await until(() => {
      child = BrowserWindow.getAllWindows().find(
        (w) => w.getParentWindow() === owner,
      );
      return child?.isVisible();
    });
    await until(() =>
      child.webContents.executeJavaScript('!!window.fixturePet'),
    );
    assert.equal(
      await child.webContents.executeJavaScript('typeof scene.restore'),
      'undefined',
      'Ordinary characters cannot restore other surfaces',
    );
    await child.webContents.executeJavaScript("play('sorry',2000);void 0");
    await delay(400);
    fs.writeFileSync(
      path.join(dir, 'silent-cat.png'),
      (await child.webContents.capturePage()).toPNG(),
    );
    assert.equal(
      await child.webContents.executeJavaScript('fixturePet.mode'),
      'sorry',
    );
    await child.webContents.executeJavaScript(
      'window.kudiumScene.restore();void 0',
    );
    await delay(100);
    assert(child.isVisible(), 'Character restore requests have no authority');
    assert(
      await evaluate(
        "document.getElementById('tab')===originalTab&&document.getElementById('draft').value==='Unchanged draft'",
      ),
    );
    registry.removeHookVisuals(source.webContents);
    assert(child.isDestroyed());
    keepFocus = false;
    clearTimeout(focusTimer);
    page.webContents.close();
    source.destroy();
    owner.destroy();
    console.log(
      'PASS space canvas, own-scene restore, hover/keyboard, popup geometry, retained tabs, resolution limits and cleanup. ' +
        dir,
    );
    app.exit(0);
  } catch (error) {
    console.error(error);
    console.error({
      ownerFocused: owner?.isFocused(),
      ownerVisible: owner?.isVisible(),
      childVisible: child?.isVisible(),
    });
    keepFocus = false;
    clearTimeout(focusTimer);
    app.exit(1);
  }
});
