// Run with node from apps/browser. Uses empty forms and an isolated profile.
// Stops at the system AutoFill submenu, never opening the Passwords picker.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const project = path.resolve(__dirname, '../..');

if (!process.versions.electron) {
  if (process.platform !== 'darwin') {
    console.log('Native macOS AutoFill fixture requires macOS.');
    process.exit(0);
  }
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudium-native-autofill-'),
  );
  const evidence =
    process.env.KUDIUM_NATIVE_AUTOFILL_EVIDENCE ||
    fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-native-autofill-evidence-'));
  const version = require('electron/package.json').version;
  const headers = path.join(
    os.homedir(),
    '.electron-gyp',
    version,
    'include/node',
  );
  assert(
    fs.existsSync(path.join(headers, 'node_api.h')),
    'Install matching Electron headers before running this fixture.',
  );
  try {
    const compiler = spawnSync(
      'xcrun',
      [
        'clang++',
        '-std=c++17',
        '-fobjc-arc',
        '-shared',
        '-undefined',
        'dynamic_lookup',
        '-framework',
        'AppKit',
        '-I',
        headers,
        path.join(__dirname, 'native-autofill-menu-capture.mm'),
        '-o',
        path.join(root, 'capture.node'),
      ],
      { stdio: 'inherit' },
    );
    assert.equal(compiler.status, 0, 'Native fixture helper compilation');
    const env = {
      ...process.env,
      KUDIUM_NATIVE_AUTOFILL_ROOT: root,
      KUDIUM_NATIVE_AUTOFILL_EVIDENCE: evidence,
    };
    delete env.ELECTRON_RUN_AS_NODE;
    const fixture = process.argv.includes('--shortcut')
      ? path.join(__dirname, 'native-autofill-shortcut-smoke.cjs')
      : __filename;
    const child = spawnSync(require('electron'), [fixture], {
      cwd: project,
      env,
      stdio: 'inherit',
      timeout: 60000,
    });
    if (child.error) console.error(child.error.message);
    process.exitCode = child.status ?? 1;
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
} else {
  const {
    app,
    BrowserWindow,
    WebContentsView,
    nativeTheme,
  } = require('electron');
  const http = require('node:http');
  const esbuild = require('esbuild');
  const root = process.env.KUDIUM_NATIVE_AUTOFILL_ROOT;
  assert(
    path.dirname(root) === os.tmpdir() &&
      path.basename(root).startsWith('kudium-native-autofill-'),
  );
  const evidence = process.env.KUDIUM_NATIVE_AUTOFILL_EVIDENCE;
  fs.mkdirSync(evidence, { recursive: true });
  app.setPath('userData', path.join(root, 'profile'));
  const probe = require(path.join(root, 'capture.node'));
  app.on('will-quit', () => probe.restoreCursor());
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const form =
    '<form><label>Username<input id="username" autocomplete="username"></label><label>Password<input id="password" type="password" autocomplete="current-password"></label></form>';
  const style =
    '<style>:root{color-scheme:light dark}body{font:15px system-ui;margin:16px}input{display:block;font:inherit;margin:8px 0 20px;padding:8px;width:calc(100% - 20px)}iframe{width:100%;height:210px;border:0}</style>';
  const childServer = http.createServer((_request, response) =>
    response.end('<!doctype html>' + style + form),
  );
  const server = http.createServer((_request, response) => {
    response.end(
      '<!doctype html>' +
        style +
        form +
        '<iframe src="http://127.0.0.1:' +
        childServer.address().port +
        '/frame"></iframe>',
    );
  });
  let win;
  const deadline = setTimeout(() => {
    console.error('Native AutoFill fixture deadline');
    app.exit(1);
  }, 50000);
  app.on('window-all-closed', () => {});
  app
    .whenReady()
    .then(async () => {
      await esbuild.build({
        entryPoints: [path.join(project, 'src/main/browserContextMenu.ts')],
        bundle: true,
        platform: 'node',
        outfile: path.join(root, 'menu.cjs'),
        external: ['electron'],
        plugins: [
          {
            name: 'cached-fixture-preferences',
            setup(build) {
              build.onResolve({ filter: /^\.\/preferences$/ }, () => ({
                path: 'preferences',
                namespace: 'fixture',
              }));
              build.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
                contents: 'export const getBrowserPreferences=()=>({});',
                loader: 'js',
              }));
            },
          },
        ],
      });
      const { showBrowserContextMenu } = require(path.join(root, 'menu.cjs'));
      await new Promise((resolve) =>
        childServer.listen(0, '127.0.0.1', resolve),
      );
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      win = new BrowserWindow({
        show: true,
        width: 760,
        height: 720,
        webPreferences: { sandbox: true },
      });
      await win.loadURL(
        'data:text/html,<input id="behind" value="Behind page unchanged">',
      );
      const view = new WebContentsView({
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      win.contentView.addChildView(view);
      await view.webContents.loadURL(
        'http://127.0.0.1:' + server.address().port + '/',
      );
      let menu, params;
      view.webContents.on('context-menu', (_event, request) => {
        params = request;
        // Real production menu, with no account integrations or saved values.
        menu = showBrowserContextMenu(win, view.webContents, request, () => {});
      });
      const results = [];
      for (const theme of ['light', 'dark'])
        for (const width of [760, 360]) {
          nativeTheme.themeSource = theme;
          win.setSize(width, 720);
          view.setBounds({ x: 10, y: 0, width: width - 20, height: 650 });
          win.show();
          app.focus({ steal: true });
          win.focus();
          view.webContents.focus();
          await pause(120);
          for (const embedded of [false, true])
            for (const id of ['username', 'password']) {
              const frame = embedded
                ? view.webContents.mainFrame.frames[0]
                : view.webContents.mainFrame;
              assert(frame && !frame.detached);
              const point = await frame.executeJavaScript(
                `(()=>{const e=document.getElementById('${id}');e.focus();const r=e.getBoundingClientRect();return{x:Math.round(r.x+30),y:Math.round(r.y+12)}})()`,
              );
              if (embedded) {
                const offset = await view.webContents.executeJavaScript(
                  '(()=>{const r=document.querySelector("iframe").getBoundingClientRect();return{x:r.x,y:r.y}})()',
                );
                point.x += Math.round(offset.x);
                point.y += Math.round(offset.y);
              }
              menu = undefined;
              params = undefined;
              view.webContents.sendInputEvent({
                type: 'mouseDown',
                button: 'right',
                clickCount: 1,
                ...point,
              });
              view.webContents.sendInputEvent({
                type: 'mouseUp',
                button: 'right',
                clickCount: 1,
                ...point,
              });
              for (let attempt = 0; !menu && attempt < 40; attempt += 1)
                await pause(25);
              assert(menu, 'Production native menu opened');
              assert.equal(params.frame, frame, 'Actual requesting frame');
              const name = `${theme}-${width}-${embedded ? 'iframe' : 'page'}-${id}`;
              await pause(180);
              assert(
                probe.capture(path.join(evidence, name + '-menu')) > 0,
                'Native menu rendered',
              );
              probe.hoverAutoFill();
              await pause(500);
              let menus = probe.capture(path.join(evidence, name + '-submenu'));
              if (menus < 2) {
                probe.openWithKeyboard();
                await pause(350);
                menus = probe.capture(path.join(evidence, name + '-submenu'));
              }
              assert(
                menus >= 2,
                'System submenu opened with pointer or keyboard: ' + name,
              );
              results.push({ name, nativeMenus: menus });
              // Screenshot review determines the OS-provided submenu contents. These
              // are not present in Electron's JavaScript menu model.
              menu.closePopup();
              await pause(80);
              assert(
                await frame.executeJavaScript(
                  'Array.from(document.querySelectorAll("input")).every(e=>e.value==="")',
                ),
              );
              assert.equal(
                await win.webContents.executeJavaScript(
                  'document.getElementById("behind").value',
                ),
                'Behind page unchanged',
              );
            }
        }
      fs.writeFileSync(
        path.join(evidence, 'results.json'),
        JSON.stringify(
          {
            electron: process.versions.electron,
            results,
            passwordPickerOpened: false,
            credentialFillVerified: false,
          },
          null,
          2,
        ),
      );
      console.log(
        JSON.stringify({
          cases: results.length,
          submenuWindows: results.filter((result) => result.nativeMenus > 1)
            .length,
          evidence,
          passwordPickerOpened: false,
        }),
      );
      clearTimeout(deadline);
      server.close();
      childServer.close();
      win.destroy();
      app.quit();
      return null;
    })
    .catch((error) => {
      console.error(error);
      app.exit(1);
    });
}
