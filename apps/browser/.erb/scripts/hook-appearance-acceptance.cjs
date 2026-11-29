const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const { BrowserWindow } = require('electron');
module.exports = async ({ main, evaluate, out, url, api }) => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (check) => {
    for (let i = 0; i < 120; i++) {
      if (await check()) return;
      await wait(50);
    }
    throw Error('Hook appearance UI timed out');
  };
  const tab = {
    id: 'appearance-page',
    name: 'Visual fixture',
    url: url + '/favorite-theme',
    sessionId: 'appearance-fixture',
    sessionName: 'Atlas Studio',
    spaceId: 'default',
    icon: '',
  };
  await evaluate(
    main,
    `localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify([tab]))});localStorage.setItem('user_last_app_id','appearance-page');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify([{ id: 'default', name: 'Personal', color: 'iris', folders: [], selectedAppId: 'appearance-page' }]))});undefined`,
  );
  await main.reload();
  await until(() =>
    evaluate(
      main,
      `document.getElementById('page-tab-appearance-page')?.getAttribute('aria-selected')==='true'`,
    ),
  );
  await evaluate(
    main,
    `document.querySelector('.recommendation-later')?.click();undefined`,
  );
  main.show();
  main.focus();
  const binding = {
    source: main.webContents,
    owner: main,
    groupId: 'appearance-fixture',
    token: 'fixture',
    hookId: 'appearance',
    authorized: () => !main.isDestroyed(),
  };
  api.setHookVisual(binding, 'appearance', {
    target: 'frame',
    background: { color: '#243b38' },
  });
  await until(() =>
    evaluate(
      main,
      `getComputedStyle(document.querySelector('.workspace')).backgroundColor==='rgb(36, 59, 56)'`,
    ),
  );
  api.setHookVisual(binding, 'decoration', {
    id: 'scene',
    target: 'space',
    renderer: 'canvas',
    size: { width: 64, height: 64 },
    script:
      "window.framesRendered=0;const ctx=scene.canvas.getContext('2d');function draw(){framesRendered++;ctx.fillStyle='#eda655';ctx.fillRect(8,8,48,48);requestAnimationFrame(draw)}requestAnimationFrame(draw);",
  });
  let child;
  await until(() => {
    child = BrowserWindow.getAllWindows().find(
      (w) => w.getParentWindow() === main,
    );
    return child?.isVisible();
  });
  await until(() =>
    child.webContents.executeJavaScript('window.framesRendered>2'),
  );
  assert.equal(
    await evaluate(
      main,
      `getComputedStyle(document.querySelector('.hook-decoration')).pointerEvents`,
    ),
    'none',
  );
  await evaluate(
    main,
    `document.querySelector('.sidebar-header-toggle').click();undefined`,
  );
  await until(() => !child.isVisible());
  await evaluate(
    main,
    `document.querySelector('.sidebar-header-toggle').click();undefined`,
  );
  await until(() => child.isVisible());
  fs.writeFileSync(
    path.join(out, 'hook-appearance-main.png'),
    (await main.capturePage()).toPNG(),
  );
  await evaluate(
    main,
    `window.electron.hookVisuals.request({action:'reset'});undefined`,
  );
  await until(() =>
    evaluate(
      main,
      `!document.querySelector('style[data-hook-appearance]')?.textContent`,
    ),
  );
  assert(child.isDestroyed(), 'Reset destroys the private renderer');
  console.log(
    'PASS hook appearance UI: actual frame background, transparent scene slot, hidden/reopened sidebar, native pause/resume, trusted reset and scene teardown.',
  );
};
