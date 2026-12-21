// Run with node .erb/scripts/background-electron.cjs natural-voice-smoke.cjs.
// Downloads the verified model in a disposable profile. All audio is muted.
const { app, BrowserWindow, WebContentsView, ipcMain } = require('electron');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict'),
  ts = require('typescript');
require.extensions['.ts'] = (module, file) =>
  module._compile(
    ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }).outputText,
    file,
  );
const {
  showHookPanel,
  respondHookPanel,
  removeHookPanels,
} = require('../../src/main/hookPanels.ts');
const {
  sidebarPanelsFor,
  registerSidebarPanelWindow,
} = require('../../src/main/sidebarPanels.ts');
const { pageHookBody } = require('../../../../packages/hooks/runtime.ts');
const { parseHookPackage } = require('../../../../packages/hooks/package.ts');
const root = fs.mkdtempSync(
  path.join(os.tmpdir(), 'kudium-marketplace-panels-'),
);
const captures = path.join(root, 'captures');
fs.mkdirSync(captures, { recursive: true });
app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(test, label, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      if (await test()) return;
    } catch {}
    await pause(80);
  }
  throw new Error('Timed out: ' + label);
}
fs.writeFileSync(
  path.join(root, 'preload.cjs'),
  `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('fixturePanel',{publish:output=>ipcRenderer.invoke('fixture-panel',output),onAction:callback=>ipcRenderer.on('site-developer-panel-action',(_event,request)=>callback(request)),respond:response=>ipcRenderer.invoke('fixture-response',response)});`,
);
let owner, source, binding, currentView;
async function click(view, id) {
  const rect = await view.webContents.executeJavaScript(
    `(()=>{const node=document.getElementById(${JSON.stringify(id)});node.scrollIntoView({block:'center',behavior:'instant'});const r=node.getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`,
  );
  view.webContents.sendInputEvent({
    type: 'mouseDown',
    button: 'left',
    clickCount: 1,
    ...rect,
  });
  view.webContents.sendInputEvent({
    type: 'mouseUp',
    button: 'left',
    clickCount: 1,
    ...rect,
  });
}
async function capture(id, suffix) {
  owner.show();
  owner.focus();
  currentView.webContents.focus();
  await currentView.webContents.executeJavaScript(
    'new Promise(resolve=>{setTimeout(resolve,1000);requestAnimationFrame(()=>requestAnimationFrame(resolve));})',
  );
  await pause(200);
  console.log(
    'CAPTURE',
    id,
    suffix,
    await currentView.webContents.executeJavaScript(
      '({status:document.getElementById("status")?.textContent,checked:document.getElementById("checked")?.textContent,visible:document.visibilityState})',
    ),
  );
  const bytes = (await currentView.webContents.capturePage()).toPNG();
  fs.writeFileSync(path.join(captures, id + '-' + suffix + '.png'), bytes);
}
async function runHook(id, url) {
  if (source) {
    removeHookPanels(source.webContents);
    owner.contentView.removeChildView(source);
    source.webContents.close();
  }
  source = new WebContentsView({
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      preload: path.join(root, 'preload.cjs'),
    },
  });
  owner.contentView.addChildView(source);
  source.setBounds({ x: 0, y: 0, width: 860, height: 800 });
  await source.webContents.loadURL(url);
  await until(
    () =>
      source.webContents.executeJavaScript(
        'document.readyState === "complete"',
      ),
    'source page',
  );
  const pkg = parseHookPackage(
    JSON.parse(
      fs.readFileSync(
        path.resolve('../../docs/marketplace-hooks/' + id + '.json'),
        'utf8',
      ),
    ),
  );
  binding = {
    source: source.webContents,
    owner,
    groupId: 'qa',
    sourceId: 'public-page',
    hookId: id,
    hookName: pkg.name,
    token: 'qa-token',
    authorized: () => true,
  };
  sidebarPanelsFor(owner).setSession(source.webContents.session, 'qa');
  await source.webContents.executeJavaScript(
    `(async()=>{window.hookHandlers=new Map();window.fixturePanel.onAction(async request=>{try{const value=await window.hookHandlers.get(request.action)(request.payload);await window.fixturePanel.respond({requestId:request.requestId,value});}catch(error){await window.fixturePanel.respond({requestId:request.requestId,error:error.message});}});const context={document,url:location.href,onCleanup:callback=>window.addEventListener('beforeunload',callback),panel:{show:input=>window.fixturePanel.publish(input),update:input=>window.fixturePanel.publish(input),onAction:(id,handler)=>window.hookHandlers.set(id,handler)}};await (async()=>{${pageHookBody(pkg.lifecycle.after)}})();})()`,
  );
  await until(
    () =>
      currentView?.webContents.executeJavaScript(
        'Boolean(document.getElementById("title")?.textContent && document.querySelector(".list")?.children.length)',
      ),
    'populated panel',
  );
  for (const width of [280, 368, 640]) {
    currentView.setBounds({ x: 860, y: 0, width, height: 800 });
    await pause(100);
    const geometry = await currentView.webContents.executeJavaScript(
      '({width:innerWidth,scroll:document.documentElement.scrollWidth})',
    );
    assert(
      geometry.scroll <= geometry.width + 1,
      id + ': overflow ' + JSON.stringify(geometry),
    );
  }
  currentView.setBounds({ x: 860, y: 0, width: 368, height: 800 });
  await pause(100);
  const identity = {
    id,
    url: source.webContents.getURL(),
    title: source.webContents.getTitle(),
  };
  console.log('PAGE', JSON.stringify(identity));
  return identity;
}
app
  .whenReady()
  .then(async () => {
    owner = new BrowserWindow({
      show: false,
      width: 1240,
      height: 840,
      webPreferences: { sandbox: true, contextIsolation: true },
    });
    await owner.loadURL(
      'data:text/html,<style>body{margin:0;background:%23202020}</style>',
    );
    registerSidebarPanelWindow(owner);
    owner.showInactive();
    ipcMain.handle('fixture-panel', (event, output) => {
      assert.equal(event.sender, source.webContents);
      const result = showHookPanel(binding, { ...output, reveal: true });
      const host = sidebarPanelsFor(owner),
        state = host.state();
      host.layout(state.activeId, { x: 860, y: 0, width: 368, height: 800 });
      currentView = owner.contentView.children.find(
        (view) => view !== source && view.webContents,
      );
      currentView.webContents.setBackgroundThrottling(false);
      return result;
    });
    ipcMain.handle('fixture-response', (event, response) => {
      respondHookPanel(event.sender, binding.token, binding.hookId, response);
      return true;
    });

    await runHook(
      'listen-article',
      'data:text/html,<title>On reading</title><article><h1>The art of reading</h1><p>A good book can change how we see the world.</p><p>This second paragraph is for testing the local reader.</p></article>',
    );
    const web = currentView.webContents;
    web.setAudioMuted(true);
    const run = (code) => web.executeJavaScript(code, true);
    await run("document.querySelector('.voice-settings').open=true");
    await until(
      () =>
        run(
          "!document.querySelector('#install').disabled && !document.querySelector('#natural').hidden",
        ),
      'download prompt',
    );
    await capture('reader', 'download');
    const validation = await run(
      "kudiumHookPanel.speech.synthesize('test', 'invalid').then(()=>false,()=>true)",
    );
    assert(validation);
    require('electron').dialog.showMessageBox = async () => { throw new Error('Fixture download error'); };
    await click(currentView, 'install');
    await until(() => run("document.querySelector('#voice-note').textContent.includes('Download failed')"), 'retry after download error');
    await capture('reader', 'error');
    require('electron').dialog.showMessageBox = async () => ({ response: 1 });
    await click(currentView, 'install');
    await until(
      () => run("!document.getElementById('install').disabled"),
      'decline',
    );
    assert(await run("!document.querySelector('#voice optgroup')"));
    require('electron').dialog.showMessageBox = async () => ({ response: 0 });
    await click(currentView, 'install');
    await capture('reader', 'pending');
    await until(
      () => run("document.querySelector('#voice optgroup')!==null"),
      'natural voices',
      150000,
    );
    await run(
      "const select=document.querySelector('#voice');select.value='af_heart';select.dispatchEvent(new Event('change'));",
    );
    for (const [theme, width] of [
      ['light', 368],
      ['dark', 260],
    ]) {
      require('electron').nativeTheme.themeSource = theme;
      currentView.setBounds({ x: 860, y: 0, width, height: 800 });
      await pause(180);
      const pos = await run(
        "(()=>{let n=document.getElementById('preview');n.focus();let r=n.getBoundingClientRect();return {x:Math.round(r.x+5),y:Math.round(r.y+5)}})()",
      );
      web.sendInputEvent({ type: 'mouseMove', ...pos });
      await capture('reader', theme);
      await run("document.getElementById('preview').blur()");
      web.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' });
      web.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
      await run("document.getElementById('preview').focus()");
      await capture('reader', theme + '-focus');
      assert(await run('document.documentElement.scrollWidth<=innerWidth+1'));
    }
    await run("document.querySelector('#speed').value='1.25';document.querySelector('#speed').dispatchEvent(new Event('change'))");
    await capture('reader', 'speed');
    await click(currentView, 'preview');
    await until(
      () =>
        run(
          "document.getElementById('status').textContent==='Previewing voice'",
        ),
      'preview',
    );
    await click(currentView, 'preview');
    await click(currentView, 'play');
    await until(
      () =>
        run(
          "document.getElementById('status').textContent.includes('Playing')",
        ),
      'playing',
    );
    await click(currentView, 'play');
    await until(
      () =>
        run("document.getElementById('status').textContent.includes('Paused')"),
      'paused',
    );
    await click(currentView, 'play');
    await click(currentView, 'next');
    await until(
      () =>
        run(
          "document.getElementById('status').textContent.includes('passage 2')",
        ),
      'next',
    );
    await click(currentView, 'stop');
    await pause(500);
    assert(
      await run(
        "document.getElementById('status').textContent.startsWith('Ready')",
      ),
    );
    await pause(2500);
    await run(
      "document.querySelector('#voice').value='bm_george';document.querySelector('#voice').dispatchEvent(new Event('change'))",
    );
    await click(currentView, 'preview');
    await until(
      () =>
        run(
          "document.getElementById('status').textContent==='Previewing voice'",
        ),
      'British preview',
    );
    await click(currentView, 'preview');
    console.log(
      'PASS natural speech download, preview, playback, pause, resume, seek and stop',
      captures,
    );
    owner.destroy();
    fs.rmSync(path.join(root, 'profile', 'speech'), {
      recursive: true,
      force: true,
    });
    app.exit(0);
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
