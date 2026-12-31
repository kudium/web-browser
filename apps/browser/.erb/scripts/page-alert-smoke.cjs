// Run through background-electron.cjs with a generated site-developer preload.
const {
  app,
  BrowserWindow,
  ipcMain,
  session,
  nativeTheme,
} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-reminders-'));
app.setPath('userData', root);
app.setPath('sessionData', root);
const out = process.env.KUDIUMBROWSER_SMOKE_OUTPUT || root;
fs.mkdirSync(out, { recursive: true });
require('esbuild').buildSync({
  entryPoints: ['src/main/pageAlerts.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron'],
  outfile: path.join(root, 'alerts.js'),
});
const { observePageAlerts } = require(path.join(root, 'alerts.js'));
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.on('will-quit', () =>
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 }),
);
setTimeout(() => app.exit(1), 40000);
app
  .whenReady()
  .then(async () => {
    const target = session.fromPartition('reminder');
    const origin = 'https://calendar.google.com';
    const eventURL = origin + '/calendar/u/0/event?eid=fixture';
    const meet = 'https://meet.google.com/abc-defg-hij';
    target.protocol.handle(
      'https',
      () =>
        new Response(
          `<div data-eventid="fixture"><span>Atlas product review</span><a href="${eventURL}">Details</a><a href="${meet}">Meeting</a></div>`,
          { headers: { 'Content-Type': 'text/html' } },
        ),
    );
    for (const channel of [
      'page-translation', 'personal-data-autofill-popup-position',
      'personal-data-autofill-position', 'personal-data-autofill-enabled',
      'personal-data-autofill-focus',
    ]) ipcMain.handle(channel, () => false);
    ipcMain.on('site-developer-config', (e) => {
      e.returnValue = null;
    });
    const host = new BrowserWindow({ show: false, width: 940, height: 640 });
    const calendar = new BrowserWindow({
      show: false,
      webPreferences: {
        session: target,
        preload: path.resolve(process.argv.at(-1)),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        disableDialogs: true,
      },
    });
    let opened;
    const stop = observePageAlerts(calendar.webContents, () => ({
      owner: host,
      open: (url) => {
        opened = url;
      },
    }));
    const run = (code) => calendar.webContents.executeJavaScript(code);
    await calendar.loadURL(origin + '/calendar/u/0/r/day');
    assert(
      await run(
        '!alert.toString().includes("[native code]") && confirm.toString().includes("[native code]")',
      ),
    );
    host.show();
    host.focus();
    host.webContents.focus();
    for (const [width, theme] of [
      [940, 'light'],
      [320, 'dark'],
      [940, 'dark'],
      [320, 'light'],
    ]) {
      host.setSize(width, 640);
      nativeTheme.themeSource = theme;
      opened = undefined;
      await run('alert("Atlas product review is starting at 1:30pm.")');
      for (let i = 0; i < 50 && !host.getChildWindows()[0]?.isVisible(); i++)
        await wait(60);
      const toast = host.getChildWindows()[0];
      assert(
        toast?.isVisible(),
        'A background Calendar alert must show a toast',
      );
      const view = (code) => toast.webContents.executeJavaScript(code);
      assert.deepEqual(
        await view(
          'Array.from(document.querySelectorAll(".action"),b=>b.textContent)',
        ),
        ['Join Meet', 'Open event'],
      );
      assert(
        host.webContents.isFocused(),
        'The toast must leave focus on the foreground page',
      );
      const point = await view(
        '(()=>{const b=document.querySelector(".action"),r=b.getBoundingClientRect();return {x:Math.round(r.x+8),y:Math.round(r.y+8)}})()',
      );
      toast.webContents.sendInputEvent({ type: 'mouseMove', ...point });
      await view('document.querySelectorAll(".action")[1].focus();undefined');
      await wait(150);
      assert(await view('document.documentElement.scrollWidth<=innerWidth'));
      fs.writeFileSync(
        path.join(out, `calendar-${width}-${theme}.png`),
        (await toast.capturePage()).toPNG(),
      );
      await view(
        `document.querySelectorAll('.action')[${width === 940 ? 1 : 0}].click();undefined`,
      ).catch(() => {});
      await wait(100);
      assert.equal(opened, width === 940 ? eventURL : meet);
    }
    // Two occurrences with the same name must never resolve to a guessed meeting.
    await run(`document.body.appendChild(document.querySelector('[data-eventid]').cloneNode(true));
      alert("Atlas product review is starting at 1:30pm.");`);

    await wait(450);
    const toast = host.getChildWindows()[0];
    assert.equal(
      await toast.webContents.executeJavaScript(
        'document.querySelector(".action").innerText',
      ),
      'Open Calendar',
    );
    await wait(15500);
    assert(toast.isDestroyed(), 'Reminder auto-dismissed');
    stop();
    console.log(
      'PASS: background Calendar, focus, event and meeting actions, fallback and auto-dismissal',
    );
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
