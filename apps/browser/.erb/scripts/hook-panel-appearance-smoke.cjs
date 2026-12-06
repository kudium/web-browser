// Actual shared panel shells and style subscription, using a disposable profile.
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict');
const root = process.cwd(),
  out = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-panel-appearance-'));
app.setPath('userData', path.join(out, 'profile'));
const esbuild = require('esbuild');
esbuild.buildSync({
  stdin: {
    resolveDir: root,
    loader: 'tsx',
    contents: `
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';
import {HookVisuals} from './src/components/UI/HookVisuals';import {SidebarPageColumns} from './src/components/UI/SidebarPageColumns';
import {AssistantPanelHost} from './src/components/UI/AssistantPanelHost';import {AssistantPageHeader} from './src/components/UI/AssistantPageHeader';
function App(){const [bottom,setBottom]=useState(null),[group,setGroup]=useState('fixture'),[appearance,setAppearance]=useState('dark');
window.fixtureGroup=setGroup;window.fixtureTheme=setAppearance;
return <Theme appearance={appearance}><div className="workspace" data-glass="false" data-ai-glass="false" style={{display:'block',height:'100vh',padding:12}}>
<HookVisuals groupId={group} paused theme={{spaceId:'fixture',primary:'#5aaca8',frame:'#5aaca8',contrast:'#102b29'}}/>
<aside className="ai-sidebar ai-sidebar-multi" style={{width:'100%',height:350}}><SidebarPageColumns pages={['assistant','developer','notes']} defaultWidth={300} pageDocks={{notes:'bottom'}} bottomTarget={bottom}>
{(['assistant','developer','notes'] as const).map(panel=><AssistantPanelHost key={panel} panel={panel} active onClose={()=>{}}>
<div className={panel==='assistant'?'ai-sidebar-pane ai-assistant-layout':'ai-sidebar-pane'}><AssistantPageHeader/><main style={{flex:1}}>Retained {panel} content</main><div className="ai-composer"><textarea aria-label={panel+' draft'} defaultValue="Keep this draft"/></div></div>
</AssistantPanelHost>)}
</SidebarPageColumns></aside><aside className="ai-sidebar ai-sidebar-multi" style={{width:'100%',height:260,marginTop:8}}><div className="sidebar-page-columns" ref={setBottom}/></aside>
</div></Theme>};createRoot(document.getElementById('root')).render(<App/>);`,
  },
  bundle: true,
  outfile: path.join(out, 'fixture.js'),
  define: { 'process.env.NODE_ENV': '"production"' },
});
const css = fs
  .readFileSync(path.join(root, 'src/renderer/index.css'), 'utf8')
  .replace(/^@import[^;]+;/, '');
const theme = fs.readFileSync(
  path.join(root, 'node_modules/@radix-ui/themes/styles.css'),
  'utf8',
);
fs.writeFileSync(
  path.join(out, 'index.html'),
  `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src data:; style-src 'unsafe-inline'; script-src 'self'"><style>${theme}\n${css}\nhtml,body{margin:0}</style><div id="root"></div><script src="fixture.js"></script>`,
);
let state = { appearances: [], decorations: [] };
ipcMain.handle('fixture-visuals', () => state);
fs.writeFileSync(
  path.join(out, 'preload.cjs'),
  `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('electron',{hookVisuals:{get:()=>ipcRenderer.invoke('fixture-visuals'),request:async()=>{},onChange:callback=>{const listener=(_event,state)=>callback(state);ipcRenderer.on('fixture-visuals-changed',listener);return()=>ipcRenderer.removeListener('fixture-visuals-changed',listener)}},browser:{nativeMenu:async()=> 'panel-window'}});`,
);
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check) {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await delay(50);
  }
  throw Error('Panel appearance timed out');
}
app.whenReady().then(async () => {
  let win;
  try {
    win = new BrowserWindow({
      width: 1000,
      height: 750,
      show: true,
      webPreferences: {
        preload: path.join(out, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.webContents.setWindowOpenHandler(() => ({
      action: 'allow',
      overrideBrowserWindowOptions: {
        parent: win,
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      },
    }));
    win.webContents.on('console-message', (event) => {
      if (event.level === 'error') console.error(event.message);
    });
    const evaluate = (source) => win.webContents.executeJavaScript(source);
    await win.loadFile(path.join(out, 'index.html'));
    await until(() =>
      evaluate(
        `document.querySelectorAll('[data-hook-panel-surface]').length===3`,
      ),
    );
    fs.writeFileSync(
      path.join(out, 'before.png'),
      (await win.capturePage()).toPNG(),
    );
    const set = (values) => {
      state = {
        appearances: values.map((value, i) => ({
          key: String(i),
          groupId: 'fixture',
          value,
        })),
        decorations: [],
      };
      win.webContents.send('fixture-visuals-changed', state);
    };
    const gradient = {
      target: 'panels',
      background: { gradient: { angle: 135, colors: ['#243b38', '#182725'] } },
      borderRadius: 12,
    };
    set([gradient]);
    await until(() =>
      evaluate(
        `[...document.querySelectorAll('[data-hook-panel-surface]')].every(n=>getComputedStyle(n).backgroundImage.includes('linear-gradient'))`,
      ),
    );
    assert(
      await evaluate(
        `[...document.querySelectorAll('.assistant-panel-content')].every(n=>getComputedStyle(n).backgroundImage==='none'&&getComputedStyle(n).backgroundColor==='rgba(0, 0, 0, 0)')`,
      ),
      'Nested content must not repaint or round the panel background',
    );
    const rectangles = await evaluate(
      `[...document.querySelectorAll('[data-hook-panel-surface]')].map(n=>{const b=n.getBoundingClientRect();return {x:b.x+6,y:b.y+b.height/2,page:n.dataset.hookPanelSurface}})`,
    );
    const screenshot = await win.capturePage(),
      size = screenshot.getSize(),
      [width, height] = win.getContentSize(),
      bitmap = screenshot.toBitmap();
    for (const point of rectangles) {
      const x = Math.floor((point.x * size.width) / width),
        y = Math.floor((point.y * size.height) / height),
        offset = (y * size.width + x) * 4;
      assert(
        bitmap[offset + 1] >= 38,
        point.page + ' outer inset must be painted green, not the dark shell',
      );
    }
    fs.writeFileSync(path.join(out, 'after.png'), screenshot.toPNG());
    set([
      gradient,
      { target: { panel: 'developer' }, background: { color: '#1e4060' } },
    ]);
    await until(() =>
      evaluate(
        `getComputedStyle(document.querySelector('[data-hook-panel-surface="developer"]')).backgroundColor==='rgb(30, 64, 96)'`,
      ),
    );
    assert(
      await evaluate(
        `getComputedStyle(document.querySelector('[data-hook-panel-surface="developer"]')).backgroundImage==='none'`,
      ),
    );
    assert(
      await evaluate(
        `getComputedStyle(document.querySelector('[data-hook-panel-surface="assistant"]')).backgroundImage.includes('linear-gradient')`,
      ),
    );
    await evaluate(`window.fixtureTheme('light');undefined`);
    await until(() =>
      evaluate(
        `document.querySelector('.radix-themes').classList.contains('light')`,
      ),
    );
    assert(
      await evaluate(
        `getComputedStyle(document.querySelector('[data-hook-panel-surface="developer"]')).backgroundColor==='rgb(30, 64, 96)'`,
      ),
    );
    await evaluate(
      `document.querySelector('[data-hook-panel-surface="assistant"] [aria-label="Panel options"]').click();undefined`,
    );
    let child;
    await until(() => {
      child = BrowserWindow.getAllWindows().find((w) => w !== win);
      return child && !child.isDestroyed();
    });
    await until(() =>
      child.webContents.executeJavaScript(
        `!!document.querySelector('.assistant-floating-panel[data-hook-panel-surface="assistant"]')`,
      ),
    );
    assert(
      await child.webContents.executeJavaScript(
        `getComputedStyle(document.querySelector('.assistant-floating-panel')).backgroundImage.includes('linear-gradient')`,
      ),
    );
    await child.webContents.executeJavaScript(
      `document.querySelector('[aria-label="Panel options"]').click();undefined`,
    );
    await until(() => child.isDestroyed());
    assert(
      await evaluate(
        `document.querySelector('[aria-label="assistant draft"]').value==='Keep this draft'`,
      ),
    );
    assert(
      await evaluate(
        `!document.querySelector('.assistant-panel-content[data-hook-panel-surface]')`,
      ),
    );
    await evaluate(`window.fixtureGroup('other');undefined`);
    await until(() =>
      evaluate(
        `!document.querySelector('style[data-hook-appearance]').textContent`,
      ),
    );
    await evaluate(`window.fixtureGroup('fixture');undefined`);
    await until(() =>
      evaluate(
        `getComputedStyle(document.querySelector('[data-hook-panel-surface="assistant"]')).backgroundImage.includes('linear-gradient')`,
      ),
    );
    set([]);
    await until(() =>
      evaluate(
        `!document.querySelector('style[data-hook-appearance]').textContent`,
      ),
    );
    assert(
      await evaluate(
        `getComputedStyle(document.querySelector('[data-hook-panel-surface="developer"]')).backgroundColor!=='rgb(30, 64, 96)'`,
      ),
    );
    console.log(
      'PASS full panel appearance: painted outer insets, one gradient layer, targeted overrides, right/bottom docks, light/dark, retained floating/redocked draft, group scope and reset. ' +
        out,
    );
    win.destroy();
    app.exit(0);
  } catch (error) {
    console.error(error);
    if (win && !win.isDestroyed()) win.destroy();
    app.exit(1);
  }
});
