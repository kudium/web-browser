// Invoked by native-autofill-menu-smoke.cjs --shortcut. Empty synthetic fields,
// isolated preload/profile and actual production popup/native menu code.
const { app, BrowserWindow, Menu, ipcMain, nativeTheme } = require('electron');
const esbuild = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const assert = require('node:assert/strict');
const root = process.env.KUDIUM_NATIVE_AUTOFILL_ROOT;
assert(
  root &&
    path.dirname(root) === os.tmpdir() &&
    path.basename(root).startsWith('kudium-native-autofill-'),
);
const evidence = process.env.KUDIUM_NATIVE_AUTOFILL_EVIDENCE;
const project = path.resolve(__dirname, '../..');
fs.mkdirSync(evidence, { recursive: true });
app.setPath('userData', path.join(root, 'profile'));
const probe = require(path.join(root, 'capture.node'));
app.on('will-quit', () => probe.restoreCursor());
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const server = http.createServer((_request, response) =>
  response.end(
    '<!doctype html><style>:root{color-scheme:light dark}body{font:15px system-ui;margin:24px}input{box-sizing:border-box;width:calc(100vw - 48px);height:40px;font:inherit;padding:8px}label{display:block;margin-bottom:8px}</style><label>Email</label><input type="email" autocomplete="email">',
  ),
);
let win,
  menu,
  allow = true,
  requests = 0;
const build = Menu.buildFromTemplate.bind(Menu);
Menu.buildFromTemplate = (template) => {
  menu = build(template);
  return menu;
};
const deadline = setTimeout(() => {
  console.error('Native shortcut fixture deadline');
  app.exit(1);
}, 45000);
app
  .whenReady()
  .then(async () => {
    await esbuild.build({
      entryPoints: [path.join(project, 'src/main/nativeAutofillMenu.ts')],
      bundle: true,
      platform: 'node',
      external: ['electron'],
      outfile: path.join(root, 'native.cjs'),
    });
    const { openNativeAutofillMenu } = require(path.join(root, 'native.cjs'));
    await esbuild.build({
      stdin: {
        contents: `
      import {contextBridge, ipcRenderer} from 'electron';
      import {installPersonalDataAutofill} from './src/browser/personalDataAutofill';
      import {personalDataMatching} from './src/browser/personalDataMatching';
      let shadow; const attach=HTMLElement.prototype.attachShadow;
      HTMLElement.prototype.attachShadow=function(init){shadow=attach.call(this,init);return shadow};
      const records=Array.from({length:20},(_,i)=>({id:'fixture-'+i,kind:'profile',title:'Personal Profile',fields:[{name:'Email',value:'fixture'+i+'@example.test',fieldIndex:0}]}));
      installPersonalDataAutofill({
        invoke:async(channel,point)=>channel==='personal-data-autofill-native-menu'?ipcRenderer.invoke('fixture-native-menu',point):channel.endsWith('enabled')?true:channel.endsWith('focus')?{nativeAutofill:true}:channel.endsWith('records')?records:null,
        on:()=>{},
      },personalDataMatching.score);
      contextBridge.exposeInMainWorld('fixture',{
        open:()=>{document.querySelector('input').blur();document.querySelector('input').focus()},
        state:()=>{if(!shadow?.host.isConnected)return null;const button=shadow.querySelector('.native-autofill'),panel=shadow.querySelector('.panel');if(!button||!panel)return null;const r=button.getBoundingClientRect(),p=panel.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2,disabled:button.disabled,visibility:panel.style.visibility,text:panel.textContent,focused:shadow.activeElement===button,visible:r.top>=p.top&&r.bottom<=p.bottom}},
        header:()=>{const b=shadow.querySelector('.native-autofill'),h=shadow.querySelector('.header'),r=b.getBoundingClientRect();return b.parentElement.className==='header-actions'&&b.nextElementSibling.getAttribute('aria-label')==='Manage Personal Data'&&r.width===26&&r.height===26&&h.contains(b)&&!shadow.querySelector('.panel>.native-autofill')},
        keyboard:()=>{shadow.querySelector('[aria-label="Close Personal Data"]').focus()},
      });
    `,
        resolveDir: project,
      },
      bundle: true,
      platform: 'node',
      external: ['electron'],
      outfile: path.join(root, 'preload.cjs'),
    });
    ipcMain.handle('fixture-native-menu', async (event, point) => {
      requests += 1;
      // Delay only the fixture to inspect pending UI, then run the real helper.
      await pause(180);
      return openNativeAutofillMenu(
        event.sender,
        event.senderFrame,
        point,
        () => allow,
      );
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    win = new BrowserWindow({
      show: true,
      width: 700,
      height: 600,
      useContentSize: true,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        preload: path.join(root, 'preload.cjs'),
      },
    });
    const js = (code) => win.webContents.executeJavaScript(code);
    async function wait(check, label) {
      for (let attempt = 0; attempt < 80; attempt += 1) {
        const value = await check();
        if (value) return value;
        await pause(25);
      }
      throw new Error('Timed out: ' + label);
    }
    const click = (point) => {
      win.webContents.sendInputEvent({
        type: 'mouseDown',
        button: 'left',
        clickCount: 1,
        x: Math.round(point.x),
        y: Math.round(point.y),
      });
      win.webContents.sendInputEvent({
        type: 'mouseUp',
        button: 'left',
        clickCount: 1,
        x: Math.round(point.x),
        y: Math.round(point.y),
      });
    };
    for (const theme of ['light', 'dark'])
      for (const width of [700, 360]) {
        const name = `${theme}-${width}`;
        nativeTheme.themeSource = theme;
        win.setContentSize(width, 600);
        await win.loadURL('http://127.0.0.1:' + server.address().port + '/');
        win.show();
        app.focus({ steal: true });
        win.focus();
        win.webContents.focus();
        await js('window.fixture.open()');
        const state = await wait(
          () => js('window.fixture.state()'),
          'popup shortcut',
        );
        assert(state.visible, 'Shortcut stays visible with long suggestions');
        assert(
          await js(`window.fixture.header()`),
          'Compact shortcut precedes Settings without a footer',
        );
        await pause(120);
        fs.writeFileSync(
          path.join(evidence, name + '-popup.png'),
          (await win.webContents.capturePage()).toPNG(),
        );
        win.webContents.sendInputEvent({
          type: 'mouseMove',
          x: Math.round(state.x),
          y: Math.round(state.y),
        });
        await pause(80);
        fs.writeFileSync(
          path.join(evidence, name + '-hover.png'),
          (await win.webContents.capturePage()).toPNG(),
        );
        await js('window.fixture.keyboard()');
        win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Home' });
        win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Home' });
        win.webContents.sendInputEvent({
          type: 'keyDown',
          keyCode: 'ArrowDown',
        });
        win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'ArrowDown' });
        await pause(40);
        assert(
          (await js('window.fixture.state()')).focused,
          'Home focuses the native header button',
        );
        fs.writeFileSync(
          path.join(evidence, name + '-focus.png'),
          (await win.webContents.capturePage()).toPNG(),
        );
        allow = false;
        click(state);
        await wait(
          async () =>
            (await js('window.fixture.state()'))?.text.includes(
              'Unable to open macOS AutoFill',
            ),
          'unavailable state',
        );
        await pause(120);
        fs.writeFileSync(
          path.join(evidence, name + '-error.png'),
          (await win.webContents.capturePage()).toPNG(),
        );
        assert((await js('window.fixture.state()')).focused, 'Failure restores shortcut focus for retry');
        allow = true;
        menu = undefined;
        const before = requests;
        click(await js('window.fixture.state()'));
        await pause(40);
        const pending = await js('window.fixture.state()');
        assert(pending.disabled && pending.visibility === 'hidden');
        assert.equal(
          await js('document.activeElement===document.querySelector("input")'),
          true,
        );
        await wait(() => menu, 'native menu');
        await pause(120);
        assert.equal(requests, before + 1);
        assert.equal(await js('window.fixture.state()'), null);
        assert(probe.capture(path.join(evidence, name + '-native-menu')) > 0);
        probe.hoverAutoFill();
        await pause(500);
        let count = probe.capture(
          path.join(evidence, name + '-native-submenu'),
        );
        if (count < 2) {
          probe.openWithKeyboard();
          await pause(300);
          count = probe.capture(path.join(evidence, name + '-native-submenu'));
        }
        assert(count >= 2, 'System submenu opened');
        menu.closePopup();
        await pause(80);
        assert.equal(await js('document.querySelector("input").value'), '');
        assert.equal(
          await js('document.activeElement===document.querySelector("input")'),
          true,
        );
      }
    fs.writeFileSync(
      path.join(evidence, 'shortcut-results.json'),
      JSON.stringify(
        {
          cases: 4,
          electron: process.versions.electron,
          passwordPickerOpened: false,
          credentialsRead: false,
        },
        null,
        2,
      ),
    );
    console.log(
      JSON.stringify({
        cases: 4,
        evidence,
        emptyFields: true,
        passwordPickerOpened: false,
      }),
    );
    clearTimeout(deadline);
    server.close();
    win.destroy();
    app.quit();
    return null;
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
