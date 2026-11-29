/* Native containment check with a disposable profile and real bundled Three.js. */
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  http = require('node:http'),
  assert = require('node:assert/strict');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-hook-visuals-'));
app.setPath('userData', path.join(dir, 'profile'));
let network = 0;
const server = http.createServer((_q, r) => {
  network++;
  r.end('unexpected');
});
const compiled = require('esbuild').buildSync({
  entryPoints: ['src/main/hookNativeDecorations.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron'],
  write: false,
  format: 'cjs',
}).outputFiles[0].text;
fs.writeFileSync(path.join(dir, 'native.cjs'), compiled);
const native = require(path.join(dir, 'native.cjs'));
const three = JSON.parse(
  fs.readFileSync('assets/hook-three.json', 'utf8'),
).code;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(check) {
  for (let i = 0; i < 120; i++) {
    if (await check()) return;
    await delay(50);
  }
  throw Error('Native decoration timed out');
}
process.on('uncaughtException', (error) => {
  console.error(error);
  process.exit(1);
});
process.on('unhandledRejection', (error) => {
  console.error(error);
  process.exit(1);
});
app.whenReady().then(async () => {
  let owner, child;
  try {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    owner = new BrowserWindow({
      show: true,
      width: 800,
      height: 700,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    await owner.loadURL('data:text/html,<h1>Disposable visual host</h1>');
    owner.focus();
    await until(() => owner.isFocused());
    let focusTimer;
    owner.on('blur', () => {
      clearTimeout(focusTimer);
      focusTimer = setTimeout(() => {
        if (!owner.isDestroyed() && owner.isVisible()) {
          app.focus({ steal: true });
          owner.focus();
        }
      }, 60);
    });
    owner.once('closed', () => clearTimeout(focusTimer));
    const scene = {
      id: 'native-cat',
      target: 'space',
      renderer: 'webgl',
      size: { width: 160, height: 160 },
      events: ['pointer', 'theme-changed'],
      script: `
      window.fixture={frames:0,node:typeof require,app:typeof window.electron,rtc:typeof RTCPeerConnection};
      const renderer=new THREE.WebGLRenderer({canvas:scene.canvas,alpha:true,antialias:false});renderer.setPixelRatio(1);renderer.setSize(160,160,false);
      const world=new THREE.Scene(),camera=new THREE.PerspectiveCamera(40,1,0.1,10);camera.position.z=3;
      world.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshBasicMaterial({color:0x5aaca8})));
      scene.canvas.width=50000;scene.canvas.height=50000;
      fixture.dimensions=[scene.canvas.width,scene.canvas.height];
      scene.on('pointer',p=>{fixture.pointer=p;});
      fetch('http://127.0.0.1:${server.address().port}/secret').then(()=>fixture.network='escaped',()=>fixture.network='blocked');
      function draw(t){fixture.frames++;renderer.render(world,camera);requestAnimationFrame(draw);}requestAnimationFrame(draw);
    `,
    };
    let authorized = true;
    native.layoutNativeDecoration(
      'fixture',
      owner,
      scene,
      three,
      { x: 100, y: 200, width: 160, height: 160 },
      () => authorized,
    );
    await until(() => {
      child = BrowserWindow.getAllWindows().find(
        (w) => w.getParentWindow() === owner,
      );
      return child && !child.isDestroyed();
    });
    child.webContents.on('console-message', (event) => {
      if (event.level === 'error')
        console.error('Scene renderer:', event.message);
    });
    await until(() =>
      child.webContents.executeJavaScript('!!window.fixture&&fixture.frames>2'),
    );
    let values = await child.webContents.executeJavaScript('fixture');
    assert.equal(values.node, 'undefined');
    assert.equal(values.app, 'undefined');
    assert.equal(values.rtc, 'undefined');
    assert.deepEqual(values.dimensions, [160, 160]);
    await until(() =>
      child.webContents.executeJavaScript("fixture.network==='blocked'"),
    );
    assert.equal(network, 0, 'Scene requests never reach the server');
    assert.equal(child.webContents.getLastWebPreferences().sandbox, true);
    assert.equal(
      child.webContents.getLastWebPreferences().nodeIntegration,
      false,
    );
    native.sendNativeDecorationEvent('fixture', 'pointer', { x: 42, y: 17 });
    await until(() =>
      child.webContents.executeJavaScript('fixture.pointer?.x===42'),
    );
    const start = await child.webContents.executeJavaScript('fixture.frames');
    await delay(500);
    const end = await child.webContents.executeJavaScript('fixture.frames');
    assert(end - start <= 17, 'Animation is bounded at 30 fps');
    fs.writeFileSync(
      path.join(dir, 'three-scene.png'),
      (await child.capturePage()).toPNG(),
    );
    await child.webContents.executeJavaScript(`
      const jobs=Array.from({length:8},()=>scene.after(30000,()=>{}));
      try{scene.after(500,()=>{});}catch(_){fixture.timerQuota=true;}jobs.forEach(cancel=>cancel());
      try{scene.after(1,()=>{});}catch(_){fixture.timerBounds=true;}
      fixture.delayed=0;fixture.cancelled=false;
      scene.after(500,()=>fixture.delayed++);scene.after(500,()=>fixture.cancelled=true)();
    `);
    native.layoutNativeDecoration(
      'fixture',
      owner,
      scene,
      three,
      null,
      () => authorized,
    );
    await delay(100);
    const paused = await child.webContents.executeJavaScript('fixture.frames');
    await delay(700);
    assert.equal(
      await child.webContents.executeJavaScript('fixture.frames'),
      paused,
      'Hidden scene does not animate',
    );
    assert.equal(
      await child.webContents.executeJavaScript('fixture.delayed'),
      0,
      'Hidden scene timers do not execute',
    );
    native.layoutNativeDecoration(
      'fixture',
      owner,
      scene,
      three,
      { x: 120, y: 210, width: 160, height: 160 },
      () => authorized,
    );
    await until(() => child.isVisible());
    await until(() =>
      child.webContents.executeJavaScript('fixture.delayed===1'),
    );
    assert(
      await child.webContents.executeJavaScript(
        'fixture.timerQuota && fixture.timerBounds && !fixture.cancelled',
      ),
    );
    const firstSession = child.webContents.session;
    authorized = false;
    native.layoutNativeDecoration(
      'fixture',
      owner,
      scene,
      three,
      null,
      () => authorized,
    );
    assert(
      child.isDestroyed(),
      'Revoked authorization tears down its renderer',
    );
    authorized = true;
    native.layoutNativeDecoration(
      'fixture',
      owner,
      scene,
      three,
      { x: 120, y: 210, width: 160, height: 160 },
      () => authorized,
    );
    await until(() => {
      child = BrowserWindow.getAllWindows().find(
        (w) => w.getParentWindow() === owner,
      );
      return child?.isVisible();
    });
    assert.equal(
      child.webContents.session,
      firstSession,
      'Replacement reuses a bounded private session',
    );
    native.removeNativeDecoration('fixture');
    assert(child.isDestroyed());
    owner.destroy();
    assert.equal(BrowserWindow.getAllWindows().length, 0);
    console.log(
      'PASS native scene: real Three.js, sandbox and receive-only bridge, denied network, bounded canvas/frames, pointer events, hidden pause, resume and teardown. ' +
        dir,
    );
  } catch (error) {
    console.error(error);
    if (child && !child.isDestroyed())
      console.error(
        'Scene diagnostics',
        await child.webContents.executeJavaScript(
          '({fixture:window.fixture,scene:typeof scene,three:typeof THREE,bridge:typeof kudiumScene,visible:document.hidden,ready:document.readyState})',
        ),
      );
    process.exitCode = 1;
  } finally {
    native.removeNativeDecoration('fixture');
    if (owner && !owner.isDestroyed()) owner.destroy();
    server.close();
    app.exit(process.exitCode || 0);
  }
});
