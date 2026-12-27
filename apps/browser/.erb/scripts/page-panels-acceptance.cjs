/* Production renderer + live native pages: frames, page headers and splits. */
const assert = require('assert');
const fs = require('fs');
const { app, BrowserWindow } = require('electron');
const path = require('path');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const pages = {
  '/atlas': ['Spring identity', '#23443d', '#23443d', '#f3f1e8'],
  '/field': ['Signs that age well', '', '#f7f2e9', '#3a2f24'],
  '/white': ['A deliberately long page title for checking truncation', '', '#ffffff', '#1c1c1e'],
};

module.exports = async ({ main, evaluate, out, runtimeDir, nativeMenu, insecure }) => {
  // Secure fixture sites, handled only inside this run's disposable sessions.
  const sites = { '/atlas': 'https://atlas.example', '/field': 'https://fieldnotes.example', '/white': 'https://specimens.example' };
  app.on('session-created', (created) => created.protocol.handle('https', (request) => {
    const target = new URL(request.url);
    if (target.pathname === '/slow') return new Promise((resolve) => setTimeout(() => resolve(new Response('slow')), 4000));
    const page = pages[target.pathname];
    if (!page || sites[target.pathname] !== target.origin) return new Response('', { status: 404 });
    const [title, theme, background, ink] = page;
    return new Response(`<!doctype html><title>${title}</title>${theme ? `<meta name="theme-color" content="${theme}">` : ''}<style>body{margin:0;min-height:100vh;background:${background};color:${ink};font:16px/1.6 system-ui}main{padding:56px 48px}h1{font:500 40px/1.15 Georgia;margin:0 0 12px}p{max-width:38ch}</style><main><h1>${title}</h1><p>Local fixture page used to check panel frames.</p></main>`, { headers: { 'content-type': 'text/html' } });
  }));
  const tabs = Object.keys(pages).map((route, index) => ({
    id: `panel-${index}`, name: pages[route][0], url: sites[route] + route, icon: '',
    sessionId: 'panels', sessionName: 'Design', spaceId: 'default', position: index,
  }));
  const until = async (expression, label = expression) => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(main, expression)) return;
      await wait(60);
    }
    throw new Error(`Timed out: ${label}`);
  };
  const live = () => main.contentView.children.filter((view) =>
    [...Object.values(sites), insecure].some((site) => view.webContents?.getURL().startsWith(site)) && view.getVisible());
  const frames = () => evaluate(main, `[...document.querySelectorAll('.page-panel')].map(panel=>{const box=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right}};const bar=panel.querySelector('.address-bar[data-placement=page]');const shown=[...(bar?.querySelectorAll('button,.address-value')||[])].filter(e=>{return e.checkVisibility({opacityProperty:true,visibilityProperty:true})&&e.getBoundingClientRect().width>0}).map(e=>({label:e.getAttribute('aria-label')||e.className,...box(e)})).sort((a,b)=>a.x-b.x);return {panel:box(panel),content:box(panel.querySelector('.page-panel-content')),header:bar&&box(bar),shown,focused:panel.hasAttribute('data-focused'),host:panel.querySelector('.address-domain')?.textContent}})`);
  const composer = new BrowserWindow({ show: false });
  await composer.loadURL('about:blank');
  const shots = [];
  const shot = async (name) => {
    await wait(350);
    // The glass window is transparent; stand in for the desktop material behind it.
    const backing = await evaluate(main, `document.querySelector('.radix-themes.dark')?'#1b1e1f':'#e9eeee'`);
    // Window capture excludes native views, so place each live page at its real bounds.
    const layers = [{ x: 0, y: 0, radius: 0, width: main.getContentSize()[0], height: main.getContentSize()[1], image: (await main.webContents.capturePage()).toDataURL() }];
    for (const view of live()) layers.push({ ...view.getBounds(), radius: 12, image: (await view.webContents.capturePage()).toDataURL() });
    const data = await composer.webContents.executeJavaScript(`(async()=>{const layers=${JSON.stringify(layers)};const c=document.createElement('canvas'),k=2;c.width=layers[0].width*k;c.height=layers[0].height*k;const g=c.getContext('2d');g.scale(k,k);g.fillStyle=${JSON.stringify(backing)};g.fillRect(0,0,layers[0].width,layers[0].height);for(const l of layers){const i=new Image();i.src=l.image;await i.decode();g.save();g.beginPath();g.roundRect(l.x,l.y,l.width,l.height,l.radius);g.clip();g.drawImage(i,l.x,l.y,l.width,l.height);g.restore();}return c.toDataURL('image/png')})()`);
    fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(data.split(',')[1], 'base64'));
    shots.push(name);
  };
  const verify = async (count, label) => {
    const started = Date.now();
    while (live().length !== count && Date.now() - started < 5000) await wait(50);
    if (live().length !== count) {
      console.log('VIEWS', JSON.stringify(main.contentView.children.map((view) => ({ url: view.webContents?.getURL(), visible: view.getVisible(), bounds: view.getBounds(), loading: view.webContents?.isLoading() }))));
      console.log('PAGE', JSON.stringify(await evaluate(main, `({text:document.body.innerText.slice(0,600),snapshots:document.querySelectorAll('.browser-snapshot').length,overlay:[...document.querySelectorAll('[role=dialog],[role=menu],[data-radix-popper-content-wrapper],.command-palette')].map(e=>e.className+e.getAttribute('role')),focus:document.hasFocus(),visibility:document.visibilityState})`)));
      await shot('failure');
    }
    const layout = await frames();
    assert.equal(layout.length, count, label);
    const native = live().map((view) => view.getBounds()).sort((a, b) => a.x - b.x);
    assert.equal(native.length, count, `${label}: native pages ${native.length}`);
    layout.forEach((frame, index) => {
      for (const side of ['x', 'y', 'width', 'height'])
        assert(Math.abs(native[index][side] - frame.content[side]) <= 1, `${label}: native ${side} ${native[index][side]} vs ${frame.content[side]}`);
      if (!frame.header) return;
      assert.equal(frame.header.height, 36, label);
      const value = frame.shown.find((item) => item.label.includes('address-value'));
      assert(value.width >= 60, `${label}: address has ${value.width}px`);
      frame.shown.forEach((item, i) => {
        assert(item.x >= frame.panel.x - 1 && item.right <= frame.panel.right + 1, `${label}: ${item.label} leaves header`);
        if (i) assert(item.x >= frame.shown[i - 1].right - 1, `${label}: ${item.label} overlaps ${frame.shown[i - 1].label}`);
      });
    });
    assert(await evaluate(main, `[...document.querySelectorAll('.browser-snapshot')].every(image=>image.closest('.page-panel-content'))`), `${label}: captures stay inside their page`);
    const chrome = await evaluate(main, `(()=>{const tools=document.querySelector('.browser-actions')?.getBoundingClientRect(),next=(document.querySelector('.browser-notice,.find-bar')||document.querySelector('.page-panel')).getBoundingClientRect();return {tools:tools?.bottom||0,next:next.top}})()`);
    assert(chrome.tools <= chrome.next, `${label}: browser tools cover the page ${JSON.stringify(chrome)}`);
    for (let i = 1; i < count; i++)
      assert(Math.abs(layout[i].panel.x - layout[i - 1].panel.right - 8) < 0.6, `${label}: gap`);
    return layout;
  };
  const choose = async (open, label) => {
    const before = nativeMenu();
    await evaluate(main, `${open};undefined`);
    for (let i = 0; i < 50 && nativeMenu() === before; i++) await wait(20);
    const menu = nativeMenu();
    const find = (items) => items.flatMap((item) => [item, ...(item.submenu ? find(item.submenu.items) : [])]);
    const item = find(menu.items).find((entry) => entry.label === label);
    assert(item, `Menu offers ${label}: ${menu.items.map((entry) => entry.label)}`);
    item.click();
    menu.closePopup(main);
    await wait(350);
  };
  const appearance = async (theme) => {
    await evaluate(main, `localStorage.setItem('kudiumbrowser-appearance','${theme}');window.dispatchEvent(new Event('kudiumbrowser-appearance-change'));undefined`);
    await wait(250);
  };
  const prefs = require(path.join(runtimeDir, 'preferences.js'));
  assert.equal(prefs.getBrowserPreferences().addressBarPlacement, 'page', 'New profiles use page headers');

  main.setSize(1280, 800);
  await evaluate(main, `localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','panel-0');localStorage.setItem('kudiumbrowser-onboarding-complete','true');undefined`);
  const recovery = process.argv.includes('--shell-recovery');
  if (recovery) {
    main.setSize(1520, 850);
    await evaluate(main, `sessionStorage.setItem('kudium-active-sidebar-page','notes');sessionStorage.setItem('kudium-open-sidebar-pages','["notes","activity"]');localStorage.setItem('kudium-sidebar-layout',JSON.stringify({pages:['notes','activity'],activePage:'notes',layoutMode:'single'}));undefined`);
  }
  main.reload();
  await wait(1200);
  await evaluate(main, `[...document.querySelectorAll('button')].find(button=>/^Skip/.test(button.textContent.trim()))?.click();undefined`);
  await until(`document.querySelector('.address-bar[data-placement=page] .address-page-title')?.textContent.includes('Spring')`, 'page header title');
  if (recovery) {
    const modulePath = path.join(runtimeDir, 'shellRecovery.js');
    require('esbuild').buildSync({ entryPoints: ['src/main/shellRecovery.ts'], bundle: true, platform: 'node', outfile: modulePath });
    const events = [];
    require(modulePath).installShellRecovery(main, main.webContents.getURL(), () => false,
      (event, fields) => { events.push(event); console.log(event, fields); });
    await choose(`document.querySelector('#page-tab-panel-1').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:500,clientY:20}))`, 'Open on Right');
    await until(`document.querySelectorAll('.page-panel').length===2 && !!document.querySelector('[data-sidebar-page="notes"]')`, 'initial split and Notes');
    await wait(600);
    const pagesBefore = live();
    assert.equal(pagesBefore.length, 2);
    const before = await frames();
    assert.equal(await evaluate(main, `sessionStorage.getItem('kudium-active-sidebar-page')`), 'notes');
    for (const view of pagesBefore) await view.webContents.executeJavaScript('window.fixtureDraft = "unsaved"');
    // Simulate another window changing the shared default while this one stays on Notes.
    await evaluate(main, `localStorage.setItem('kudium-sidebar-layout',JSON.stringify({pages:['activity'],activePage:'activity',layoutMode:'single'}));undefined`);
    const loaded = require('events').once(main.webContents, 'did-finish-load', { signal: AbortSignal.timeout(12000) });
    main.webContents.forcefullyCrashRenderer();
    await loaded;
    await until(`document.querySelectorAll('.page-panel').length===2 && !!document.querySelector('[data-sidebar-page="notes"]')`, 'recovered split and Notes');
    await wait(500);
    assert.deepEqual(await evaluate(main, `JSON.parse(sessionStorage.getItem('kudium-open-sidebar-pages'))`), ['notes', 'activity']);
    assert.equal(await evaluate(main, `sessionStorage.getItem('kudium-active-sidebar-page')`), 'notes');
    assert.deepEqual((await frames()).map(f => [f.host, f.focused]), before.map(f => [f.host, f.focused]));
    for (const view of pagesBefore) {
      assert(live().includes(view));
      assert.equal(await view.webContents.executeJavaScript('window.fixtureDraft'), 'unsaved');
    }
    assert.deepEqual(events, ['Browser interface process exited', 'Browser interface reloaded']);
    console.log('Recovered split, focused page, Notes and both live page documents.');
    return;
  }
  await until(`!!document.querySelector('.address-bar[data-placement=page][data-website-color]')`, 'website color');
  assert(!(await evaluate(main, `!!document.querySelector('.workspace-sidebar .address-bar, .browser-address-header')`)), 'Only one address bar');

  for (const theme of ['light', 'dark']) {
    await appearance(theme);
    for (const width of [1280, 760, 520]) {
      main.setSize(width, 800);
      await wait(300);
      await verify(1, `single ${theme} ${width}`);
      await shot(`single-${theme}-${width}`);
    }
    main.setSize(1280, 800);
    await wait(250);
  }
  await appearance('light');

  // The address edits in place and keeps focus.
  main.webContents.debugger.attach('1.3');
  await main.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled', { enabled: true });
  await evaluate(main, `document.querySelector('.page-panel .location-label').focus();undefined`);
  await wait(200);
  assert(await evaluate(main, `document.activeElement.classList.contains('location-label')&&document.activeElement.value.startsWith('http')`), 'Address edits in place');
  await shot('address-editing');
  await evaluate(main, `document.activeElement.blur();undefined`);

  // Split from the tab menu.
  await choose(`document.querySelector('#page-tab-panel-1').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:500,clientY:20}))`, 'Open on Right');
  await until(`document.querySelectorAll('.page-panel').length===2`, 'split frames');
  await wait(600);
  for (const theme of ['light', 'dark']) {
    await appearance(theme);
    for (const width of [1280, 900]) {
      main.setSize(width, 800);
      await wait(300);
      const layout = await verify(2, `split ${theme} ${width}`);
      assert.deepEqual(layout.map((frame) => frame.focused), [false, true]);
      await shot(`split-${theme}-${width}`);
    }
  }
  main.setSize(1280, 800);
  await appearance('light');

  // A header acts on its own page and selects its pane.
  const left = live().sort((a, b) => a.getBounds().x - b.getBounds().x)[0].webContents;
  const right = live().sort((a, b) => a.getBounds().x - b.getBounds().x)[1].webContents;
  let reloads = [0, 0];
  left.on('did-start-navigation', () => { reloads[0] += 1; });
  right.on('did-start-navigation', () => { reloads[1] += 1; });
  const at = await evaluate(main, `(()=>{const r=document.querySelector('.page-panel [aria-label=Reload]').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
  main.focus();
  for (const type of ['mouseDown', 'mouseUp']) main.webContents.sendInputEvent({ type, ...at, button: 'left', clickCount: 1 });
  await wait(600);
  assert(reloads[0] > 0 && reloads[1] === 0, `Reload targets its own page: ${reloads}`);
  assert.deepEqual((await frames()).map((frame) => frame.focused), [true, false]);

  // Keyboard focus in the other header selects that pane without losing focus.
  await evaluate(main, `document.querySelectorAll('.page-panel .location-label')[1].focus();undefined`);
  await wait(250);
  assert(await evaluate(main, `document.activeElement===document.querySelectorAll('.page-panel .location-label')[1]&&document.activeElement.value.endsWith('/field')`), 'Second address keeps focus and shows its own URL');
  assert.deepEqual((await frames()).map((frame) => frame.focused), [false, true]);
  await evaluate(main, `document.activeElement.blur();undefined`);

  // Minimize keeps the tab open.
  await evaluate(main, `document.querySelectorAll('[aria-label="Minimize"]')[1].click();undefined`);
  await until(`document.querySelectorAll('.page-panel').length===1`, 'single frame');
  await until(`!document.querySelector('.page-flight,.minimized-page[data-flying]')`, 'minimise animation finished');
  await wait(300);
  await verify(1, 'after remove');
  assert(await evaluate(main, `!!document.querySelector('#page-tab-panel-1')`), 'Removed page keeps its tab');
  let requested = false;
  const hooksRequested = () => requested;
  app.on('web-contents-created', (_event, contents) => contents.on('did-fail-load', (_e, _code, _text, url) => { if (/view=site-developer/.test(url)) requested = true; }));
  const tray = () => evaluate(main, `[...document.querySelectorAll('.minimized-page')].map(e=>({id:e.dataset.minimizedPage,label:e.getAttribute('aria-label'),flying:e.hasAttribute('data-flying'),image:!!e.querySelector('img')}))`);
  assert.deepEqual((await tray()).map((item) => [item.id, item.flying]), [['panel-1', false]], 'The page waits in the toolbar');
  assert(!(await evaluate(main, `!!document.querySelector('.page-flight')`)), 'The moving preview is gone');
  for (const theme of ['light', 'dark']) {
    await appearance(theme);
    for (const width of [1280, 760, 520]) { main.setSize(width, 800); await wait(300); await verify(1, `tray ${theme} ${width}`); await shot(`tray-${theme}-${width}`); }
  }
  await appearance('light'); main.setSize(1280, 800); await wait(300);
  await evaluate(main, `document.querySelector('.minimized-page').focus();undefined`); await shot('tray-focus');
  await evaluate(main, `document.activeElement.blur();undefined`);
  // Restoring puts it back on its own side; minimizing again shows the journey.
  await evaluate(main, `document.querySelector('.minimized-page').click();undefined`);
  await until(`document.querySelectorAll('.page-panel').length===2`, 'restored split');
  await wait(60);
  if (await evaluate(main, `!!document.querySelector('.page-flight')`)) assert.equal(live().length, 1, 'The restored native page waits for its preview');
  await verify(2, 'restored');
  assert.equal((await frames())[1].host, 'fieldnotes.example', 'Restored to its side');
  assert.deepEqual(await tray(), [], 'Nothing left in the toolbar');
  for (const direction of ['minimize', 'restore']) {
    await evaluate(main, `document.querySelectorAll('${direction === 'minimize' ? '[aria-label="Minimize"]' : '.minimized-page'}')[${direction === 'minimize' ? 1 : 0}].click();undefined`);
    await until(`!!document.querySelector('.page-flight')`, `${direction} journey`);
    await evaluate(main, `(()=>{const a=document.querySelector('.page-flight').getAnimations()[0];a.pause();a.currentTime=90;window.flight=a})();undefined`);
    await shot(`journey-${direction}`);
    await evaluate(main, `window.flight.finish();undefined`);
    await until(`!document.querySelector('.page-flight')`, `${direction} lands`);
    await verify(direction === 'minimize' ? 1 : 2, `after ${direction}`);
  }
  // The menu offers the same action at every width, and hooks for websites.
  main.setSize(620, 800); await wait(400);
  assert(!(await evaluate(main, `[...document.querySelectorAll('.page-panel-minimize')].some(e=>e.checkVisibility({opacityProperty:true}))`)), 'Narrow headers leave Minimize to the menu');
  await shot('split-narrow-controls');
  await choose(`document.querySelectorAll('[aria-label="Page menu"]')[1].click()`, 'Minimize');
  await until(`document.querySelectorAll('.page-panel').length===1&&document.querySelectorAll('.minimized-page').length===1`, 'minimized from the menu');
  main.setSize(1280, 800); await wait(400);
  // Choosing the tab itself empties its place.
  await evaluate(main, `document.querySelector('#page-tab-panel-1').click();undefined`);
  await until(`!document.querySelector('.minimized-page')`, 'opened page leaves the toolbar');
  await evaluate(main, `document.querySelector('#page-tab-panel-0').click();undefined`); await wait(300);
  await choose(`document.querySelector('[aria-label="Page menu"]').click()`, 'Manage Hooks…');
  // The isolated host has no hooks page to load, so check that its view was asked for.
  const { webContents } = require('electron');
  const hooksView = () => webContents.getAllWebContents().find((contents) => /view=site-developer/.test(contents.getURL()) || /view=site-developer/.test(contents.mainFrame?.url || ''));
  for (let i = 0; i < 40 && !hooksView() && !hooksRequested(); i++) await wait(50);
  assert(hooksView() || hooksRequested(), 'Manage Hooks opens the site hooks page');
  assert(!(await evaluate(main, `!!document.querySelector('[aria-label="Minimize"],.page-panel-grip')`)), 'Single pages have no split controls');

  // New tabs in a split open inside their own panel, ready to type.
  const startPage = `document.querySelectorAll('.page-panel')[1]?.querySelector('.page-panel-content > :is(.browser-start-page,.browser-onboarding)')`;
  await choose(`document.querySelector('[aria-label="Page menu"]').click()`, 'Split With New Tab');
  await until(`document.querySelectorAll('.page-panel').length===2&&!!${startPage}`, 'new tab panel');
  await until(`document.activeElement===document.querySelectorAll('.page-panel .location-label')[1]`, 'new panel address focus');
  assert(!(await evaluate(main, `!!document.querySelector('.command-palette,[role=dialog]')`)), 'No pop-up covers the split');
  assert.deepEqual(await evaluate(main, `[...document.querySelectorAll('.page-panel .location-label')].map(e=>e.value).slice(1)`), ['']);
  assert.equal(await evaluate(main, `document.querySelector('[data-pane="1"] .horizontal-tab.active .horizontal-tab-title').textContent`), 'New tab');
  assert.equal(await evaluate(main, `getComputedStyle(${startPage}.parentElement).borderTopLeftRadius`), '0px', 'Start page meets its header');
  for (const theme of ['light', 'dark']) { await appearance(theme); await shot(`split-new-tab-${theme}`); }
  await appearance('light');
  const count = await evaluate(main, `JSON.parse(localStorage.getItem('user_apps')).length`);
  await evaluate(main, `document.querySelector('.horizontal-tab-add').click();undefined`);
  await wait(300);
  assert.equal(await evaluate(main, `JSON.parse(localStorage.getItem('user_apps')).length`), count, 'An unused start page is reused');
  assert(await evaluate(main, `document.activeElement===document.querySelectorAll('.page-panel .location-label')[1]`), 'Reused panel focuses its address');
  await evaluate(main, `(()=>{const e=document.activeElement;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'https://specimens.example/white');e.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await wait(250);
  await evaluate(main, `document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));undefined`);
  await until(`document.querySelectorAll('.page-panel .address-domain')[1]?.textContent==='specimens.example'`, 'new panel navigation');
  await wait(600);
  await verify(2, 'new tab navigated');
  await evaluate(main, `document.querySelectorAll('.page-panel')[0].dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));undefined`);
  await wait(250);
  assert.equal(await evaluate(main, `document.querySelectorAll('.pane-tab-strip').length`), 1, 'Pages of one group share a tab strip');
  await evaluate(main, `document.querySelector('.horizontal-tab-add').click();undefined`);
  await until(`document.activeElement===document.querySelectorAll('.page-panel .location-label')[0]&&document.activeElement.value===''`, 'left pane new tab');
  assert.equal(live().length, 1, 'Only the other page stays native beside a start page');
  await evaluate(main, `document.querySelectorAll('[aria-label="Minimize"]')[0].click();undefined`);
  await until(`document.querySelectorAll('.page-panel').length===1`, 'single again');
  await evaluate(main, `document.querySelector('#page-tab-panel-0').click();undefined`);
  await wait(400);

  // Placement changes live, including from Page menu, and older layouts remain framed.
  await choose(`document.querySelector('[aria-label="Page menu"]').click()`, 'Sidebar');
  await until(`!!document.querySelector('.workspace-sidebar .address-bar[data-placement=sidebar]')&&!document.querySelector('.address-bar[data-placement=page]')`, 'sidebar placement');
  await verify(1, 'sidebar placement');
  await shot('placement-sidebar');
  prefs.updateBrowserPreferences({ addressBarPlacement: 'header' });
  await wait(400);
  await verify(1, 'header placement');
  await shot('placement-header');
  prefs.updateBrowserPreferences({ addressBarPlacement: 'page' });
  await wait(400);
  await verify(1, 'page placement');

  // Panels share the same frame.
  await evaluate(main, `document.querySelector('[aria-label="Toggle notes"],[aria-label*="otes"].ai-toolbar-toggle')?.click();undefined`);
  await until(`!!document.querySelector('.sidebar-page-column .assistant-page-header')`, 'notes panel');
  await wait(600);
  await verify(1, 'with panel');
  const panel = await evaluate(main, `(()=>{const c=document.querySelector('.sidebar-page-column'),h=c.querySelector('.assistant-page-header'),p=document.querySelector('.page-panel');const r=c.getBoundingClientRect(),q=p.getBoundingClientRect();return {radius:getComputedStyle(c).borderRadius,pageRadius:getComputedStyle(p).borderRadius,header:h.getBoundingClientRect().height,gap:r.left-q.right,top:r.top-q.top,bottom:r.bottom-q.bottom}})()`);
  assert.equal(panel.radius, panel.pageRadius);
  assert.equal(panel.header, 32); // Compact assistant header, page headers remain 36px.
  const tabGap = await evaluate(main, `document.querySelector('.page-panel').getBoundingClientRect().top - document.querySelector('.horizontal-tab').getBoundingClientRect().bottom`);
  console.log('Tab to page gap', tabGap);
  assert.equal(tabGap, 2, 'Keep 2px below the horizontal tabs');
  assert(Math.abs(panel.gap - 8) < 0.6 && Math.abs(panel.top) < 1 && Math.abs(panel.bottom) < 1, JSON.stringify(panel));
  for (const theme of ['light', 'dark']) { await appearance(theme); await shot(`with-notes-${theme}`); }
  await evaluate(main, `document.querySelector('[aria-label="Toggle notes"],[aria-label*="otes"].ai-toolbar-toggle')?.click();undefined`);
  await wait(500);
  await appearance('light');
  const both = async (name) => { for (const theme of ['light', 'dark']) { await appearance(theme); await shot(`${name}-${theme}`); } await appearance('light'); };
  const command = (id, action, extra = {}) => evaluate(main, `window.electron.browser.command(${JSON.stringify({ id, action, ...extra })});undefined`);

  // Three pages: opening, dragging, resizing, minimizing and closing.
  main.setSize(1440, 860);
  await wait(400);
  const menuOn = (id) => `document.querySelector('#page-tab-${id}').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:500,clientY:20}))`;
  const hosts = async () => (await frames()).map((frame) => frame.host);
  await choose(menuOn('panel-1'), 'Open on Right');
  await verify(2, 'two pages');
  await choose(menuOn('panel-2'), 'Open on Right');
  await until(`document.querySelectorAll('.page-panel').length===3`, 'three pages');
  await wait(600);
  await verify(3, 'three pages');
  assert.deepEqual(await hosts(), ['atlas.example', 'fieldnotes.example', 'specimens.example']);
  assert.equal(await evaluate(main, `document.querySelectorAll('.horizontal-tab[data-shown]').length`), 3, 'The strip marks every page on screen');
  for (const theme of ['light', 'dark']) { await appearance(theme); await shot(`three-${theme}`); }
  await appearance('light');
  const pageDebugger = main.webContents.debugger;
  const pageDebuggerAttached = pageDebugger.isAttached();
  if (!pageDebuggerAttached) pageDebugger.attach();
  await pageDebugger.sendCommand('Input.setInterceptDrags', { enabled: true });
  const dragPage = async (from, page, across, name) => {
    const start = await evaluate(main, `(()=>{const r=document.querySelector('${from}').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
    const started = new Promise((resolve) => {
      const listen = (_event, method, params) => { if (method === 'Input.dragIntercepted') { pageDebugger.off('message', listen); resolve(params.data); } };
      pageDebugger.on('message', listen);
    });
    main.webContents.sendInputEvent({ type: 'mouseMove', ...start });
    main.webContents.sendInputEvent({ type: 'mouseDown', ...start, button: 'left', clickCount: 1 });
    main.webContents.sendInputEvent({ type: 'mouseMove', x: start.x + 12, y: start.y + 4, button: 'left', modifiers: ['leftButtonDown'] });
    const data = await Promise.race([started, wait(5000).then(() => { throw new Error(`${name}: page drag did not start`); })]);
    await wait(400);
    const target = await evaluate(main, `(()=>{const r=document.querySelectorAll('.page-panel')[${page}].getBoundingClientRect();return {x:Math.round(r.x+r.width*${across}),y:Math.round(r.y+r.height/2)}})()`);
    for (const type of ['dragEnter', 'dragOver', 'dragOver']) await pageDebugger.sendCommand('Input.dispatchDragEvent', { type, ...target, data });
    await wait(350);
    if (!(await evaluate(main, `!!document.querySelector('.split-drop-targets .panel-drop-preview')`))) { console.log('DRAG', JSON.stringify({ start, target, items: data.items?.map((item) => item.mimeType), state: await evaluate(main, `({layer:!!document.querySelector('.split-drop-targets'),dragging:document.querySelector('[data-dragging]')?.innerText,at:document.elementFromPoint(${target.x},${target.y})?.className,panels:document.querySelectorAll('.page-panel').length})`) })); await shot('failure'); }
    assert(await evaluate(main, `!!document.querySelector('.split-drop-targets .panel-drop-preview')`), `${name}: landing preview`);
    await shot(name);
    await pageDebugger.sendCommand('Input.dispatchDragEvent', { type: 'drop', ...target, data });
    main.webContents.sendInputEvent({ type: 'mouseUp', ...target, button: 'left', clickCount: 1 });
    await until(`!document.querySelector('.split-drop-targets')`, `${name}: finished`);
    await wait(500);
  };
  await dragPage('.page-panel:nth-child(3) .page-panel-grip', 0, 0.2, 'page-drag-first');
  await verify(3, 'moved page');
  assert.deepEqual(await hosts(), ['specimens.example', 'atlas.example', 'fieldnotes.example'], 'A page moves to any place');
  await choose(`document.querySelector('.page-panel [aria-label="Page menu"]').click()`, 'Move Page Right');
  assert.deepEqual(await hosts(), ['atlas.example', 'specimens.example', 'fieldnotes.example'], 'The menu moves a page too');
  // The divider keeps the native pages attached to their frames while moving.
  const divider = await evaluate(main, `(()=>{const r=document.querySelectorAll('.page-resize-handle')[0].getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
  main.webContents.sendInputEvent({ type: 'mouseMove', ...divider });
  await wait(250);
  await shot('page-divider-hover');
  main.webContents.sendInputEvent({ type: 'mouseDown', ...divider, button: 'left', clickCount: 1 });
  const third = (await frames())[2].panel;
  for (const x of [30, 70, 110]) {
    main.webContents.sendInputEvent({ type: 'mouseMove', x: divider.x + x, y: divider.y, modifiers: ['leftButtonDown'] });
    await wait(120);
    const moving = await frames();
    const native = live().map((view) => view.getBounds()).sort((a, b) => a.x - b.x);
    assert.equal(native.length, 3, 'Pages stay live while resizing');
    moving.forEach((frame, index) => assert(Math.abs(native[index].x - frame.content.x) <= 1 && Math.abs(native[index].width - frame.content.width) <= 1, `resizing: page ${index} ${JSON.stringify([native[index], frame.content])}`));
  }
  main.webContents.sendInputEvent({ type: 'mouseUp', x: divider.x + 110, y: divider.y, button: 'left', clickCount: 1 });
  await wait(300);
  const sized = await verify(3, 'resized pages');
  assert(sized[0].panel.width > sized[1].panel.width + 120, 'The divider changes both neighbours');
  assert(Math.abs(sized[2].panel.width - third.width) < 1, 'Other pages keep their width');
  await shot('three-resized');
  const dividerKey = (key) => evaluate(main, `document.querySelectorAll('.page-resize-handle')[0].dispatchEvent(new KeyboardEvent('keydown',{key:'${key}',bubbles:true,cancelable:true}));undefined`);
  await dividerKey('Home'); await wait(250);
  assert(Math.abs((await verify(3, 'smallest page'))[0].panel.width - 240) <= 1, 'A page keeps its minimum width');
  await shot('three-minimum');
  await dividerKey('Enter'); await wait(250);
  // Minimizing leaves the others; restoring returns it to its own place.
  await choose(`document.querySelectorAll('.page-panel [aria-label="Page menu"]')[1].click()`, 'Minimize');
  await until(`document.querySelectorAll('.page-panel').length===2&&!document.querySelector('.page-flight')`, 'two pages left');
  await verify(2, 'minimized the middle page');
  // An address being edited as its page left must not come back with it.
  await evaluate(main, `document.querySelector('.minimized-page:not([data-minimized-page="panel-2"])').click();undefined`);
  await until(`document.querySelectorAll('.page-panel').length===3&&!document.querySelector('.page-flight')`, 'start page back');
  assert.equal(await evaluate(main, `document.querySelector('.page-panel[data-focused] .location-label').value`), '', 'A start page shows no other address');
  await choose(`document.querySelector('.page-panel[data-focused] [aria-label="Page menu"]').click()`, 'Minimize');
  await until(`document.querySelectorAll('.page-panel').length===2&&!document.querySelector('.page-flight')`, 'two again');
  await evaluate(main, `document.querySelector('.minimized-page[data-minimized-page="panel-2"]').click();undefined`);
  await until(`document.querySelectorAll('.page-panel').length===3&&!document.querySelector('.page-flight')`, 'three again');
  await verify(3, 'restored the middle page');
  assert.deepEqual(await hosts(), ['atlas.example', 'specimens.example', 'fieldnotes.example'], 'Restored to its place');
  // A smaller window keeps every page; there is no room for a fourth.
  main.setSize(900, 800); await wait(400);
  await verify(3, 'three in a small window');
  await shot('three-narrow');
  main.setSize(1440, 860); await wait(400);
  // Selecting a tab that is not on screen replaces only the focused page.
  await evaluate(main, `document.querySelectorAll('.page-panel')[2].dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));undefined`);
  await wait(200);
  await evaluate(main, `document.querySelector('#page-tab-panel-0').click();undefined`); await wait(250);
  assert.deepEqual((await frames()).map((frame) => frame.focused), [true, false, false], 'A tab on screen is focused in place');
  // Drop a tab from the strip into a single page, then close panels one by one.
  await evaluate(main, `document.querySelectorAll('.page-panel')[1].querySelector('.page-panel-controls [aria-label="Close tab"]').click();undefined`);
  await until(`document.querySelectorAll('.page-panel').length===2`, 'closed the middle page');
  await wait(400);
  await verify(2, 'closing removes only that page');
  assert.deepEqual(await hosts(), ['atlas.example', 'fieldnotes.example']);
  await choose(`document.querySelectorAll('.page-panel [aria-label="Page menu"]')[1].click()`, 'Minimize');
  await until(`document.querySelectorAll('.page-panel').length===1&&!document.querySelector('.page-flight')`, 'single');
  await dragPage('.horizontal-tab:has(#page-tab-panel-1)', 0, 0.2, 'tab-drop-left');
  assert.deepEqual(await hosts(), ['fieldnotes.example', 'atlas.example'], 'A tab opens on the half it was dropped on');
  await pageDebugger.sendCommand('Input.setInterceptDrags', { enabled: false });
  if (!pageDebuggerAttached) pageDebugger.detach();
  await evaluate(main, `document.querySelector('.page-panel [aria-label="Page menu"]');undefined`);
  await choose(`document.querySelector('.page-panel [aria-label="Page menu"]').click()`, 'Minimize');
  await until(`document.querySelectorAll('.page-panel').length===1&&!document.querySelector('.page-flight')`, 'single before panels');
  main.setSize(1280, 800);
  await wait(400);

  // Several panels: the outer edge stops at the website minimum, both ways, without sideways scrolling.
  const layoutKeys = ['kudium-sidebar-layout', 'kudiumbrowser-ai-page-open', 'kudiumbrowser-ai-page-pane', 'kudium-sidebar-page-widths'];
  const previous = await evaluate(main, `${JSON.stringify(layoutKeys)}.map(key=>localStorage.getItem(key))`);
  await evaluate(main, `localStorage.setItem('kudium-sidebar-layout',JSON.stringify({pages:['notes','activity'],activePage:'notes',layoutMode:'multiple'}));sessionStorage.setItem('kudium-open-sidebar-pages','["notes","activity"]');localStorage.setItem('kudiumbrowser-ai-page-open','true');localStorage.setItem('kudiumbrowser-ai-page-pane','"notes"');undefined`);
  main.reload();
  await until(`document.querySelectorAll('.sidebar-page-column:not([hidden])').length===2`, 'two panels');
  await wait(900);
  const area = () => evaluate(main, `(()=>{const s=document.querySelector('.ai-panel-slot .ai-sidebar');return {columns:[...document.querySelectorAll('.sidebar-page-column:not([hidden])')].map(c=>c.getBoundingClientRect().width),overflow:s.scrollWidth-s.clientWidth,scroll:s.scrollLeft,page:document.querySelector('.page-panel').getBoundingClientRect().width}})()`);
  const resizeArea = async (distance, name) => {
    const from = await evaluate(main, `(()=>{const r=document.querySelector('[aria-label="Resize panel"]').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
    main.webContents.sendInputEvent({ type: 'mouseMove', ...from });
    main.webContents.sendInputEvent({ type: 'mouseDown', ...from, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 8; i++) {
      main.webContents.sendInputEvent({ type: 'mouseMove', x: Math.round(from.x + distance * i / 8), y: from.y, modifiers: ['leftButtonDown'] });
      await wait(30);
      const live = await area();
      assert(live.overflow <= 0 && live.scroll === 0, `${name} while dragging: ${JSON.stringify(live)}`);
    }
    main.webContents.sendInputEvent({ type: 'mouseUp', x: from.x + distance, y: from.y, button: 'left', clickCount: 1 });
    await wait(400);
    const result = await area();
    assert(result.overflow <= 0 && result.scroll === 0, `${name}: ${JSON.stringify(result)}`);
    return result;
  };
  // Drag a panel by its header: the drop point chooses both side and order.
  const devtools = main.webContents.debugger;
  const attached = devtools.isAttached();
  if (!attached) devtools.attach();
  await devtools.sendCommand('Input.setInterceptDrags', { enabled: true });
  const placed = () => evaluate(main, `[...document.querySelectorAll('.sidebar-page-column:not([hidden])')].map(c=>({id:c.dataset.sidebarPage,x:c.getBoundingClientRect().x})).sort((a,b)=>a.x-b.x).map(c=>c.id).join()+'|'+[...document.querySelectorAll('.ai-left-panel-slot .sidebar-page-column:not([hidden])')].map(c=>c.dataset.sidebarPage).join()`);
  const dragPanel = async (id, selector, across, down, name) => {
    const start = await evaluate(main, `(()=>{const t=document.querySelector('[data-sidebar-page="${id}"] .assistant-page-drag-grip').getBoundingClientRect();return {x:Math.round(t.x+t.width/2),y:Math.round(t.y+t.height/2)}})()`);
    const intercepted = new Promise((resolve) => {
      const listen = (_event, method, params) => { if (method === 'Input.dragIntercepted') { devtools.off('message', listen); resolve(params.data); } };
      devtools.on('message', listen);
    });
    main.webContents.sendInputEvent({ type: 'mouseMove', ...start });
    main.webContents.sendInputEvent({ type: 'mouseDown', ...start, button: 'left', clickCount: 1 });
    main.webContents.sendInputEvent({ type: 'mouseMove', x: start.x + 20, y: start.y + 8, button: 'left', modifiers: ['leftButtonDown'] });
    const data = await Promise.race([intercepted, wait(5000).then(() => { throw new Error(`${name}: drag did not start`); })]);
    await wait(400);
    const target = await evaluate(main, `(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return {x:Math.round(r.x+r.width*${across}),y:Math.round(r.y+r.height*${down})}})()`);
    for (const type of ['dragEnter', 'dragOver']) await devtools.sendCommand('Input.dispatchDragEvent', { type, ...target, data });
    await wait(500);
    assert(await evaluate(main, `!!document.querySelector('.panel-drop-preview')`), `${name}: landing preview`);
    await shot(name);
    await devtools.sendCommand('Input.dispatchDragEvent', { type: 'drop', ...target, data });
    main.webContents.sendInputEvent({ type: 'mouseUp', ...target, button: 'left', clickCount: 1 });
    await wait(500);
    assert(!(await evaluate(main, `!!document.querySelector('.sidebar-panel-drop-overlay')`)), `${name}: preview removed`);
    return placed();
  };
  assert.equal(await placed(), 'notes,activity|');
  assert.equal(await dragPanel('activity', '[data-sidebar-page="notes"]', 0.2, 0.5, 'drag-before'), 'activity,notes|');
  assert.equal(await dragPanel('notes', '.browser-viewport', 0.04, 0.5, 'drag-left'), 'notes,activity|notes');
  await appearance('dark');
  assert.equal(await dragPanel('activity', '[data-sidebar-page="notes"]', 0.2, 0.5, 'drag-join-left-dark'), 'activity,notes|activity,notes');
  await appearance('light');
  assert.equal(await dragPanel('activity', '.browser-viewport', 0.96, 0.5, 'drag-right'), 'notes,activity|notes');
  assert.equal(await dragPanel('notes', '[data-sidebar-page="activity"]', 0.2, 0.5, 'drag-back'), 'notes,activity|');
  await devtools.sendCommand('Input.setInterceptDrags', { enabled: false });
  if (!attached) devtools.detach();
  const widest = await resizeArea(-900, 'widest panels');
  assert(widest.page >= 230 && widest.page < 270, `Website minimum: ${JSON.stringify(widest)}`);
  await shot('panels-widest');
  const narrowest = await resizeArea(1200, 'narrowest panels');
  assert.deepEqual(narrowest.columns, [240, 240]);
  await shot('panels-narrowest');
  console.log('Panel resize:', JSON.stringify({ widest, narrowest }));
  await evaluate(main, `${JSON.stringify(layoutKeys)}.forEach((key,i)=>{const value=${JSON.stringify(previous)}[i];if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value)});sessionStorage.removeItem('kudium-open-sidebar-pages');undefined`);

  // Page headers stay with the page when the sidebar is compact or hidden.
  for (const label of ['Compact sidebar', 'Hide sidebar']) {
    const [key, value] = label.startsWith('Compact') ? ['kudiumbrowser-sidebar-visible-mode', 'compact'] : ['kudiumbrowser-sidebar-hidden', 'true'];
    await evaluate(main, `localStorage.setItem('${key}','${value}');undefined`);
    main.reload();
    await until(`document.querySelector('.address-bar[data-placement=page] .address-domain')?.textContent==='atlas.example'`, label);
    await wait(700);
    await verify(1, label);
    assert(!(await evaluate(main, `!!document.querySelector('.browser-address-header')`)), `${label}: one address bar`);
    await shot(label.toLowerCase().replace(' ', '-'));
  }
  await evaluate(main, `localStorage.setItem('kudiumbrowser-sidebar-hidden','false');localStorage.setItem('kudiumbrowser-sidebar-visible-mode','expanded');undefined`);
  main.reload();
  await until(`document.querySelector('.address-bar[data-placement=page] .address-domain')?.textContent==='atlas.example'`, 'sidebar restored');
  await wait(700);

  // Loading, failed and insecure pages keep the same frame.
  await choose(`document.querySelector('#page-tab-panel-1').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:500,clientY:20}))`, 'Open on Right');
  await until(`document.querySelectorAll('.page-panel').length===2`, 'state split');
  await wait(500);
  await command('panel-1', 'navigate', { url: 'https://fieldnotes.example/slow' });
  await until(`!!document.querySelectorAll('.page-panel')[1].querySelector('[aria-label^=Stop]')`, 'Stop while loading');
  await shot('split-loading');
  await command('panel-1', 'stop');
  await wait(300);
  await command('panel-1', 'navigate', { url: 'http://127.0.0.1:59999/' });
  await until(`!!document.querySelectorAll('.page-panel')[1].querySelector('.connection-scene')`, 'error page');
  await wait(300);
  assert.equal((await frames()).length, 2);
  await both('split-error');
  await command('panel-1', 'navigate', { url: `${insecure}/panel-insecure` });
  await until(`!document.querySelector('.connection-scene')`, 'insecure page');
  await wait(500);
  await verify(2, 'insecure');
  await shot('split-insecure');

  // Hovering the resting header restores full-strength controls.
  await evaluate(main, `document.activeElement?.blur();document.querySelectorAll('.page-panel')[1].dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));undefined`);
  await wait(250);
  const resting = `getComputedStyle(document.querySelector('.page-panel:not([data-focused]) .page-panel-controls')).opacity`;
  const spot = await evaluate(main, `(()=>{const r=document.querySelector('.page-panel:not([data-focused]) [aria-label=Reload]').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
  await main.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 795 });
  await wait(300);
  assert.equal(await evaluate(main, resting), '0.62');
  await main.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', ...spot });
  await wait(300);
  assert.equal(await evaluate(main, resting), '1');
  await shot('split-hover');

  // Keyboard focus is visible on header controls.
  await evaluate(main, `document.querySelector('.page-panel[data-focused] .location-label').focus();undefined`);
  for (const type of ['rawKeyDown', 'keyUp']) await main.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await wait(250);
  const focused = await evaluate(main, `(()=>{const e=document.activeElement,s=getComputedStyle(e);return {label:e.getAttribute('aria-label'),outline:s.outlineStyle+' '+s.outlineWidth,shadow:s.boxShadow,visible:e.checkVisibility({opacityProperty:true}),inHeader:!!e.closest('.page-panel .address-bar')}})()`);
  assert(focused.inHeader && focused.visible && (!focused.outline.startsWith('none') || focused.shadow !== 'none'), JSON.stringify(focused));
  await shot('keyboard-focus');
  await evaluate(main, `document.activeElement.blur();undefined`);

  // Docked page tools stay inside their own panel.
  await command('panel-0', 'page-devtools');
  await wait(1500);
  const tools = await evaluate(main, `(()=>{const f=document.querySelector('.page-devtools-frame');return f&&{inside:!!f.closest('.page-panel-content'),dock:f.dataset.dock}})()`);
  if (tools) assert(tools.inside);
  await shot('devtools');
  await command('panel-0', 'page-devtools-close');
  await wait(400);

  // Dragging a tab previews the two panels it could occupy.
  await evaluate(main, `document.querySelectorAll('[aria-label="Minimize"]')[1].click();undefined`);
  await until(`document.querySelectorAll('.page-panel').length===1`, 'single before drag');
  // The website repaints at its new width before a person could start dragging.
  await wait(600);
  await evaluate(main, `(()=>{const tab=document.querySelector('#page-tab-panel-1').closest('[draggable=true]');const data=new DataTransfer();tab.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:data}));window.dragTab=tab;window.dragData=data})();undefined`);
  await until(`!!document.querySelector('.split-drop-targets')`, 'drop layer');
  await evaluate(main, `(()=>{const e=document.querySelector('.split-drop-targets'),r=e.getBoundingClientRect();e.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:window.dragData,clientX:r.x+r.width*.8,clientY:r.y+200}))})();undefined`);
  await until(`(()=>{const p=document.querySelector('.panel-drop-preview'),a=document.querySelector('.browser-viewport');return !!p&&Math.abs(p.getBoundingClientRect().width-(a.clientWidth-8)/2)<1})()`, 'right half');
  await wait(400);
  const painted = await evaluate(main, `(async()=>{const i=document.querySelector('.page-panel .browser-snapshot');if(!i)return null;await i.decode();const c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;const x=c.getContext('2d');x.drawImage(i,0,0);const y=Math.round(c.height*.8),at=(f)=>[...x.getImageData(Math.round(c.width*f),y,1,1).data].join();return {left:at(.1),right:at(.9)}})()`);
  assert(painted && painted.left === painted.right, `The page behind the landing area fills its panel: ${JSON.stringify(painted)}`);
  await both('drop-targets');
  await evaluate(main, `window.dragTab.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:window.dragData}));undefined`);
  await wait(300);

  // Notices and Find are panels of their own, one gap above the page.
  const notice = async (selector, name, pages = 1) => {
    await until(`!!document.querySelector('${selector}')`, name);
    for (const width of [1280, 520]) {
      main.setSize(width, 800);
      await wait(300);
      if (pages) await verify(pages, `${name} ${width}`);
      const box = await evaluate(main, `(()=>{const e=document.querySelector('${selector}'),n=e.getBoundingClientRect(),p=document.querySelector('.page-panel').getBoundingClientRect();return {gap:p.top-n.bottom,left:n.left-p.left,right:n.right-p.right,height:n.height,radius:getComputedStyle(e).borderRadius,fits:[...e.querySelectorAll('input,button')].every(c=>{const r=c.getBoundingClientRect();return r.left>=n.left&&r.right<=n.right})}})()`);
      assert(Math.abs(box.gap - 8) < 0.6 && Math.abs(box.left) < 1 && Math.abs(box.right) < 1 && box.height >= 36 && box.radius === '12px' && box.fits, `${name} ${width}: ${JSON.stringify(box)}`);
      for (const theme of ['light', 'dark']) { await appearance(theme); await shot(`${name}-${theme}-${width}`); }
    }
    main.setSize(1280, 800);
    await appearance('light');
  };
  const storage = require('electron').ipcMain;
  storage.removeHandler('browser-storage-ready');
  storage.handle('browser-storage-ready', () => ({ available: false, needsRecovery: false }));
  main.reload();
  await notice('.browser-notice', 'notice-storage');
  storage.removeHandler('browser-storage-ready');
  storage.handle('browser-storage-ready', () => ({ available: true, needsRecovery: false }));
  main.reload();
  await until(`document.querySelector('.address-bar[data-placement=page] .address-domain')?.textContent==='atlas.example'`, 'healthy storage');
  await wait(600);
  assert(!(await evaluate(main, `!!document.querySelector('.browser-notice')`)), 'Healthy storage stays quiet');
  main.webContents.send('browser-shortcut', 'find');
  await notice('.find-bar', 'find');
  await evaluate(main, `document.querySelector('.find-bar [aria-label*="lose"]').click();undefined`);
  await wait(300);

  await evaluate(main, `document.querySelector('.sidebar-app button[aria-label^="Unload"],.sidebar-app button[aria-label^="Close"],[aria-label^="Unload Design"],[aria-label^="Close Design"]').click();undefined`);
  await notice('.browser-notice', 'notice-undo', 0);
  await evaluate(main, `[...document.querySelectorAll('.browser-notice button')].find(button=>button.textContent==='Undo').click();undefined`);
  await until(`document.querySelector('.address-bar[data-placement=page] .address-domain')?.textContent==='atlas.example'`, 'undo restores group');
  await wait(500);

  // Locked groups reveal nothing about their page.
  await evaluate(main, `window.electron.groupLocks.request({action:'protect',groupId:'panels'}).then(()=>undefined)`);
  // The browser moves away from a group as it locks.
  await until(`!document.querySelector('.horizontal-tab')&&!!document.querySelector('.page-panel')`, 'locked group');
  await wait(300);
  assert.equal(live().length, 0, 'Locked pages have no live view');
  const lockedText = await evaluate(main, `document.querySelector('.page-panel').innerText+[...document.querySelectorAll('.page-panel input')].map(e=>e.value).join()+[...document.querySelectorAll('.page-panel [title],.page-panel [aria-label]')].map(e=>(e.title||'')+(e.getAttribute('aria-label')||'')).join()`);
  assert(!/atlas|Spring|fieldnotes|specimens/i.test(lockedText), `Locked header leaks: ${lockedText}`);
  await both('locked');
  fs.writeFileSync(path.join(out, 'page-panels.json'), JSON.stringify({ shots, panel }, null, 2));
  composer.destroy();
  console.log(`PASS: page panels, headers, splits, placement and shared frame. Screenshots: ${out}`);
};
