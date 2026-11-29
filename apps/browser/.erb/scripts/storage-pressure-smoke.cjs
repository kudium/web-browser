// Disposable native page and the production toast/signal implementation.
const { app, BrowserWindow, WebContentsView } = require('electron');
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  http = require('node:http'),
  assert = require('node:assert/strict');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-storage-pressure-'));
app.setPath('userData', out);
app.on('web-contents-created', (_, contents) =>
  contents.on('console-message', (event) => {
    if (
      event.level === 'error' &&
      !event.message.includes('QuotaExceededError')
    )
      console.error('Fixture renderer:', event.message);
  }),
);
const originalStatfs = fs.promises.statfs;
fs.promises.statfs = async () => ({
  bavail: 10_000_000,
  blocks: 20_000_000,
  bsize: 4096,
});
require('esbuild').buildSync({
  stdin: {
    contents:
      "export {registerStoragePressure} from './src/main/storagePressure';export {reportStorageFailure} from './src/main/storagePressureEvents';",
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'node',
  external: ['electron'],
  outfile: path.join(out, 'pressure.cjs'),
});
const { registerStoragePressure, reportStorageFailure } = require(
  path.join(out, 'pressure.cjs'),
);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (check) => {
  for (let i = 0; i < 100; i++) {
    if (await check()) return;
    await wait(50);
  }
  throw Error('Storage warning timed out');
};
const css = fs
  .readFileSync('src/renderer/index.css', 'utf8')
  .replace(/^@import[^;]+;/, '');
fs.writeFileSync(
  path.join(out, 'index.html'),
  `<style>${css}body{margin:0;background:#182c2a}.session-tab-strip{width:600px}.horizontal-tab{display:flex;align-items:center}#add{color:white}</style><div class="browser-shell" data-address-placement="header"><div class="session-tab-strip" data-tab-previews><div class="horizontal-tabs"><div class="horizontal-tab">Atlas Studio preview</div></div><button id="add" class="chrome-icon-button horizontal-tab-add" aria-label="New tab">+</button></div></div><script>window.addClicks=0;document.getElementById('add').onclick=()=>addClicks++</script>`,
);
const server = http.createServer((_, r) => {
  r.setHeader('Content-Type', 'text/html');
  r.end('<input value="Unchanged tab draft">');
});
app.whenReady().then(async () => {
  let owner, page, watch;
  try {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    owner = new BrowserWindow({ show: true, width: 900, height: 700 });
    await owner.loadFile(path.join(out, 'index.html'));
    page = new WebContentsView({
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    owner.contentView.addChildView(page);
    page.setBounds({ x: 0, y: 110, width: 900, height: 590 });
    await page.webContents.loadURL('http://127.0.0.1:' + server.address().port);
    watch = registerStoragePressure(owner);
    watch.watch(page.webContents);
    watch.watch(page.webContents);
    app.focus({ steal: true });
    owner.focus();
    page.webContents.focus();
    await until(() => owner.isFocused());
    const bounds = page.getBounds();
    await page.webContents.executeJavaScript(
      "console.error('QuotaExceededError: IndexedDB quota exceeded');undefined",
    );
    await until(() => owner.getChildWindows().some((w) => w.isVisible()));
    const quota = owner.getChildWindows()[0];
    await until(() =>
      quota.webContents.executeJavaScript(
        "document.getElementById('title')?.textContent==='Site storage limit reached'",
      ),
    );
    assert.equal(
      await quota.webContents.executeJavaScript(
        "document.querySelector('.action').textContent",
      ),
      'Manage site data',
    );
    assert.deepEqual(page.getBounds(), bounds);
    assert.equal(
      await page.webContents.executeJavaScript(
        'document.querySelector("input").value',
      ),
      'Unchanged tab draft',
    );
    await page.webContents.executeJavaScript(
      "console.error('QuotaExceededError: repeat');undefined",
    );
    await wait(100);
    assert.equal(owner.getChildWindows().length, 1);
    quota.destroy();
    reportStorageFailure({ code: 'ENOSPC' });
    await until(() => owner.getChildWindows().length === 1);
    const disk = owner.getChildWindows()[0];
    await until(() =>
      disk.webContents.executeJavaScript(
        "document.getElementById('title')?.textContent==='Free up space to continue'",
      ),
    );
    reportStorageFailure({ code: 'ENOSPC' });
    await wait(100);
    assert.equal(owner.getChildWindows().length, 1);
    fs.writeFileSync(
      path.join(out, 'storage-toast.png'),
      (await disk.webContents.capturePage()).toPNG(),
    );
    disk.destroy();
    watch.dispose();
    await page.webContents.executeJavaScript(
      "console.error('QuotaExceededError: after dispose');undefined",
    );
    reportStorageFailure({ code: 'EDQUOT' });
    await wait(100);
    assert.equal(owner.getChildWindows().length, 0);
    const geometry = await owner.webContents.executeJavaScript(
      "(()=>{const tab=document.querySelector('.horizontal-tab').getBoundingClientRect(),add=document.querySelector('#add').getBoundingClientRect();return{tabHeight:tab.height,addHeight:add.height,top:add.y,x:add.x,width:add.width}})()",
    );
    assert.equal(geometry.addHeight, geometry.tabHeight);
    // The top of the tall target, well outside the former 28px center, is clickable.
    owner.webContents.sendInputEvent({
      type: 'mouseDown',
      x: Math.round(geometry.x + geometry.width / 2),
      y: Math.round(geometry.top + 5),
      button: 'left',
      clickCount: 1,
    });
    owner.webContents.sendInputEvent({
      type: 'mouseUp',
      x: Math.round(geometry.x + geometry.width / 2),
      y: Math.round(geometry.top + 5),
      button: 'left',
      clickCount: 1,
    });
    await until(() => owner.webContents.executeJavaScript('addClicks===1'));
    page.webContents.close({ waitForBeforeUnload: false });
    owner.destroy();
    server.close();
    fs.promises.statfs = originalStatfs;
    console.log(
      'PASS quota/native disk toasts, retained page bounds/draft, deduplication and cleanup; preview add button fills tab height and accepts edge clicks. ' +
        out,
    );
    app.exit(0);
  } catch (e) {
    console.error(e);
    watch?.dispose();
    if (owner && !owner.isDestroyed()) owner.destroy();
    server.close();
    fs.promises.statfs = originalStatfs;
    app.exit(1);
  }
});
