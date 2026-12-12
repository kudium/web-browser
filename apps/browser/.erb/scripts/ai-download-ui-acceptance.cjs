const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { app } = require('electron');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

module.exports = async ({ main, evaluate, out, url, runtimeDir }) => {
  const downloads = require(path.join(runtimeDir, 'downloads.js'));
  app.setPath('downloads', runtimeDir);
  require(path.join(runtimeDir, 'preferences.js')).updateBrowserPreferences({
    askDownloadLocation: false,
  });
  downloads.registerDownloadLibrary(
    () => {},
    (contents) => contents === main.webContents,
  );
  downloads.trackDownloads(main.webContents.session);
  const until = async (operation) => {
    for (let i = 0; i < 100; i++) {
      if (await operation()) return;
      await wait(50);
    }
    throw new Error('AI download UI timed out');
  };
  const animations = [];
  const observe = (_, win) => {
    if (win.getParentWindow() === main) animations.push(win);
  };
  app.on('browser-window-created', observe);
  main.show();
  app.focus({ steal: true });
  main.focus();
  await until(() => main.isFocused());
  for (const ai of [false, true]) {
    app.focus({ steal: true });
    main.focus();
    await until(() => main.isFocused());
    if (ai)
      downloads.authorizeAIDownloads(
        main.webContents,
        'fixture-agent',
        new AbortController().signal,
        () => true,
      );
    const previous = downloads.getDownloadHistory().length;
    main.webContents.downloadURL(url + '/download-fixture');
    await until(
      () =>
        downloads.getDownloadHistory().filter((r) => r.state === 'completed')
          .length ===
        previous + 1,
    );
    await until(() => animations.length === previous + 1);
    const overlay = animations.at(-1);
    await until(() =>
      overlay.webContents.getURL().startsWith('data:text/html'),
    );
    assert(
      await overlay.webContents.executeJavaScript(
        '!!document.getElementById("flight") && !!document.getElementById("ripple")',
      ),
      'Both sources use the native flight and ripple',
    );
    await wait(1700);
  }
  app.removeListener('browser-window-created', observe);
  downloads.releaseAIDownloads('fixture-agent');
  const records = downloads.getDownloadHistory();
  await evaluate(
    main,
    `document.querySelector('.onboarding-skip')?.click();undefined`,
  );
  await wait(200);
  assert.equal(records.filter((r) => r.aiManaged).length, 1);
  assert(fs.existsSync(records.find((r) => r.aiManaged).path));
  await evaluate(
    main,
    `document.querySelector('.space-downloads-button').click();undefined`,
  );
  await evaluate(main, `document.querySelector('.recent-downloads-view-all').click();undefined`);
  await until(() =>
    evaluate(
      main,
      `document.querySelectorAll('.download-sidebar-panel .download-library-row').length===2`,
    ),
  );
  const choose = (value) =>
    evaluate(
      main,
      `(()=>{const el=document.querySelector('[aria-label="Download source"]');el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('change',{bubbles:true}));})()`,
    );
  await choose('AI');
  await until(() =>
    evaluate(
      main,
      `document.querySelectorAll('.download-library-row').length===1 && document.querySelector('.download-library-row').textContent.includes('AI download')`,
    ),
  );
  await choose('User');
  await until(() =>
    evaluate(
      main,
      `document.querySelectorAll('.download-library-row').length===1 && !document.querySelector('.download-library-row').textContent.includes('AI download')`,
    ),
  );
  await choose('All');
  await until(() =>
    evaluate(
      main,
      `document.querySelectorAll('.download-library-row').length===2`,
    ),
  );
  for (const theme of ['light', 'dark'])
    for (const width of [240, 360]) {
      await evaluate(
        main,
        `(()=>{document.querySelectorAll('.radix-themes').forEach(el=>{el.classList.remove('light','dark');el.classList.add('${theme}')});const sidebar=document.querySelector('.workspace-sidebar');sidebar.style.width='${width}px';sidebar.style.maxWidth='none';})()`,
      );
      await wait(200);
      assert(
        await evaluate(
          main,
          `(()=>{const p=document.querySelector('.download-sidebar-panel');return p.scrollWidth<=p.clientWidth+1 && [...p.querySelectorAll('.download-library-toolbar select')].every(e=>e.getBoundingClientRect().right<=p.getBoundingClientRect().right+1)})()`,
        ),
        'Filters fit the sidebar at ' + width,
      );
      const positions = await evaluate(
        main,
        `(()=>{const r=document.querySelector('.download-library-row').getBoundingClientRect();return {x:r.x+12,y:r.y+12}})()`,
      );
      app.focus({ steal: true });
      main.focus();
      main.webContents.focus();
      main.webContents.sendInputEvent({ type: 'mouseMove', x: 0, y: 0 });
      if (!main.webContents.debugger.isAttached())
        main.webContents.debugger.attach('1.3');
      await main.webContents.debugger.sendCommand('Input.dispatchMouseEvent', {
        type: 'mouseMoved',
        x: positions.x,
        y: positions.y,
      });
      await wait(150);
      assert(
        await evaluate(
          main,
          `getComputedStyle(document.querySelector('.download-library-actions')).opacity==='1'`,
        ),
        'Hover reveals existing actions',
      );
      await evaluate(
        main,
        `document.querySelector('.download-library-open').focus();undefined`,
      );
      main.webContents.sendInputEvent({ type: 'mouseMove', x: 1100, y: 10 });
      await wait(150);
      assert(
        await evaluate(
          main,
          `getComputedStyle(document.querySelector('.download-library-actions')).opacity==='1'`,
        ),
        'Keyboard focus reveals existing actions',
      );
      const bounds = await evaluate(
        main,
        `(()=>{const r=document.querySelector('.workspace-sidebar').getBoundingClientRect();return {x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.width),height:Math.ceil(r.height)}})()`,
      );
      fs.writeFileSync(
        path.join(out, `ai-downloads-${theme}-${width}.png`),
        (await main.capturePage(bounds)).toPNG(),
      );
    }
  console.log(
    'PASS: real user and AI downloads, shared native animations, source filters, light/dark narrow sidebar, hover and keyboard actions. Evidence: ' +
      out,
  );
};
