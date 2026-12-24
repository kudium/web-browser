/* Runs the actual sandboxed preload on a local fixture, without the app profile. */
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  assert = require('assert'),
  http = require('http');
const server = http.createServer((_request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html' });
  response.end(
    '<!doctype html><html><head><title>Hook runtime fixture</title></head><body><main>Route fixture</main></body></html>',
  );
});
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-hook-native-'));
app.setPath('userData', path.join(dir, 'profile'));
const bundle=require('esbuild').buildSync({entryPoints:[path.resolve('src/main/siteDeveloperPreloadSource.ts')],bundle:true,platform:'node',write:false});
const definition={exports:{}};
new Function('module','exports','require',bundle.outputFiles[0].text)(definition,definition.exports,require);
const source=definition.exports.developerPreloadSource;
fs.writeFileSync(path.join(dir, 'preload.cjs'), source);
for(const channel of ['page-translation','personal-data-autofill-popup-position','personal-data-autofill-position','personal-data-autofill-enabled','personal-data-autofill-focus'])ipcMain.handle(channel,()=>false);
const events = [];
const visualOutputs = [];
ipcMain.handle('site-developer-output', (_event, message) => {
  visualOutputs.push(message);
  return {};
});
let sequence = 0;
let config = {
  enabled: true,
  before: "log('before-marker');",
  after: '',
  css: 'body { --hook-css: applied; }',
  hooks: [
    {
      id: 'route',
      name: 'Route hook',
      path: '/route',
      enabled: true,
      before: '',
      after:
        "await context.appearance.set({target:'frame',background:{color:'#243b38'}});await context.decorations.add({id:'canvas',target:'space',renderer:'canvas',script:'scene.canvas.getContext(\"2d\");'});const style=document.createElement('style');style.id='native-hook-style';document.head.append(style);context.onCleanup(()=>style.remove());context.setInterval(()=>log('tick'),20);",
      css: '',
    },
  ],
};
config.hooks.push({
  id: 'fresh',
  name: 'Freshly enabled',
  path: '/route',
  enabled: false,
  before: '',
  after: "log('fresh-enabled-marker');",
  css: '',
});
ipcMain.on('site-developer-config', (event) => {
  const url = new URL(event.senderFrame.url);
  event.returnValue = {
    ...config,
    token: 'native-' + ++sequence,
    hooks: config.hooks.filter((h) => h.enabled && h.path === url.pathname),
  };
});
ipcMain.on('site-developer-event', (_event, message) => events.push(message));
const wait = async (fn) => {
  const end = Date.now() + 5000;
  while (Date.now() < end) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw Error('Timed out waiting for native hook state');
};
app.whenReady().then(async () => {
  let window;
  try {
    window = new BrowserWindow({
      show: false,
      width: 900,
      height: 700,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        preload: path.join(dir, 'preload.cjs'),
      },
    });
    window.webContents.on('did-navigate-in-page', () =>
      window.webContents.send('site-developer-route'),
    );
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    await window.loadURL(`http://127.0.0.1:${server.address().port}/route`);
    await wait(() =>
      window.webContents.executeJavaScript(
        "!!document.getElementById('native-hook-style')",
      ),
    );
    await wait(() => events.some((e) => e.value.includes('tick')));
    assert(
      visualOutputs.some(
        (e) =>
          e.kind === 'appearance' &&
          e.input.target === 'frame' &&
          e.hookId === 'route' &&
          e.token,
      ),
    );
    assert(
      visualOutputs.some(
        (e) =>
          e.kind === 'decoration' &&
          e.input.renderer === 'canvas' &&
          e.hookId === 'route',
      ),
    );
    assert.strictEqual(
      await window.webContents.executeJavaScript(
        "getComputedStyle(document.body).getPropertyValue('--hook-css').trim()",
      ),
      'applied',
    );
    assert(!events.some((e) => e.value.includes('fresh-enabled-marker')));
    const wc=window.webContents;
    const hook={...config.hooks[1],enabled:true,css:'main{color:rgb(1,2,3)}',after:"document.querySelector('main').dataset.runs='1';context.onCleanup(()=>delete document.querySelector('main').dataset.runs)"};
    const preview=(hook,cssOnly=false)=>wc.send('site-developer-live',{token:'native-'+sequence,id:'fresh',hook,cssOnly});
    preview(hook);
    await wait(()=>wc.executeJavaScript("document.querySelector('main').dataset.runs==='1'"));
    await wc.executeJavaScript("document.querySelector('main').dataset.runs='retained'");
    preview({...hook,css:'main{color:rgb(3,4,5)}'},true);
    await wait(()=>wc.executeJavaScript("getComputedStyle(document.querySelector('main')).color==='rgb(3, 4, 5)'"));
    assert.equal(await wc.executeJavaScript("document.querySelector('main').dataset.runs"),'retained');
    preview(undefined);
    await wait(()=>wc.executeJavaScript("!document.querySelector('main').dataset.runs"));
    assert(await wc.executeJavaScript("!!document.getElementById('native-hook-style')"));
    config.hooks[1].enabled = true;
    const reloaded = new Promise((resolve) =>
      window.webContents.once('did-finish-load', resolve),
    );
    window.reload();
    await reloaded;
    await wait(() =>
      events.some((e) => e.value.includes('fresh-enabled-marker')),
    );
    await wait(() =>
      window.webContents.executeJavaScript(
        "!!document.getElementById('native-hook-style')",
      ),
    );
    await window.webContents.executeJavaScript(
      "history.pushState({},'', '/other')",
    );
    await wait(() =>
      window.webContents.executeJavaScript(
        "!document.getElementById('native-hook-style')",
      ),
    );
    assert.strictEqual(
      events.filter((e) => e.value.endsWith(': before-marker')).length,
      2,
    );
    await wait(() =>
      visualOutputs.some(
        (e) => e.kind === 'panel-dispose' && e.hookId === 'route',
      ),
    );
    const paused = events.filter((e) => e.value.includes('tick')).length;
    await new Promise((r) => setTimeout(r, 80));
    assert.strictEqual(
      events.filter((e) => e.value.includes('tick')).length,
      paused,
    );
    await window.webContents.executeJavaScript('history.back()');
    await wait(() =>
      window.webContents.executeJavaScript(
        "!!document.getElementById('native-hook-style')",
      ),
    );
    // First activation after enabling one hook must not lose other runnable hooks.
    const added = { ...config.hooks[1], id: 'global:all:added', after: "log('new-global-marker')" };
    wc.send('site-developer-hook-available', {token:'native-'+sequence, hook:added});
    wc.send('site-developer-rerun', added.id);
    await wait(() => events.some(e => e.value.includes('new-global-marker')));
    assert(await wc.executeJavaScript("!!document.getElementById('native-hook-style')"));
    const freshCount = events.filter(e => e.value.includes('fresh-enabled-marker')).length;
    wc.send('site-developer-start-hook', 'fresh');
    await wait(() => events.filter(e => e.value.includes('fresh-enabled-marker')).length > freshCount);
    assert.equal(await wc.executeJavaScript("!!document.getElementById('native-hook-style')"), false);
    wc.send('site-developer-rerun', 'route');
    await wait(() => wc.executeJavaScript("!!document.getElementById('native-hook-style')"));
    window.webContents.send('site-developer-stop');
    await wait(() =>
      window.webContents.executeJavaScript(
        "!document.getElementById('native-hook-style') && getComputedStyle(document.body).getPropertyValue('--hook-css').trim() !== 'applied'",
      ),
    );
    console.log(
      'Native Electron sandbox: initial run, owned interval, inserted CSS, route filtering, back navigation, before-load semantics, visual API bridge, freshly enabled hooks after reload and live cleanup passed.',
    );
    window.destroy();
    server.close();
    // Retain the temporary profile until Chromium finishes shutting down.
    app.quit();
  } catch (error) {
    console.error(error);
    if (window && !window.isDestroyed()) window.destroy();
    server.close();
    // Retain the temporary profile until Chromium finishes shutting down.
    app.exit(1);
  }
});
