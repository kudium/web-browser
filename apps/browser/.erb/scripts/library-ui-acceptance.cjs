const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

module.exports = async ({ main, evaluate, out, url, runtimeDir, create }) => {
  const downloads = require(path.join(runtimeDir, 'downloads.js'));
  const records = Array.from({ length: 60 }, (_, i) => {
    const name = `Quarterly report ${String(i + 1).padStart(2, '0')} with a long descriptive filename.txt`;
    const filename = path.join(runtimeDir, name);
    fs.writeFileSync(filename, 'fixture');
    return {
      id: `download-${i}`,
      name,
      path: filename,
      mime: 'text/plain',
      aiManaged: i % 2 === 0,
      startedAt: Date.now() - i * 1000,
      endedAt: Date.now(),
      receivedBytes: 7,
      totalBytes: 7,
      state: 'completed',
      paused: false,
    };
  });
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(
    path.join(app.getPath('userData'), 'download-history.json'),
    JSON.stringify(records),
  );
  downloads.registerDownloadLibrary(
    () => {},
    (c) => BrowserWindow.getAllWindows().some((w) => w.webContents === c),
  );
  await require(path.join(runtimeDir, 'history.js')).importBrowsingHistory(
    records.map((r, i) => ({
      url: `${url}/research/${i}`,
      title: `Research page ${i + 1} with a long descriptive title`,
      visitedAt: r.startedAt,
    })),
    'fixture',
  );
  const archived = records.map((r, i) => ({
    id: `archive-${i}`,
    name: `Archived page ${i + 1} with a long title`,
    url: `${url}/archive/${i}`,
    icon: '',
    archived: true,
    groupDisplay: 'folder',
    sessionId: `archive-group-${Math.floor(i / 2)}`,
    sessionName: `Project ${Math.floor(i / 2) + 1} with a long group name`,
    spaceId: 'default',
  }));
  await evaluate(
    main,
    `localStorage.setItem('user_apps',JSON.stringify([...JSON.parse(localStorage.getItem('user_apps')||'[]'),...${JSON.stringify(archived)}]));undefined`,
  );
  await main.reload();
  const until = async (expression, win = main) => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(win, expression)) return;
      await wait(30);
    }
    throw new Error('Library layout timed out: ' + expression);
  };
  await until(`!!document.querySelector('.system-space-button')`);
  await evaluate(
    main,
    `document.querySelector('.onboarding-skip')?.click();document.querySelector('.space-downloads-button').click();undefined`,
  );
  await until(
    `document.querySelectorAll('.recent-downloads-popover .download-library-row').length===5`,
  );
  await until(`!document.querySelector('[aria-label="60 new downloads"]')`);
  assert.equal(
    await evaluate(main, `document.querySelectorAll('.recent-downloads-popover .download-library-row').length`),
    5,
    'Viewing downloads clears the badge without dismissing the popup',
  );
  const nativeDrags = [];
  const originalDrag = main.webContents.startDrag;
  main.webContents.startDrag = (options) => nativeDrags.push(options);
  await evaluate(
    main,
    `document.querySelector('.recent-downloads-popover .download-library-row').dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true}));undefined`,
  );
  for (let i = 0; i < 100 && !nativeDrags.length; i++) await wait(20);
  assert.equal(nativeDrags.length, 1, 'Popover starts a native file drag');
  assert(
    fs.statSync(nativeDrags[0].file).isFile() && !nativeDrags[0].icon.isEmpty(),
  );
  for (const theme of ['light', 'dark']) {
    await evaluate(
      main,
      `document.querySelectorAll('.radix-themes').forEach(e=>{e.classList.remove('light','dark');e.classList.add('${theme}')});undefined`,
    );
    await wait(180);
    const popup = await evaluate(
      main,
      `(()=>{const r=document.querySelector('.recent-downloads-popover').getBoundingClientRect();return {x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.width),height:Math.ceil(r.height)}})()`,
    );
    fs.writeFileSync(
      path.join(out, `recent-downloads-${theme}.png`),
      (await main.capturePage(popup)).toPNG(),
    );
  }
  await evaluate(
    main,
    `document.querySelector('.recent-downloads-view-all').click();undefined`,
  );
  await until(`document.querySelectorAll('.download-library-row').length===60`);
  await evaluate(
    main,
    `document.querySelector('.system-space-button').click();undefined`,
  );
  await until(`!!document.querySelector('.space-downloads-button')`);
  await evaluate(main, `document.querySelector('.space-downloads-button').click();undefined`);
  await until(`document.querySelectorAll('.download-library-row').length===60`);
  assert.equal(
    await evaluate(main, `!!document.querySelector('.recent-downloads-popover')`),
    false,
    'Without unseen downloads the footer opens the full Downloads space',
  );
  if (!main.webContents.debugger.isAttached())
    main.webContents.debugger.attach('1.3');
  await main.webContents.debugger.sendCommand('DOM.enable');
  await main.webContents.debugger.sendCommand('CSS.enable');
  const measured = [];
  for (const theme of ['light', 'dark'])
    for (const width of [240, 360])
      for (const kind of ['downloads', 'history', 'archive']) {
        await evaluate(
          main,
          `(()=>{document.querySelectorAll('.radix-themes').forEach(e=>{e.classList.remove('light','dark');e.classList.add('${theme}')});const s=document.querySelector('.workspace-sidebar');s.style.width='${width}px';s.style.maxWidth='none';document.getElementById('system-${kind}-tab').click();})()`,
        );
        const list =
          kind === 'downloads'
            ? '.download-library-list'
            : kind === 'history'
              ? '.history-sidebar-list'
              : '.archive-sidebar-list';
        const row =
          kind === 'downloads'
            ? '.download-library-row'
            : kind === 'history'
              ? '.history-sidebar-row'
              : '.archive-group-header';
        await until(`document.querySelector('${list}')?.children.length>0`);
        if (kind === 'archive') {
          await evaluate(
            main,
            `document.querySelector('.archive-group-toggle').click();undefined`,
          );
          await until(
            `document.querySelectorAll('.archive-group-tabs .app-row').length===2`,
          );
        }
        await wait(180);
        await evaluate(
          main,
          `document.querySelector('.onboarding-skip')?.click();undefined`,
        );
        assert.equal(
          await evaluate(
            main,
            `getComputedStyle(document.querySelector('.workspace-sidebar')).backgroundColor`,
          ),
          theme === 'light' ? 'rgb(245, 246, 247)' : 'rgb(36, 39, 42)',
          'Library uses a neutral surface',
        );
        const geometry = await evaluate(
          main,
          `(()=>{const p=document.getElementById('system-space-panel'),l=document.querySelector('${list}'),r=document.querySelector('${row}'),b=l.getBoundingClientRect();l.scrollTop=0;document.activeElement?.blur();return {height:l.clientHeight,scrollHeight:l.scrollHeight,rowHeight:r.getBoundingClientRect().height,overflow:p.scrollWidth>p.clientWidth+1,x:b.x+b.width/2,y:b.y+b.height/2,headerY:document.querySelector('.library-panel-header').getBoundingClientRect().y}})()`,
        );
        assert(
          geometry.height > 60 && geometry.scrollHeight > geometry.height,
          kind + ' has a bounded scrolling viewport',
        );
        assert(geometry.rowHeight <= 40, kind + ' rows stay compact');
        assert(!geometry.overflow, kind + ' fits a narrow sidebar');
        app.focus({ steal: true });
        main.focus();
        main.webContents.focus();
        await main.webContents.debugger.sendCommand(
          'Input.dispatchMouseEvent',
          {
            type: 'mouseWheel',
            x: geometry.x,
            y: geometry.y,
            deltaX: 0,
            deltaY: 500,
          },
        );
        await until(`document.querySelector('${list}').scrollTop>0`);
        await wait(250);
        assert.equal(
          await evaluate(
            main,
            `document.querySelector('.library-panel-header').getBoundingClientRect().y`,
          ),
          geometry.headerY,
          'Header stays fixed during scrolling',
        );
        await evaluate(
          main,
          `(()=>{const l=document.querySelector('${list}');l.scrollTop=l.scrollHeight;})()`,
        );
        assert(
          await evaluate(
            main,
            `(()=>{const l=document.querySelector('${list}');return Math.abs(l.scrollHeight-l.clientHeight-l.scrollTop)<2})()`,
          ),
          kind + ' reaches the end',
        );
        await evaluate(
          main,
          `document.querySelector('${list}').scrollTop=0;undefined`,
        );
        await wait(60);
        const title =
          kind === 'downloads'
            ? '.download-library-copy'
            : kind === 'history'
              ? '.history-sidebar-row > button:not(.rt-IconButton)'
              : '.archive-group-toggle';
        const boundsBefore = await evaluate(
          main,
          `document.querySelector('${title}').getBoundingClientRect().width`,
        );
        const point = await evaluate(
          main,
          `(()=>{const r=document.querySelector('${row}').getBoundingClientRect();return {x:r.x+12,y:r.y+12}})()`,
        );
        await main.webContents.debugger.sendCommand(
          'Input.dispatchMouseEvent',
          { type: 'mouseMoved', x: 1100, y: 10 },
        );
        await main.webContents.debugger.sendCommand(
          'Input.dispatchMouseEvent',
          { type: 'mouseMoved', ...point },
        );
        await wait(220);
        const actions =
          kind === 'downloads'
            ? '.download-library-actions'
            : kind === 'history'
              ? '.history-sidebar-row > .rt-IconButton'
              : '.archive-group-header > .rt-Button';
        const documentNode =
          await main.webContents.debugger.sendCommand('DOM.getDocument');
        const hoverNode = await main.webContents.debugger.sendCommand(
          'DOM.querySelector',
          { nodeId: documentNode.root.nodeId, selector: row },
        );
        await main.webContents.debugger.sendCommand('CSS.forcePseudoState', {
          nodeId: hoverNode.nodeId,
          forcedPseudoClasses: ['hover'],
        });
        assert.equal(
          await evaluate(
            main,
            `getComputedStyle(document.querySelector('${actions}')).opacity`,
          ),
          '1',
          'Hover reveals actions',
        );
        assert.equal(
          await evaluate(
            main,
            `document.querySelector('${title}').getBoundingClientRect().width`,
          ),
          boundsBefore,
          'Hover does not shrink titles',
        );
        await main.webContents.debugger.sendCommand('CSS.forcePseudoState', {
          nodeId: hoverNode.nodeId,
          forcedPseudoClasses: [],
        });
        const focus = kind === 'downloads' ? '.download-library-open' : title;
        await evaluate(
          main,
          `document.querySelector('${focus}').focus();undefined`,
        );
        await main.webContents.debugger.sendCommand(
          'Input.dispatchMouseEvent',
          { type: 'mouseMoved', x: 1100, y: 10 },
        );
        await wait(150);
        assert.equal(
          await evaluate(
            main,
            `getComputedStyle(document.querySelector('${actions}')).opacity`,
          ),
          '1',
          'Keyboard focus reveals actions',
        );
        assert.equal(
          await evaluate(
            main,
            `getComputedStyle(document.querySelector('${focus}')).backgroundColor`,
          ),
          'rgba(0, 0, 0, 0)',
          'Primary button stays transparent',
        );
        const bounds = await evaluate(
          main,
          `(()=>{const r=document.querySelector('.workspace-sidebar').getBoundingClientRect();return {x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.width),height:Math.ceil(r.height)}})()`,
        );
        fs.writeFileSync(
          path.join(out, `library-${kind}-${theme}-${width}.png`),
          (await main.capturePage(bounds)).toPNG(),
        );
        measured.push({ kind, theme, width, ...geometry });
      }
  await evaluate(
    main,
    `document.getElementById('system-archive-tab').dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}));undefined`,
  );
  await until(
    `document.getElementById('system-downloads-tab').getAttribute('aria-selected')==='true' && document.activeElement.id==='system-downloads-tab'`,
  );
  await evaluate(
    main,
    `document.querySelector('.download-library-row').dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true}));undefined`,
  );
  for (let i = 0; i < 100 && nativeDrags.length < 2; i++) await wait(20);
  assert.equal(
    nativeDrags.length,
    2,
    'Downloads space starts the same native file drag',
  );
  main.webContents.startDrag = originalDrag;
  const standalone = await create('downloads', 900, 650);
  await until(
    `document.querySelectorAll('.download-library-row').length===60`,
    standalone,
  );
  assert(
    await evaluate(
      standalone,
      `(()=>{const l=document.querySelector('.download-library-list');l.scrollTop=l.scrollHeight;return l.clientHeight>0 && l.scrollTop>0 && Math.abs(l.scrollHeight-l.clientHeight-l.scrollTop)<2})()`,
    ),
    'Standalone production Downloads scrolls to the end',
  );
  fs.writeFileSync(
    path.join(out, 'library-layout-results.json'),
    JSON.stringify(measured, null, 2),
  );
  console.log(
    'PASS: 60 downloads, 60 history entries, 30 archived groups; native wheel scrolling, fixed headers, compact rows, full-width labels, light/dark and narrow/normal layouts; standalone Downloads scrolling. Evidence: ' +
      out,
  );
};
