// Real native panel documents and menus. No accounts or personal profile data.
const {
  app,
  BrowserWindow,
  WebContentsView,
  Menu,
  clipboard,
} = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const esbuild = require('esbuild');
const root =
  process.env.KUDIUM_PANEL_MENU_ROOT ||
  fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-panel-menu-'));
assert(
  path.dirname(root) === os.tmpdir() &&
    path.basename(root).startsWith('kudium-panel-menu-'),
);
app.setPath('userData', path.join(root, 'profile'));
const buildOptions = {
  entryPoints: ['src/main/shellContextMenu.ts', 'src/main/sidebarPanels.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron'],
  outdir: root,
  plugins: [
    {
      name: 'fixture-preferences',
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
};
let attachPanelContextMenu, registerSidebarPanelWindow, sidebarPanelsFor;
const html =
  '<!doctype html><style>body{font:18px system-ui;margin:20px}input{font:inherit;display:block;margin:20px 0}a,p{display:block;margin:30px 0}</style><p id="text">Panel selection</p><input id="field" value="Panel draft"><a id="link" href="https://example.com/target?utm_source=fixture">Panel link</a><img id="image" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2260%22 height=%2260%22%3E%3Crect width=%2260%22 height=%2260%22 fill=%22blue%22/%3E%3C/svg%3E">';
const server = http.createServer((_request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end(html);
});
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function wait(check, label) {
  const end = Date.now() + 5000;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await pause(50);
  }
  throw Error('Timed out: ' + label);
}
let lastMenu,
  lastPopup,
  win,
  view,
  available = true;
const open = [];
const output = [];
// Verify the clipboard destination without replacing the user's clipboard.
const copied = [];
const writeText = clipboard.writeText;
clipboard.writeText = (value) => copied.push(value);
const build = Menu.buildFromTemplate.bind(Menu);
Menu.buildFromTemplate = (template) => {
  const menu = build(template),
    popup = menu.popup.bind(menu);
  menu.popup = (options) => {
    lastMenu = menu;
    lastPopup = options;
    return popup(options);
  };
  return menu;
};
function item(menu, label) {
  for (const entry of menu.items) {
    if (entry.label === label) return entry;
    if (entry.submenu) {
      const nested = item(entry.submenu, label);
      if (nested) return nested;
    }
  }
}
async function choose(menu, label, owner) {
  const entry = item(menu, label);
  assert(entry && entry.enabled, 'Enabled native action: ' + label);
  menu.closePopup();
  await pause(100);
  entry.click(entry, owner, {});
  await pause(50);
}
async function rightClick(selector) {
  lastMenu = undefined;
  const wc = view.webContents;
  const point =
    selector === 'body'
      ? { x: 450, y: 610 }
      : await wc.executeJavaScript(
          `(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView();const r=e.getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`,
        );
  const owner = BrowserWindow.fromWebContents(wc);
  owner.show();
  owner.focus();
  wc.focus();
  await pause(150);
  wc.sendInputEvent({
    type: 'mouseDown',
    button: 'right',
    clickCount: 1,
    ...point,
  });
  wc.sendInputEvent({
    type: 'mouseUp',
    button: 'right',
    clickCount: 1,
    ...point,
  });
  return wait(() => lastMenu, 'native panel context-menu event');
}
const deadline = setTimeout(() => {
  console.error('Panel menu fixture deadline');
  app.exit(1);
}, 30000);
app.on('window-all-closed', () => {});
app
  .whenReady()
  .then(async () => {
    await esbuild.build(buildOptions);
    ({ attachPanelContextMenu } = require(
      path.join(root, 'shellContextMenu.js'),
    ));
    ({ registerSidebarPanelWindow, sidebarPanelsFor } = require(
      path.join(root, 'sidebarPanels.js'),
    ));
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    win = new BrowserWindow({
      show: true,
      width: 900,
      height: 750,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    await win.loadURL(
      'data:text/html,<input id="behind" value="Main tab draft">',
    );
    registerSidebarPanelWindow(win);
    const host = sidebarPanelsFor(win);
    host.register({
      info: { id: 'fixture', title: 'Web page', kind: 'feature' },
      contentKey: 'page',
      available: () => available,
      createView: () => {
        view = new WebContentsView({
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            backgroundThrottling: false,
          },
        });
        attachPanelContextMenu(
          view.webContents,
          (url) => open.push(url),
          () => available && view.getVisible(),
          () => [
            {
              label: 'Panel action',
              submenu: [
                { label: 'Nested action', click: () => output.push('clicked') },
              ],
            },
            new (require('electron').MenuItem)({
              label: 'Native extension action',
              click: () => output.push('native'),
            }),
          ],
        );
        return view;
      },
    });
    host.activate('fixture');
    host.layout('fixture', { x: 350, y: 0, width: 500, height: 650 });
    await view.webContents.loadURL(
      `http://127.0.0.1:${server.address().port}/one`,
    );
    let menu = await rightClick('body');
    assert(
      item(menu, 'Reload') &&
        item(menu, 'Save Page As…') &&
        item(menu, 'Print…'),
    );
    assert.equal(lastPopup.frame, view.webContents.mainFrame);
    assert.equal(lastPopup.window, win);
    menu.closePopup();
    await view.webContents.executeJavaScript(`(()=>{
      const field=document.createElement('input');
      field.id='password';field.type='password';field.maxLength=20;
      document.body.prepend(field);window.passwordEvents=[];
      for(const event of ['input','change'])field.addEventListener(event,()=>window.passwordEvents.push(event));
    })()`);
    menu = await rightClick('#password');
    await choose(menu, 'Generate password', win);
    await wait(
      () =>
        view.webContents.executeJavaScript(
          'document.querySelector("#password").value.length===20',
        ),
      'generated password fill',
    );
    assert.deepEqual(
      await view.webContents.executeJavaScript('window.passwordEvents'),
      ['input', 'change'],
    );
    assert.equal(copied.length, 0);
    menu = await rightClick('body');
    await choose(menu, 'Generate password', win);
    await wait(
      () => copied.length === 1,
      'generated password clipboard destination',
    );
    assert.equal(copied[0].length, 24);
    await view.webContents.executeJavaScript(
      'document.querySelector("#field").focus();document.querySelector("#field").select();',
    );
    menu = await rightClick('#field');
    await choose(menu, 'Select All', win);
    assert.equal(
      await view.webContents.executeJavaScript(
        'document.querySelector("#field").selectionEnd',
      ),
      11,
    );
    assert.equal(
      await win.webContents.executeJavaScript(
        'document.querySelector("#behind").value',
      ),
      'Main tab draft',
    );
    menu = await rightClick('#link');
    assert(item(menu, 'Open Link in New Tab'));
    assert(!item(menu, 'Open Link in New Group'));
    await choose(menu, 'Open Link in New Tab', win);
    assert.equal(open.at(-1), 'https://example.com/target?utm_source=fixture');
    menu = await rightClick('#image');
    assert(item(menu, 'Copy Image'));
    menu.closePopup();
    await view.webContents.loadURL(
      `http://127.0.0.1:${server.address().port}/two`,
    );
    menu = await rightClick('body');
    assert(item(menu, 'Back').enabled);
    await choose(menu, 'Back', win);
    await wait(
      () => view.webContents.getURL().endsWith('/one'),
      'panel history navigation',
    );
    assert(
      win.webContents.getURL().startsWith('data:'),
      'History must not navigate the main tab',
    );
    menu = await rightClick('#link');
    menu.closePopup();
    const dockedAction = item(menu, 'Open Link in New Tab');
    host.undock('fixture');
    await wait(
      () => BrowserWindow.fromWebContents(view.webContents) !== win,
      'floating native owner',
    );
    const floating = BrowserWindow.fromWebContents(view.webContents);
    dockedAction.click(dockedAction, win, {});
    assert.equal(
      open.length,
      1,
      'A menu from the previous native owner must be stale',
    );
    menu = await rightClick('#link');
    assert.equal(lastPopup.window, floating);
    const stale = item(menu, 'Open Link in New Tab');
    menu.closePopup();
    available = false;
    stale.click(stale, floating, {});
    assert.equal(open.length, 1);
    available = true;
    menu = await rightClick('body');
    menu.closePopup();
    const nested = item(menu, 'Panel action').submenu.items[0],
      native = item(menu, 'Native extension action');
    await view.webContents.loadURL(
      `http://127.0.0.1:${server.address().port}/two`,
    );
    nested.click(nested, floating, {});
    native.click(native, floating, {});
    assert.deepEqual(output, []);
    host.dock('fixture');
    host.layout('fixture', { x: 350, y: 0, width: 500, height: 650 });
    menu = await rightClick('#link');
    menu.closePopup();
    const hidden = item(menu, 'Open Link in New Tab');
    host.close('fixture');
    hidden.click(hidden, win, {});
    assert.equal(open.length, 1);
    console.log(
      'PASS: native right-click page/link/image/edit menus, generated password fill and clipboard destination, panel history, docked/floating owners, retained main tab, and stale nested/extension/hidden actions',
    );
  })
  .then(() => app.quit())
  .catch((error) => {
    console.error(error.message);
    app.exit(1);
  })
  .finally(() => {
    clearTimeout(deadline);
    clipboard.writeText = writeText;
    server.closeAllConnections();
    server.close();
    for (const window of BrowserWindow.getAllWindows()) window.destroy();
    if (!process.env.KUDIUM_PANEL_MENU_ROOT)
      fs.rmSync(root, { recursive: true, force: true });
  });
