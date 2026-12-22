const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const assert = require('node:assert/strict'), http = require('node:http');
const { buildSync } = require('esbuild');
const { app, BrowserWindow, WebContentsView, session, screen } = require('electron');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-fullscreen-'));
app.setPath('userData', path.join(directory, 'profile'));
buildSync({ entryPoints: [path.resolve('src/main/websiteFullscreen.ts')], bundle: true, platform: 'node', format: 'cjs', external: ['electron'], outfile: path.join(directory, 'fullscreen.cjs') });
const { WebsiteFullscreen, websiteFullscreenPreferences } = require(path.join(directory, 'fullscreen.cjs'));
buildSync({ entryPoints: [path.resolve('src/main/appToast.ts')], bundle: true, platform: 'node', format: 'cjs', external: ['electron'], outfile: path.join(directory, 'toast.cjs') });
const { showAppToast, dismissAppToast } = require(path.join(directory, 'toast.cjs'));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async (condition, label) => { const end = Date.now() + 12000; while (Date.now() < end) { if (await condition()) return; await wait(50); } throw new Error(`Timed out: ${label}`); };
let window, page, sibling, controller, server;
(async () => {
  await app.whenReady();
  server = http.createServer((_request, response) => { response.setHeader('Content-Type', 'text/html'); response.end(`<!doctype html><style>body{margin:0;background:#14252c;color:white;font:16px system-ui}video{display:block;width:300px;height:200px;background:#080a0b}button{margin:20px;padding:16px}video:fullscreen{background:#080a0b}</style><video id="movie" muted autoplay playsinline controls></video><button id="enter">Fullscreen video</button><script>
    const canvas=document.createElement("canvas");
    canvas.width=480; canvas.height=270;
    const ctx=canvas.getContext("2d");
    let frame=0;
    const draw=()=>{
      ctx.fillStyle="#16cd85"; ctx.fillRect(0,0,480,270);
      ctx.fillStyle="white"; ctx.fillRect(frame++%480,12,20,20);
    };
    draw(); setInterval(draw,40);
    movie.srcObject=canvas.captureStream(25);
    enter.onclick=()=>movie.requestFullscreen().catch(e=>window.failure=e.message)</script>`); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const display = !process.argv.includes('--primary') && screen.getAllDisplays().find(d => d.id !== screen.getPrimaryDisplay().id) || screen.getPrimaryDisplay();
  window = new BrowserWindow({ ...display.workArea, backgroundColor:'#00000000', trafficLightPosition:{x:12,y:11}, titleBarStyle: "hiddenInset", vibrancy: "sidebar", show: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  await window.loadURL('data:text/html,<body style="background:%23be3939">Browser chrome</body>');
  const isolated = session.fromPartition(`fullscreen-${Date.now()}`);
  page = new WebContentsView({ webPreferences: { session: isolated, ...websiteFullscreenPreferences, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  sibling = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  // A retained pane above the playing page exercises native view ordering.
  window.contentView.addChildView(page); window.contentView.addChildView(sibling);
  const normal = { x: 150, y: 80, width: 650, height: 500 };
  page.setBounds(normal); page.setBorderRadius(12);
  sibling.setBounds({ x: 0, y: 80, width: 140, height: 500 });
  await sibling.webContents.loadURL('data:text/html,<body style="background:%230099dd">Sidebar pane</body>');
  const originalBounds = window.getBounds();
  let hides = 0;
  window.on('hide', () => { hides += 1; });
  const checkWindow = () => {
    assert(window.isVisible() && !window.isMinimized(), 'Browser window disappeared');
    assert.equal(screen.getDisplayMatching(window.getBounds()).id, display.id, 'Browser changed displays');
  };
  controller = new WebsiteFullscreen((owner, active) => {
    if (active) void showAppToast(owner, { id:'fullscreen', title:'127.0.0.1 is full screen', message:'Press Esc to exit full screen.', durationMs:3500 });
    else dismissAppToast('fullscreen');
  }); controller.observe(page, () => window);
  isolated.setPermissionRequestHandler((contents, permission, answer) => { if (permission === 'fullscreen') controller.prepare(contents); answer(permission === 'fullscreen'); });
  const url = `http://127.0.0.1:${server.address().port}/`;
  await page.webContents.loadURL(url);
  const evaluate = code => page.webContents.executeJavaScript(code);
  await until(() => evaluate('movie.currentTime>0'), 'playing video');
  let initialHides;
  const enter = async (quick = false) => {
    initialHides = hides;
    const native = window.isFullScreen();
    window.focus(); page.webContents.focus();
    const point = await evaluate('(()=>{const r=enter.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()');
    page.webContents.sendInputEvent({ type: 'mouseDown', ...point, button: 'left', clickCount: 1 });
    page.webContents.sendInputEvent({ type: 'mouseUp', ...point, button: 'left', clickCount: 1 });
    await until(() => controller.active(window), 'HTML fullscreen event');
    await until(async () => (await evaluate('document.fullscreenElement?.id')) === 'movie', 'video fullscreen element');
    if (process.platform === 'darwin') {
      assert.equal(window.isFullScreen(), native);
      assert.equal(window.isSimpleFullScreen(), !native);
      if (quick) return;
      if (!native) await until(() => window.getBounds().height === display.bounds.height, 'video fills this display');
      assert.equal(hides,initialHides,'Website fullscreen hid the browser window');
    }
    checkWindow();
    await until(() => window.getChildWindows().some(child => child.isVisible()), 'fullscreen notice');
    await until(() => page.getBounds().height === window.getContentBounds().height, 'video resize');
    const area = window.getContentBounds();
    assert.deepEqual(page.getBounds(), { x: 0, y: 0, width: area.width, height: area.height });
    assert.equal(sibling.getVisible(), false, 'Other panels must be hidden');
    assert.equal(window.contentView.children.at(-1), sibling, 'Fullscreen must preserve native view order');
    const start = await evaluate('movie.currentTime');
    await until(async () => (await evaluate('movie.currentTime')) > start + 0.1, 'fullscreen video keeps playing');
    await until(async () => {
      const image = await page.webContents.capturePage();
      const { width, height } = image.getSize();
      if (!width || !height) return false;
      const pixel = image.crop({ x: Math.floor(width/2), y: Math.floor(height/2), width: 1, height: 1 }).toBitmap();
      return pixel[1] > 150 && pixel[2] < 80 && pixel[0] > 70;
    }, 'visible green video frame');
  };
  const escape = async expected => {
    page.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    page.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    await until(() => !controller.active(window), 'Escape restores browser');
    await until(async () => !(await evaluate('!!document.fullscreenElement')), 'Escape exits document fullscreen');
    if (process.platform === 'darwin') {
      assert(!window.isSimpleFullScreen());
      if (!window.isFullScreen()) await until(() => {
        const bounds = window.getBounds();
        return Object.keys(originalBounds).every(key => originalBounds[key] === bounds[key]);
      }, 'original window frame restored');
      assert.equal(hides,initialHides,'Website exit hid the browser window');
    }
    checkWindow();
    await until(() => window.getChildWindows().length === 0, 'fullscreen notice dismissed');
    const chrome = await window.webContents.capturePage({x: 20, y: 50, width: 10, height: 10});
    assert(!chrome.isEmpty() && chrome.toBitmap()[2] > 140, 'Browser chrome did not repaint');
    assert.deepEqual(page.getBounds(), expected); assert.equal(sibling.getVisible(), true);
  };
  await enter();
  fs.writeFileSync(path.join(directory, 'fullscreen.png'), (await page.webContents.capturePage()).toPNG());
  const freshBounds = { ...normal, width: 620 };
  controller.retain(window, page, freshBounds, true); controller.present(window);
  await escape(freshBounds);
  await until(() => !window.isFullScreen(), 'normal window mode restored');
  if (process.platform === 'darwin') {
    for (let i = 0; i < 3; i++) { await enter(true); await escape(freshBounds); }
  }
  const entered = require('node:events').once(window,'enter-full-screen');
  window.setFullScreen(true);
  await entered;
  await enter(); await escape(freshBounds);
  assert.equal(window.isFullScreen(), true, 'HTML exit must retain an already fullscreen app');
  const left = require('node:events').once(window,'leave-full-screen');
  window.setFullScreen(false);
  await left;
  await until(() => window.isVisible() && window.getBounds().height === originalBounds.height, 'native window restored');
  await enter(); await page.webContents.loadURL(`${url}?navigation`);
  await until(() => !controller.active(window), 'navigation clears fullscreen presentation');
  assert.equal(sibling.getVisible(), true);
  checkWindow();
  if (process.platform === 'darwin') assert(!window.isSimpleFullScreen());
  console.log('Display checked',display.bounds);
})().then(() => { console.log(JSON.stringify({ passed: true, artifact: path.join(directory, 'fullscreen.png'), checks: ['video-only view', 'Escape', 'latest geometry', 'playing video pixels', 'prior app fullscreen retained', 'navigation cleanup'] })); controller.dispose(); window.destroy(); server.close(); app.exit(0); }).catch(error => { console.error(error); controller?.dispose(); if (window && !window.isDestroyed()) window.destroy(); server?.close(); app.exit(1); });
