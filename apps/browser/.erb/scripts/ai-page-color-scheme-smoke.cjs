// Run with Electron. Uses a disposable profile and local pages only.
const { app, BrowserWindow, nativeTheme } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');
const assert = require('assert/strict');
const project = path.resolve(__dirname, '../..');
const root = process.env.KUDIUM_PAGE_SAFETY_SMOKE_DIRECTORY
  ? fs.mkdtempSync(path.join(process.env.KUDIUM_PAGE_SAFETY_SMOKE_DIRECTORY, 'theme-'))
  : fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-page-theme-'));
app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
const windows = [];
const server = http.createServer((_req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end(
    '<!doctype html><style>body{background:white}@media(prefers-color-scheme:dark){body{background:black}}</style><body>Theme fixture</body>',
  );
});
app.whenReady().then(async () => {
  try {
    fs.writeFileSync(
      path.join(root, 'entry.ts'),
      `export {AIViewports} from '${project}/src/main/aiViewport'; export {withAIProtocol} from '${project}/src/main/aiProtocol';`,
    );
    await require(project + '/node_modules/esbuild').build({
      entryPoints: [path.join(root, 'entry.ts')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      external: ['electron'],
      outfile: path.join(root, 'fixture.cjs'),
    });
    const { AIViewports, withAIProtocol } = require(
      path.join(root, 'fixture.cjs'),
    );
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}`;
    nativeTheme.themeSource = 'light';
    for (let i = 0; i < 3; i++) {
      const win = new BrowserWindow({
        show: false,
        webPreferences: { sandbox: true, contextIsolation: true },
      });
      windows.push(win);
      await win.loadURL(url);
    }
    const [page, otherPage, chrome] = windows.map((win) => win.webContents);
    const dark = (contents) =>
      contents.executeJavaScript(
        'matchMedia("(prefers-color-scheme: dark)").matches',
      );
    const viewport = new AIViewports();
    const otherViewport = new AIViewports();
    const metrics = { width: 390, height: 844, mobile: true };
    await viewport.apply(page, { ...metrics, colorScheme: 'dark' });
    await otherViewport.apply(otherPage, { ...metrics, colorScheme: 'light' });
    assert.equal(await dark(page), true);
    assert.equal(await dark(otherPage), false);
    assert.equal(await dark(chrome), false);
    assert.equal(nativeTheme.themeSource, 'light');
    assert.equal(
      await page.executeJavaScript(
        'getComputedStyle(document.body).backgroundColor',
      ),
      'rgb(0, 0, 0)',
    );
    await withAIProtocol(page, new AbortController().signal, async (send) => {
      await send('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: 10,
        y: 10,
      });
      const screenshot = await send('Page.captureScreenshot', {
        format: 'png',
      });
      assert.ok(screenshot.data.length > 0);
    });
    assert.equal(page.debugger.isAttached(), true);
    assert.equal(await dark(page), true);
    await page.loadURL(url + '/navigation');
    assert.equal(await dark(page), true);
    assert.equal(await dark(chrome), false);
    assert.equal(nativeTheme.themeSource, 'light');
    await viewport.resetAll();
    assert.equal(await dark(page), false);
    assert.equal(page.debugger.isAttached(), false);
    assert.equal(otherPage.debugger.isAttached(), true);
    await otherViewport.resetAll();
    assert.equal(otherPage.debugger.isAttached(), false);
    // The inverse preference also stays confined to the target page.
    nativeTheme.themeSource = 'dark';
    await viewport.apply(page, { ...metrics, colorScheme: 'light' });
    assert.equal(await dark(page), false);
    assert.equal(await dark(chrome), true);
    assert.equal(await dark(otherPage), true);
    assert.equal(nativeTheme.themeSource, 'dark');
    await viewport.resetAll();
    assert.equal(await dark(page), true);
    assert.equal(page.debugger.isAttached(), false);
    console.log(
      'PASS: page-only light/dark, independent tabs, native input, screenshot, navigation and cleanup; browser theme unchanged.',
    );
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally {
    windows.forEach((win) => {
      if (!win.isDestroyed()) win.destroy();
    });
    server.close();
    app.exit(process.exitCode || 0);
  }
});
