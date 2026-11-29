// Real shared HTML widget, owned native view, controls and sandbox; disposable profile.
const { app, BrowserWindow, WebContentsView } = require('electron');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict'),
  http = require('node:http'),
  esbuild = require('esbuild');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-html-space-'));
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
const registry = compile('src/main/hookVisuals.ts', 'registry.cjs'),
  { spaceWidgetsExample } = compile(
    '../../packages/hooks/space-widgets.ts',
    'example.cjs',
  );
let value;
new (Object.getPrototypeOf(async () => {}).constructor)(
  'context',
  spaceWidgetsExample.source,
)({
  decorations: {
    add: (v) => {
      value = v;
    },
  },
});
value.surface.idleMs = 1000;
value.content.html +=
  '<label class="kudium-field">Local note<input id="fixture-note" aria-label="Local widget note"></label><script>window.rawInlineRan=true</script>';
value.content.script +=
  ';window.fixtureTicks=0;function fixtureTick(){fixtureTicks++;scene.after(500,fixtureTick);}fixtureTick();window.fixtureReady=true;';
esbuild.buildSync({
  stdin: {
    resolveDir: process.cwd(),
    loader: 'tsx',
    contents: `import React from 'react';import{createRoot}from'react-dom/client';import{Theme}from'@radix-ui/themes';import{HookVisuals}from'./src/components/UI/HookVisuals';createRoot(document.getElementById('root')).render(<Theme appearance="dark" data-platform="darwin"><div className="workspace" style={{height:'100vh'}}><aside className="workspace-sidebar"><nav className="sidebar-navigation"><div className="navigation-history"><button className="rt-IconButton" aria-label="Back">←</button><button className="rt-IconButton" aria-label="Forward">→</button><div className="reload-controls"><button className="rt-IconButton" aria-label="Reload">↻</button><button className="rt-IconButton reload-options-button" aria-label="Reload options">⌄</button></div></div><div className="space-widget-header-slot" data-space-widget-controls /></nav><HookVisuals groupId="fixture" paused={false} theme={{spaceId:'fixture',primary:'#5aaca8',frame:'#243b38',contrast:'#fff'}}/><div className="sidebar-page" data-sidebar-page="fixture" style={{flex:1,minHeight:0}}><div className="favorites-grid"><button>Favorite</button></div><input aria-label="Search space"/><div className="sidebar-apps" style={{flex:1}}><button id="tab">Research</button><input id="draft" defaultValue="Original tab draft"/><button>Planning</button></div></div><footer style={{height:64,flexShrink:0}}>Space controls</footer></aside><main style={{flex:1}}>Local webpage</main></div></Theme>);`,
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
  `<meta http-equiv="Content-Security-Policy" content="default-src 'self';style-src 'unsafe-inline';script-src 'self';img-src data:"><style>${theme}\n${css}\nhtml,body{margin:0}.sidebar-apps{display:flex;flex-direction:column;gap:8px}.sidebar-apps>*{padding:10px}.workspace-sidebar{background:#243b38}</style><div id="root"></div><script src="fixture.js"></script>`,
);
fs.writeFileSync(
  path.join(dir, 'preload.cjs'),
  `const{contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('electron',{hookVisuals:{get:()=>ipcRenderer.invoke('hook-visuals'),request:r=>ipcRenderer.invoke('hook-visuals',r),onChange:callback=>{const listener=(_e,v)=>callback(v);ipcRenderer.on('hook-visuals-changed',listener);return()=>ipcRenderer.removeListener('hook-visuals-changed',listener)}}});`,
);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let network = 0;
const server = http.createServer((_q, r) => {
  network++;
  r.end('blocked fixture');
});
process.on('uncaughtException', (error) => {
  console.error(error);
  app.exit(1);
});
app.whenReady().then(async () => {
  let owner,
    source,
    page,
    widget,
    focusTimer,
    keepFocus = true;
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const probe = 'http://127.0.0.1:' + server.address().port + '/probe';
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
        }
      }, 60);
    });
    source = new BrowserWindow({ show: false });
    const evaluate = (s) => owner.webContents.executeJavaScript(s),
      until = async (check) => {
        for (let i = 0; i < 160; i++) {
          if (await check()) return;
          await delay(50);
        }
        throw Error('HTML widget timeout');
      };
    registry.registerHookVisualWindow(owner);
    await owner.loadFile(path.join(dir, 'index.html'));
    app.focus({ steal: true });
    owner.focus();
    await until(() => evaluate("!!document.getElementById('tab')"));
    await evaluate(
      "window.original=document.querySelector('.sidebar-page').outerHTML;window.originalTab=document.getElementById('tab');window.originalBounds=JSON.stringify(document.querySelector('.sidebar-page').getBoundingClientRect().toJSON());void 0",
    );
    page = new WebContentsView({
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
    page.webContents.focus();
    const binding = {
      owner,
      source: source.webContents,
      groupId: 'fixture',
      token: 'fixture',
      hookId: 'widgets',
      authorized: () => true,
    };
    registry.setHookVisual(binding, 'decoration', value);
    owner.webContents.sendInputEvent({ type: 'mouseMove', x: 800, y: 500 });
    await until(() => {
      widget = owner.contentView.children.find(
        (v) =>
          v.webContents &&
          v.webContents !== owner.webContents &&
          v.webContents !== page.webContents,
      );
      return widget?.getVisible();
    });
    const wc = widget.webContents,
      scene = (s) => wc.executeJavaScript(s);
    await until(() => scene('window.fixtureReady===true'));
    assert.equal(
      BrowserWindow.getAllWindows().filter((w) => w.getParentWindow() === owner)
        .length,
      0,
      'Interactive widget is an owned view, not a focus-stealing window',
    );
    assert.deepEqual(
      await scene(
        '[typeof require,typeof window.electron,typeof window.kudiumHookPanel,typeof scene.restore,typeof scene.root]',
      ),
      ['undefined', 'undefined', 'undefined', 'function', 'object'],
    );
    assert.equal(
      await scene('!!window.rawInlineRan'),
      false,
      'Raw HTML cannot execute inline scripts',
    );
    assert.equal(
      await scene(
        "document.createElement('canvas').getContext('webgl')===null",
      ),
      true,
      'HTML does not receive a WebGL context',
    );
    const b = widget.getBounds(),
      pane = await evaluate(
        "(()=>{const b=document.querySelector('.sidebar-page').getBoundingClientRect();return{left:b.left,top:b.top,right:b.right,bottom:b.bottom}})()",
      );
    assert(
      b.x >= pane.left &&
        b.y >= pane.top &&
        b.x + b.width <= pane.right + 1 &&
        b.y + b.height <= pane.bottom + 1,
    );
    assert(
      await evaluate(
        "!!document.querySelector('.hook-space-access')&&!document.querySelector('.sidebar-page').contains(document.querySelector('.hook-space-access'))",
      ),
      'Browser controls are outside the widget viewport',
    );
    assert(
      await evaluate(
        "document.querySelector('.sidebar-navigation').contains(document.querySelector('.hook-space-access'))&&JSON.stringify(document.querySelector('.sidebar-page').getBoundingClientRect().toJSON())===originalBounds",
      ),
      'Widget controls reuse the window-control row without moving or shrinking tabs',
    );
    const headerFits = () => evaluate(
      "(()=>{const row=document.querySelector('.sidebar-navigation').getBoundingClientRect();return [...document.querySelectorAll('.sidebar-navigation button')].every(button=>{const b=button.getBoundingClientRect();return b.left>=row.left+82&&b.right<=row.right+1&&b.top>=row.top&&b.bottom<=row.bottom})})()",
    );
    assert(await headerFits(), 'Header controls fit beside the window controls');
    await evaluate("document.querySelector('.workspace-sidebar').style.width='240px';void 0");
    await delay(150);
    assert(await headerFits(), 'Header controls also fit a narrow sidebar');
    await evaluate("document.querySelector('.workspace-sidebar').style.width='300px';void 0");
    await delay(150);
    const click = async (selector) => {
      const p = await scene(
        '(()=>{const b=document.querySelector(' +
          JSON.stringify(selector) +
          ').getBoundingClientRect();return{x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)}})()',
      );
      wc.sendInputEvent({
        type: 'mouseDown',
        ...p,
        button: 'left',
        clickCount: 1,
      });
      wc.sendInputEvent({
        type: 'mouseUp',
        ...p,
        button: 'left',
        clickCount: 1,
      });
      await delay(100);
    };
    const month = await scene("document.getElementById('month').textContent");
    await click('[data-month="1"]');
    assert.notEqual(
      await scene("document.getElementById('month').textContent"),
      month,
    );
    assert(
      widget.getVisible() && owner.isFocused(),
      'Native widget input retains owner focus',
    );
    await scene(
      "document.getElementById('zone').value='Asia/Tokyo';document.getElementById('zone').dispatchEvent(new Event('change'));document.getElementById('fixture-note').focus();void 0",
    );
    wc.focus();
    for (const keyCode of 'Lunch draft')
      wc.sendInputEvent({ type: 'char', keyCode });
    await until(() =>
      scene("document.getElementById('fixture-note').value==='Lunch draft'"),
    );
    assert(widget.getVisible());
    registry.setHookVisual({ ...binding, hookId: 'appearance' }, 'appearance', {
      target: 'frame',
      background: { color: '#243b38' },
    });
    await delay(200);
    assert(
      widget.getVisible() && wc.isFocused(),
      'Appearance-only updates retain widget focus',
    );
    fs.writeFileSync(
      path.join(dir, 'widgets.png'),
      (await wc.capturePage()).toPNG(),
    );
    await scene(
      'fetch(' +
        JSON.stringify(probe) +
        ").catch(()=>window.probeBlocked=true);const img=document.createElement('img');img.src=" +
        JSON.stringify(probe) +
        ';document.body.append(img);void 0',
    );
    await delay(500);
    assert.equal(network, 0);
    assert(await scene('window.probeBlocked===true'));
    const show = async (label) => {
      owner.webContents.focus();
      await evaluate(
        "[...document.querySelectorAll('.hook-space-access button')].find(b=>b.getAttribute('aria-label')===" +
          JSON.stringify(label) +
          ').click();void 0',
      );
    };
    await show('Show tabs');
    await until(() => !widget.getVisible());
    const ticks = await scene('fixtureTicks');
    await delay(700);
    assert.equal(
      await scene('fixtureTicks'),
      ticks,
      'Hidden widget timers pause',
    );
    assert(
      await evaluate(
        "document.querySelector('.sidebar-page').outerHTML===original&&document.getElementById('tab')===originalTab&&document.getElementById('draft').value==='Original tab draft'",
      ),
    );
    await show('Show widgets');
    await until(() => widget.getVisible());
    assert.equal(
      await scene("document.getElementById('fixture-note').value"),
      'Lunch draft',
    );
    assert.equal(
      await scene("document.getElementById('zone').value"),
      'Asia/Tokyo',
    );
    owner.setSize(1000, 760);
    await until(() => widget.getVisible());
    assert.equal(
      await scene("document.getElementById('fixture-note').value"),
      'Lunch draft',
    );
    await scene('scene.restore();void 0');
    await until(() => !widget.getVisible());
    await show('Show widgets');
    await until(() => widget.getVisible());
    wc.forcefullyCrashRenderer();
    await until(() => !owner.contentView.children.includes(widget));
    registry.removeHookVisuals(source.webContents);
    keepFocus = false;
    clearTimeout(focusTimer);
    page.webContents.close({ waitForBeforeUnload: false });
    source.destroy();
    owner.destroy();
    server.close();
    console.log(
      'PASS interactive calendar/timezone HTML, owned viewport, native input, retained state/focus, blocked scripts/network/GPU, browser restore, hidden pause and crash teardown. ' +
        dir,
    );
    app.exit(0);
  } catch (error) {
    keepFocus = false;
    clearTimeout(focusTimer);
    console.error(error);
    console.error({
      focused: owner?.isFocused(),
      widgetVisible: widget?.getVisible?.(),
    });
    server.close();
    app.exit(1);
  }
});
