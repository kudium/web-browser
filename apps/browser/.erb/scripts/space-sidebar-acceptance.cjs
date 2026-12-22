// The space sidebar in the real app: top line, search, menus, markers, states and widths.
const assert = require('assert'), fs = require('fs'), path = require('path');
module.exports = async ({ main, evaluate, out, url, nativeMenu }) => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const run = (code) => evaluate(main, code);
  const shot = async (name) => fs.writeFileSync(path.join(out, `${name}.png`), (await main.capturePage()).toPNG());
  const until = async (code, label) => {
    for (let i = 0; i < 120; i++) { if (await run(code)) return; await wait(40); }
    await shot('failure');
    throw Error(`Space sidebar timed out: ${label || code}`);
  };
  const svg = (color, mark) => 'data:image/svg+xml;base64,' + Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="8" fill="${color}"/><text x="16" y="22" font-size="17" font-family="Helvetica" font-weight="700" text-anchor="middle" fill="white">${mark}</text></svg>`).toString('base64');
  const icons = { red: svg('#e1306c', 'I'), blue: svg('#1877f2', 'f'), dark: svg('#222', 'X'), green: svg('#12a594', 'M'), amber: svg('#f5a623', 'S'), ghost: svg('#333', '☺') };
  const group = (id, name, list, extra = {}) => list.map(([title, icon], index) => ({ id: `${id}-${index}`, sessionId: id, sessionName: name, name: title, icon, url: `${url}/home?${id}=${index}`, spaceId: 'default', pinned: true, groupDisplay: 'folder', ...extra }));
  const groupView = process.argv.includes('--group-view');
  const tabs = [
    ...group('social', 'Social', [['I', icons.red], ['F', icons.blue], ['X', icons.dark], ['M', icons.green], ['S', icons.amber]], { favorite: true }),
    ...group('pair', 'Pair', [['I', icons.red], ['F', icons.blue]], { favorite: true }),
    ...group('hocasa', 'Hocasa', [['Muse', icons.ghost]], { favorite: true }),
    ...group('studio', 'Studio', [['Muse', icons.ghost]], { favorite: true }),
    ...group('plain', 'Plain', [['Solo', icons.amber]], { favorite: true }),
    ...group('dev', 'Dev', groupView ? [['Docs', icons.blue], ['Code', icons.amber]] : [['Docs', icons.blue]],
      groupView ? { groupDisplay: 'stack' } : {}),
    ...(groupView ? group('design', 'Design', [['One', icons.blue], ['Two', icons.red], ['Three', icons.amber],
      ['Four', icons.green], ['Five', icons.dark]], { groupDisplay: 'stack' }) : []),
    ...group('services', 'Services', [['Docs', icons.dark]], { folderId: 'trust' }),
    ...group('mail', 'Mail', [['Temp Mail - Disposable Temporary Email', icons.green], ['Temp Mail - Free Temp Email with inbox', icons.blue], ['Receive SMS online', icons.amber]]),
  ].map((tab) => ({ ...tab, ...(groupView && ['dev-1', 'mail-2'].includes(tab.id) && { tabFavorite: true }), customName: undefined, sessionChromeCollapsed: !['mail'].includes(tab.sessionId) }));
  const spaces = [{ id: 'default', name: 'Personal', color: 'iris', selectedAppId: 'mail-0', folders: [{ id: 'trust', name: 'KudiTrust' }] }, { id: 'work', name: 'Work projects', color: 'green', folders: [] }];
  await run(`window.electron.browser.preferences('update',{setupCompleted:true,addressBarPlacement:'page',favoritesLayout:'icons',showSpaceSuggestions:false,hoverTabPreviews:false,smartTabLabels:true})`);
  await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','mail-0');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});localStorage.setItem('kudiumbrowser-active-space','default');localStorage.setItem('kudiumbrowser-sidebar-visible-mode','expanded');localStorage.setItem('kudiumbrowser-sidebar-width','320');localStorage.setItem('kudiumbrowser-collapsed-folders','[]');undefined`);
  main.setSize(1280, 820); main.show(); main.focus(); main.webContents.focus();
  const appearance = async (value) => { await run(`localStorage.setItem('kudiumbrowser-appearance','${value}');undefined`); main.reload(); await until(`!!document.querySelector('.space-title-slot .space-title-menu')`, 'title line'); await wait(900); };
  const at = (selector) => run(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
  const hover = async (selector) => { const point = await at(selector); for (const step of [3, 0]) { main.webContents.sendInputEvent({ type: 'mouseMove', x: point.x + step, y: point.y }); await wait(160); } await wait(160); };
  const click = async (selector) => { const point = await at(selector); main.webContents.sendInputEvent({ type: 'mouseMove', ...point }); for (const type of ['mouseDown', 'mouseUp']) main.webContents.sendInputEvent({ type, button: 'left', clickCount: 1, ...point }); await wait(220); };

  if (groupView) {
    const checkGroupIcons = async (collapsed) => {
      for (const name of ['Mail', 'Services']) {
        const icon = '.favorites-column .sidebar-app[aria-label="' + name + '"] .group-icon-slot';
        await until(`!!document.querySelector('${icon}${collapsed ? '.compact-group-stack' : ' > svg'}')`, name + ' group icon');
      }
      const counts = await run(`[...document.querySelectorAll('.favorites-column .sidebar-stack')].map(tile => {
        const box = tile.getBoundingClientRect();
        const icons = [...tile.children].map(icon => icon.getBoundingClientRect());
        if (getComputedStyle(tile).display !== 'grid' || icons.some(icon => !icon.width ||
          icon.left < box.left || icon.right > box.right || icon.top < box.top || icon.bottom > box.bottom)) return -1;
        return icons.length;
      }).sort()`);
      assert.deepEqual(counts, collapsed ? [1, 2, 3, 4] : [2, 4]);
      assert.equal(await run(`document.querySelectorAll('.favorites-column .sidebar-group-tab').length`), 0);
    };
    await run(`localStorage.setItem('kudiumbrowser-sidebar-width','420');
      localStorage.setItem('user_apps',JSON.stringify(JSON.parse(localStorage.getItem('user_apps')).map(tab =>
      ['mail','dev'].includes(tab.sessionId) ? {...tab,sessionProfileId:'fixture'} : tab)));
      window.electron.browser.preferences('update',{favoritesLayout:'groups'})`);
    for (const theme of ['light', 'dark']) {
      await appearance(theme);
      await until("document.querySelectorAll('.group-view-tabs .sidebar-group-tab').length===3", 'active group');
      await checkGroupIcons(false);
      await shot('groups-' + theme);
      await hover('.sidebar-app[aria-label="Design"]');
      await shot('row-' + theme);
      await click('[data-sidebar-tab-id="mail-1"]');
      await hover('.group-view-tabs .sidebar-group-tab');
      await shot('hover-' + theme);
      await click('.sidebar-app[aria-label="Services"]');
      await until("document.querySelector('.group-view-title')?.textContent==='Services'", 'nested group');
      await click('.sidebar-app[aria-label="Mail"]');
      await until("!!document.querySelector('.group-view-tabs .active [data-sidebar-tab-id=mail-1]')", 'remembered tab');
      await click('.group-view-system [title="Favorites"]');
      await until("document.querySelectorAll('.group-view-tabs .favorite-row').length===7", 'favorites');
      await run("window.favoritePane=document.querySelector('.group-view-tabs');undefined");
      for (const id of ['dev-1', 'mail-2']) {
        const shortcut = `[data-favorite-tab-id="${id}"]`;
        await click(shortcut);
        assert(await run(`window.favoritePane===document.querySelector('.group-view-tabs') &&
          !!document.querySelector('${shortcut}[aria-current="page"]')`), 'A favorite shortcut keeps the Favorites pane mounted');
      }
      await shot('favorites-' + theme);
      await hover('[data-favorite-tab-id="mail-2"]');
      await click('.favorite-row:has([data-favorite-tab-id="mail-2"]) .favorite-reveal');
      await until("!!document.querySelector('.group-view-tabs .active [data-sidebar-tab-id=mail-2]')", 'explicitly reveal the favorite in its group');
      await click('.group-view-system [title="Quick Tabs"]');
      await until("!!document.querySelector('.group-view-tabs .quick-tabs')", 'quick tabs');
      await shot('quick-' + theme);
      await click('.sidebar-app[aria-label="Mail"]');
      await click('.group-rail-toggle');
      await until("document.querySelector('.favorites-column').offsetWidth < 60", 'rail');
      await checkGroupIcons(true);
      await shot('rail-' + theme);
      await click('.group-rail-toggle');
      await checkGroupIcons(false);
      await run(`document.querySelector('.favorites-column [aria-label="New tab in Design"]').focus();undefined`);
      for (const type of ['keyDown', 'keyUp']) main.webContents.sendInputEvent({ type, keyCode: 'Tab', modifiers: ['shift'] });
      await until(`document.activeElement.matches('.sidebar-app[aria-label="Design"]:focus-visible')`, 'group keyboard focus');
      await wait(150);
      await shot('group-focus-' + theme);
      await run("document.querySelector('.group-view-tabs .sidebar-group-tab-select').focus();undefined");
      main.webContents.sendInputEvent({type:'keyDown', keyCode:'Tab'});
      main.webContents.sendInputEvent({type:'keyUp', keyCode:'Tab'});
      await wait(200);
      await shot('focus-' + theme);
      await run("document.querySelector('.workspace').style.setProperty('--sidebar-width','290px');undefined");
      await wait(450);
      await checkGroupIcons(true);
      await shot('narrow-' + theme);
      assert(await run("document.querySelector('.favorites-column').offsetWidth < 60"));
      await click('.group-view-system [title="Favorites"]');
      await run(`document.querySelector('[data-favorite-tab-id="dev-1"]').focus();undefined`);
      for (const type of ['keyDown', 'char', 'keyUp']) main.webContents.sendInputEvent({ type, keyCode: type === 'char' ? '\r' : 'Enter' });
      await until(`!!document.querySelector('[data-favorite-tab-id="dev-1"][aria-current="page"]')`, 'keyboard favorite in the rail');
      await shot('favorite-keyboard-' + theme);
      await click('.favorites-column .sidebar-app[aria-label="Mail"]');
      await until("document.querySelector('.group-view-title')?.textContent==='Mail'", 'leave Favorites via the group rail');
      await click('[aria-label="Sidebar layout options"]');
      const menu = nativeMenu();
      const layout = menu.items.find(item => item.label === 'Sidebar Layout').submenu;
      layout.items.find(item => item.label === 'List').click();
      menu.closePopup(main);
      await until("!document.querySelector('[data-group-view]')", 'switch to list');
      await click('.space-title-menu');
      const root = nativeMenu();
      const options = root.items.find(item => item.label === 'Sidebar Layout').submenu;
      assert(options.items.find(item => item.label === 'List').checked);
      options.items.find(item => item.label === 'Use Preferences').click();
      root.closePopup(main);
      await until("!!document.querySelector('[data-group-view]')", 'restore default');
      await click('[data-sidebar-tab-id="mail-0"]');
    }
    await run(`window.groupDrag=new DataTransfer();
      document.querySelector('[data-sidebar-tab-id=mail-2]').closest('.sidebar-group-tab')
        .dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:window.groupDrag}));undefined`);
    await wait(120);
    await run(`for (const type of ['dragover','drop']) document.querySelector('[data-sidebar-group-id=dev]')
      .dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:window.groupDrag}));undefined`);
    await until("JSON.parse(localStorage.getItem('user_apps')).find(tab=>tab.id==='mail-2')?.sessionId==='dev'", 'move tab between columns');
    await run(`document.querySelector('[data-footer-space=work]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));undefined`);
    await wait(180);
    const footer = nativeMenu();
    const layouts = footer.items.find(item => item.label === 'Sidebar Layout').submenu;
    layouts.items.find(item => item.label === 'Icons').click();
    footer.closePopup(main);
    await until("JSON.parse(localStorage.getItem('kudium-space-layouts')).work==='icons'", 'inactive space override');
    assert(await run("!!document.querySelector('[data-group-view]')"));
    console.log('Group View passed');
    return;
  }
  for (const theme of ['light', 'dark']) {
    await appearance(theme);
    const line = await run(`(()=>{const q=s=>document.querySelector(s)?.getBoundingClientRect(),b=r=>({l:r.left,r:r.right,t:r.top,b:r.bottom,m:r.top+r.height/2});return {row:b(q('.sidebar-navigation')),title:b(q('.space-title-menu')),drag:b(q('.space-heading-drag-handle')),search:b(q('.space-search-trigger')),toggle:b(q('.sidebar-navigation .sidebar-header-toggle')),favorites:b(q('.favorites-grid')),tiles:[...document.querySelectorAll('.favorites-grid .sidebar-app')].map(e=>b(e.getBoundingClientRect())),region:getComputedStyle(document.querySelector('.space-heading-drag-handle')).webkitAppRegion,chromeToggle:!!document.querySelector('.browser-chrome .sidebar-header-toggle'),headings:document.querySelectorAll('.space-heading').length}})()`);
    assert(line.title.l >= 82 && line.title.r <= line.drag.l + 34 && line.drag.r <= line.search.l + 1 && line.search.r <= line.toggle.l + 3 && line.toggle.r <= line.row.r + 1, JSON.stringify(line));
    for (const part of ['title', 'search', 'toggle']) assert(Math.abs(line[part].m - line.row.m) < 1, `${part} is centred on the line`);
    assert.equal(line.region, 'drag'); assert(!line.chromeToggle); assert.equal(line.headings, 1);
    assert(line.favorites.t - line.row.b < 14, 'Favorites start right under the top line');
    assert(Math.abs(Math.max(...line.tiles.map((tile) => tile.r)) - line.favorites.r) < 60, 'Tiles share the column edge');
    const marks = await run(`[...document.querySelectorAll('.favorites-grid .sidebar-app')].map(e=>[e.getAttribute('aria-label'),e.querySelector('.favorite-marker')?.textContent||'',[...e.querySelectorAll('.group-icons > .app-icon')].filter(i=>getComputedStyle(i).display!=='none').length])`);
    assert.deepEqual(marks, [['Social', '', 4], ['Pair', '', 2], ['Hocasa', 'H', 0], ['Studio', 'S', 0], ['Plain', '', 0]]);
    await shot(`rest-${theme}`);
    await hover('.sidebar-app[aria-label="Dev"]');
    const chevrons = await run(`[...document.querySelectorAll('.sidebar-folder-label')].map(e=>[e.textContent,getComputedStyle(e.querySelector('svg')).opacity])`);
    assert.deepEqual(Object.fromEntries(chevrons), { Dev: '1', Mail: '0', KudiTrust: '1', Services: '0' });
    await shot(`hover-${theme}`);
    await hover('.space-title-menu'); await shot(`title-hover-${theme}`);
    await click('.space-search-trigger');
    await until(`document.activeElement?.matches('.space-group-search input')`, 'search focus');
    main.webContents.insertText('ser'); await wait(300);
    const field = await run(`(()=>{const f=document.querySelector('.space-group-search').getBoundingClientRect();return {width:f.width,left:f.left,nav:getComputedStyle(document.querySelector('.sidebar-navigation')).webkitAppRegion,toggle:!!document.querySelector('.sidebar-navigation .sidebar-header-toggle').getClientRects().length}})()`);
    assert(field.width > 200 && field.left >= 82 && field.nav === 'drag' && !field.toggle, JSON.stringify(field));
    const span = await run(`(()=>{const f=document.querySelector('.space-group-search').getBoundingClientRect(),r=document.querySelector('.sidebar-navigation').getBoundingClientRect();return {left:f.left-r.left,right:r.right-f.right}})()`);
    if (process.platform === 'darwin') assert(span.left <= 84 && span.right <= 3, `Search fills the line: ${JSON.stringify(span)}`);
    await shot(`search-${theme}`);
    assert.equal(await run(`document.querySelector('.space-search-mode-switch [aria-pressed=true]').textContent`), 'Groups');
    await click('.space-search-mode-switch button:last-child');
    await until(`!!document.querySelector('.space-search-result')`, 'tab results'); await wait(250);
    await shot(`search-tabs-${theme}`);
    main.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Down' }); await wait(250);
    assert(await run(`document.activeElement?.matches('.space-search-result')`), 'Arrow Down enters the tab list');
    await shot(`search-tabs-focus-${theme}`);
    await hover('.space-search-mode-switch button:first-child'); await shot(`search-modes-hover-${theme}`);
    await click('.space-search-mode-switch button:first-child');
    await run(`document.querySelector('.space-group-search input').select();document.querySelector('.space-group-search input').focus();undefined`);
    main.webContents.insertText('disposable'); await until(`document.querySelector('.sidebar-apps .new-tab-button')?.textContent==='Search tabs instead'`, 'tab offer'); await wait(250);
    await shot(`search-no-groups-${theme}`);
    main.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); await wait(200);
    if (await run(`!!document.querySelector('.space-group-search')`)) main.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    await until(`!!document.querySelector('.space-search-trigger')`, 'search closed');
  }

  // The strip and the sidebar share short names; both mark each page on screen.
  assert.deepEqual((await run(`[...document.querySelectorAll('.sidebar-group[data-expanded=true] .sidebar-group-tab-select')].map(e=>e.textContent)`)).slice(0, 2), await run(`[...document.querySelectorAll('.horizontal-tab')].slice(0,2).map(e=>e.querySelector('.horizontal-tab-title,.horizontal-tab-select')?.textContent.trim())`));
  await run(`document.querySelector('#page-tab-mail-1').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:500,clientY:20}));undefined`);
  await wait(250);
  const open = nativeMenu()?.items.find((item) => item.label === 'Open on Right');
  assert(open, 'Open on Right'); open.click(); nativeMenu().closePopup(main);
  await until(`document.querySelectorAll('.page-panel').length===2`, 'split');
  await wait(500);
  const marked = await run(`(()=>{const rows=[...document.querySelectorAll('.sidebar-group[data-expanded=true] .sidebar-group-tab')];return rows.map(e=>[e.classList.contains('active'),e.hasAttribute('data-shown'),getComputedStyle(e).backgroundColor])})()`);
  assert.deepEqual(marked.map(([active, shown]) => [active, shown]), [[false, true], [true, false], [false, false]]);
  assert(new Set(marked.map(([, , color]) => color)).size === 3, 'Focused, shown and resting rows look different');
  await shot('split-dark');

  // The name opens one native menu with the other spaces first.
  await click('.space-title-menu');
  const menu = nativeMenu();
  assert.deepEqual(menu.items.slice(0, 2).map((item) => [item.label, item.checked]), [['Personal', true], ['Work projects', false]]);
  assert(menu.items.some((item) => item.label === 'Create Group…'));
  menu.items[1].click(); menu.closePopup(main);
  await until(`document.querySelector('.space-title-menu')?.textContent==='Work projects'`, 'space switched'); await wait(400);
  await shot('other-space-dark');
  await click('.space-title-menu'); nativeMenu().items[0].click(); nativeMenu().closePopup(main);
  await until(`document.querySelector('.space-title-menu')?.textContent==='Personal'`, 'space restored');

  // Hiding moves the button to the tab row, and keyboard focus follows it.
  await run(`document.querySelector('.sidebar-header-toggle').focus();undefined`);
  await run(`document.activeElement.click();undefined`);
  await until(`document.querySelector('.browser-chrome .sidebar-header-toggle')?.getAttribute('aria-expanded')==='false'`, 'hidden');
  await wait(200);
  assert(await run(`document.activeElement?.classList.contains('sidebar-header-toggle')`), 'Focus follows the sidebar button');
  await shot('hidden-dark');
  await run(`document.activeElement.click();undefined`);
  await until(`!!document.querySelector('.sidebar-navigation .sidebar-header-toggle')`, 'shown');

  for (const theme of ['light', 'dark']) {
    await run(`localStorage.setItem('kudiumbrowser-sidebar-width','240');undefined`); await appearance(theme);
    assert(await run(`(()=>{const n=document.querySelector('.sidebar-navigation'),r=n.getBoundingClientRect(),name=document.querySelector('.space-title-name');return n.scrollWidth<=n.clientWidth+1&&document.querySelector('.sidebar-navigation .sidebar-header-toggle').getBoundingClientRect().right<=r.right+1&&name.clientWidth>=28})()`), 'Narrow line fits');
    await shot(`narrow-${theme}`);
  }
  await click('.space-search-trigger'); await wait(250);
  assert(await run(`document.querySelector('.space-group-search input').getBoundingClientRect().width>70`), 'Narrow search stays usable'); await shot('narrow-search-dark');
  // With the list layout and with the address bar in the sidebar.
  await run(`localStorage.setItem('kudiumbrowser-sidebar-width','440');window.electron.browser.preferences('update',{favoritesLayout:'list'})`); await appearance('dark');
  const names = await run(`[...document.querySelectorAll('.favorites-grid .sidebar-app-copy')].map(e=>Math.round(e.getBoundingClientRect().left))`);
  assert.equal(new Set(names).size, 1, `List names share one edge: ${names}`); await shot('list-dark');
  // Too narrow for columns: a hairline separates Favorites from the groups below.
  for (const theme of ['light', 'dark']) {
    await run(`localStorage.setItem('kudiumbrowser-sidebar-width','270');undefined`); await appearance(theme);
    await run(`window.electron.browser.preferences('update',{favoritesLayout:'icons'})`); await wait(150);
    await run(`localStorage.setItem('kudiumbrowser-sidebar-width','270');undefined`); await appearance(theme);
    await run(`window.electron.browser.preferences('update',{favoritesLayout:'list'})`); await wait(300);
    const right = await run(`Math.round(document.querySelector('.workspace-sidebar').getBoundingClientRect().right)-1`);
    main.webContents.sendInputEvent({ type: 'mouseMove', x: right, y: 500 }); await wait(80);
    main.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, x: right, y: 500 });
    for (let x = right; x > 275; x -= 20) { main.webContents.sendInputEvent({ type: 'mouseMove', button: 'left', modifiers: ['leftButtonDown'], x, y: 500 }); await wait(25); }
    main.webContents.sendInputEvent({ type: 'mouseMove', button: 'left', modifiers: ['leftButtonDown'], x: 275, y: 500 }); await wait(40);
    main.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, x: 275, y: 500 }); await wait(350);
    const gap = await run(`(()=>{const f=[...document.querySelectorAll('.favorites-grid .sidebar-app')].at(-1).getBoundingClientRect(),c=document.querySelector('.current-space-column'),g=document.querySelector('.sidebar-apps .sidebar-app').getBoundingClientRect();return {above:c.getBoundingClientRect().top-f.bottom,below:g.top-c.getBoundingClientRect().top,line:getComputedStyle(c).boxShadow}})()`);
    assert(gap.above >= 8 && gap.below >= 8 && gap.line.includes('inset'), `Stacked lists are separated: ${JSON.stringify(gap)}`);
    await shot(`stacked-${theme}`);
  }
  const toasts = async () => {
    const found = [];
    for (const window of require('electron').BrowserWindow.getAllWindows()) {
      if (window.isDestroyed() || !window.webContents.getURL().startsWith('data:text/html')) continue;
      const title = await window.webContents.executeJavaScript(`document.getElementById('title')?.textContent||''`).catch(() => '');
      if (title.startsWith('Favorites are now')) found.push({ window, title });
    }
    return found;
  };
  const notice = async (title) => {
    for (let i = 0; i < 60; i++) {
      const found = (await toasts()).find((item) => item.title === title && item.window.isVisible());
      if (found) return found.window;
      await wait(50);
    }
    throw Error(`No toast: ${title}`);
  };
  // Automatic follows the width of the sidebar, live, and keeps the same navigation.
  await run(`localStorage.setItem('kudiumbrowser-sidebar-width','300');window.electron.browser.preferences('update',{favoritesLayout:'auto'})`);
  for (const theme of ['light', 'dark']) {
    await run(`localStorage.setItem('kudiumbrowser-sidebar-width','300');undefined`); await appearance(theme);
    const layout = () => run(`document.querySelector('.favorites-space-layout').dataset.layout`);
    assert.equal(await layout(), 'icons'); await shot(`auto-narrow-${theme}`);
    await run(`window.keptFavorite=document.querySelector('.favorites-grid .sidebar-app');undefined`);
    const edge = await run(`(()=>{const r=document.querySelector('.workspace-sidebar').getBoundingClientRect();return {x:Math.round(r.right)-1,y:500}})()`);
    const drag = async (from, to) => {
      main.webContents.sendInputEvent({ type: 'mouseMove', x: from, y: 500 }); await wait(80);
      main.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, x: from, y: 500 });
      for (let step = 1; step <= 8; step++) { main.webContents.sendInputEvent({ type: 'mouseMove', button: 'left', modifiers: ['leftButtonDown'], x: Math.round(from + ((to - from) * step) / 8), y: 500 }); await wait(30); }
      main.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, x: to, y: 500 }); await wait(350);
    };
    await drag(edge.x, edge.x + 150);
    assert.equal(await layout(), 'list', 'A wide sidebar lists Favorites');
    assert(await run(`(()=>{const a=document.querySelector('.favorites-column').getBoundingClientRect(),b=document.querySelector('.current-space-column').getBoundingClientRect();return b.left>=a.right-1&&Math.abs(a.top-b.top)<2&&b.width>190})()`), 'Columns sit side by side');
    assert(await run(`window.keptFavorite===document.querySelector('.favorites-grid .sidebar-app')`), 'Favorites are not rebuilt');
    await shot(`auto-wide-${theme}`);
    const list = await notice('Favorites are now a list');
    fs.writeFileSync(path.join(out, `auto-toast-${theme}.png`), (await list.webContents.capturePage()).toPNG());
    if (theme === 'light') {
      await drag(edge.x + 150, edge.x); assert.equal(await layout(), 'icons', 'Narrowing returns to icons');
      await notice('Favorites are now icons');
    } else {
      // Undo keeps icons at this width, and the choice is saved.
      await list.webContents.executeJavaScript(`document.querySelector('.action').click();undefined`);
      await until(`document.querySelector('.favorites-space-layout').dataset.layout==='icons'`, 'Undo returns to icons');
      assert.equal(await run(`window.electron.browser.preferences('get').then(p=>p.favoritesLayout)`), 'icons');
      await wait(800); assert.equal((await toasts()).length, 0, 'Undo closes the toast without another');
      await shot('auto-undone-dark');
    }
  }
  // The tour highlights the real controls above the page, without using them.
  for (const theme of ['light', 'dark']) {
    await run(`localStorage.setItem('kudiumbrowser-sidebar-width','320');undefined`); await appearance(theme);
    const tabs = await run(`localStorage.getItem('user_apps')`);
    await click('[aria-label="Browser options"]'); await until(`[...document.querySelectorAll('[role=menuitem]')].some(e=>e.textContent.includes('Take a tour'))`, 'options');
    await run(`[...document.querySelectorAll('[role=menuitem]')].find(e=>e.textContent.includes('Take a tour')).click();undefined`);
    const seen = [];
    for (;;) {
      await until(`!!document.querySelector('.feature-tour-popover .driver-popover-title')?.textContent&&document.querySelector('.feature-tour-popover .driver-popover-title').textContent!==${JSON.stringify(seen.at(-1) || '')}`, 'tour step'); await wait(450);
      const step = await run(`(()=>{const p=document.querySelector('.feature-tour-popover'),r=p.getBoundingClientRect(),t=document.querySelector('.driver-active-element').getBoundingClientRect();return {title:p.querySelector('.driver-popover-title').textContent,progress:p.querySelector('.driver-popover-progress-text').textContent,inside:r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,overlap:r.left<t.right&&r.right>t.left&&r.top<t.bottom&&r.bottom>t.top,fits:p.scrollWidth<=p.clientWidth,focus:p.contains(document.activeElement),page:document.querySelector('.feature-tour-cover').getAttribute('data-native-overlay-page')}})()`);
      assert(step.inside && step.fits && !step.overlap && step.focus && step.page !== 'pending', JSON.stringify(step));
      seen.push(step.title); await shot(`tour-${theme}-${seen.length}`);
      if (await run(`!!document.querySelector('.feature-tour-all')`)) break;
      main.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Right' }); main.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Right' });
    }
    assert.equal(seen.length, 11, seen.join(', '));
    if (theme === 'light') { main.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' }); main.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' }); }
    else { await click('.feature-tour-all'); await until(`!!document.querySelector('.onboarding-dialog')`, 'full guide'); await wait(400); await shot('tour-guide-dark'); }
    await until(`!document.querySelector('.driver-popover,.feature-tour-cover')`, 'tour closed');
    assert.equal(await run(`localStorage.getItem('user_apps')`), tabs, 'The tour changes nothing');
  }
  await run(`window.electron.browser.preferences('update',{favoritesLayout:'icons',addressBarPlacement:'sidebar'})`); main.reload();
  await until(`!!document.querySelector('.current-space-column .space-title-menu')`, 'heading above groups'); await wait(700);
  assert(await run(`!!document.querySelector('.browser-chrome .sidebar-header-toggle')&&document.querySelectorAll('.space-heading').length===1`)); await shot('address-in-sidebar-dark');
  console.log(`PASS: space sidebar. Screenshots: ${out}`);
};
