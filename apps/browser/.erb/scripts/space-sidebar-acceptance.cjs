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
    ...group('social', 'Social', [['I', icons.red], ['F', icons.blue], ['X', icons.dark], ['M', icons.green], ['S', icons.amber]], { favorite: true, groupDisplay: 'stack' }),
    ...group('pair', 'Pair', [['I', icons.red], ['F', icons.blue]], { favorite: true }),
    ...group('hocasa', 'Hocasa', [['Muse', icons.ghost]], { favorite: true, groupDisplay: 'stack' }),
    ...group('studio', 'Studio', [['Muse', icons.ghost]], { favorite: true }),
    ...group('plain', 'Plain', groupView
      ? [['One', icons.amber], ['Two', icons.blue], ['Three', icons.green]]
      : [['Solo', icons.amber]], { favorite: true }),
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

  if (process.argv.includes('--discovery-tips')) {
    await run(`window.electron.browser.preferences('update',{showSpaceSuggestions:true})`);
    await run(`localStorage.setItem('kudium-browser-recommendations-v1',JSON.stringify({
      started: Date.now()-6*86400000, hiddenUntil:0, done:['hooks','import','sync','appearance','shortcuts']
    }))`);
    await appearance('light');
    const button = '.browser-recommendations .recommendation-actions button:first-child';
    for (const [label, destination] of [
      ['Switch view', '.favorites-space-layout[data-group-view]'],
      ['Open Devices', '.phone-panel'],
      ['Open Autofill', '.autofill-panel'],
      ['Open Recent tabs', '.recent-tabs-panel'],
    ]) {
      await until(`document.querySelector('${button}')?.textContent === '${label}'`, label);
      await wait(200);
      await click(button);
      await until(`document.querySelector('${destination}')?.checkVisibility({visibilityProperty:true})`, destination);
      await wait(200);
      await shot(label.replaceAll(' ', '-'));
    }
    return;
  }

  if (process.argv.includes('--unread-layouts')) {
    for (const layout of ['auto', 'icons', 'list', 'groups']) {
      for (const theme of ['light', 'dark']) {
        const width = theme === 'light' ? 240 : 480;
        const name = 'unread-' + layout + '-' + theme;
        const grouped = layout === 'groups';
        await run(`localStorage.setItem('kudium-space-layouts', JSON.stringify({default:'${layout}'}));
          localStorage.setItem('kudiumbrowser-sidebar-width','${width}');undefined`);
        await appearance(theme);
        assert(!await run("!!document.querySelector('.unread-trigger')"));
        const snapshot = () => run(`(() => {
          const node=document.querySelector('.favorites-space-layout');
          return [node.dataset.layout,!!node.dataset.groupView,node.clientWidth,localStorage.getItem('kudium-space-layouts')];
        })()`);
        const before = await snapshot();
        assert.equal(before[1], grouped);
        if (layout === 'auto') assert.equal(before[0],width === 240 ? 'icons' : 'list');
        for (const id of ['mail-1', 'mail-2', 'dev-0'])
          main.webContents.send('browser-tab-request', {action:'ai-tab-updated',id});
        await until("document.querySelector('.unread-count')?.textContent==='3'", name);
        await hover('.unread-trigger');
        await shot(name + '-hover');
        await click('.unread-trigger');
        await until("document.querySelectorAll('.unread-section').length===2", name + ' click');
        assert.deepEqual(await snapshot(), before);
        if (!grouped) {
          await click('.unread-trigger');
          assert(!await run("!!document.querySelector('.unread-section')"));
        }
        for (const type of ['keyDown','keyUp']) main.webContents.sendInputEvent({ type, keyCode:'U', modifiers:['alt'] });
        await until("document.querySelectorAll('.unread-section').length===2 && document.activeElement.matches('.unread-trigger')", name + ' shortcut');
        assert.deepEqual(await snapshot(), before);
        await shot(name + '-focus');
        const row = '.unread-section .sidebar-group-tab:has([data-unread-tab-id=dev-0])';
        await hover(row);
        await shot(name + '-row');
        assert(await run(`[...document.querySelectorAll('.unread-section,.unread-trigger,.unread-section .sidebar-group-tab')].every(el=>el.scrollWidth<=el.clientWidth+1)`), name + ' bounds');
        await click(row + ' .sidebar-group-tab-close');
        await until("document.querySelector('.unread-count')?.textContent==='2'", 'mark one read');
        await click('.unread-heading');
        await click('[aria-label="Filter unread tabs"]');
        await main.webContents.insertText('SMS');
        await until("document.querySelectorAll('.unread-section .sidebar-group-tab').length===1", 'search collapsed tabs');
        await main.webContents.insertText(' no match');
        await until("document.querySelector('.group-tab-results')?.textContent.includes('No matching unread tabs')", name + ' empty search');
        await shot(name + '-empty');
        await click('[title="Mark all as read"]');
        await until("!document.querySelector('.unread-trigger')", name + ' mark all');
        main.webContents.send('browser-tab-request', {action:'ai-tab-updated',id:'mail-1'});
        await until("!!document.querySelector('.unread-trigger')", name + ' new reminder');
        await click('.unread-trigger');
        await click('[data-unread-tab-id=mail-1]');
        await until("!document.querySelector('.unread-trigger') && !localStorage.getItem('kudium-unread-tab:mail-1')", name + ' visit original tab');
        await run("document.getElementById('page-tab-mail-0').click();undefined");
        await wait(180);
        assert.deepEqual(await snapshot(), before);
        console.log('PASS', name, before);
      }
    }
    return;
  }
  const folder = '.favorites-grid .sidebar-app[aria-label="Pair"]';
  const checkFavoriteFolder = async name => {
    await until(`!!document.querySelector('${folder} .group-icon-slot > svg')`, 'favorite folder icon');
    await hover(folder);
    await shot('favorite-folder-hover-' + name);
    await click(folder);
    const child = '.favorites-grid [data-sidebar-tab-id="pair-1"]';
    await until(`!!document.querySelector('${child}')?.offsetHeight`, 'expand favorite folder inline');
    await hover(child);
    await shot('favorite-folder-open-' + name);
    if (groupView) {
      await click(child);
      await until(`!!document.querySelector('${child}[aria-current="page"]')`, 'select a tab without leaving Favorites');
      await shot('favorite-folder-selected-' + name);
    }
    main.webContents.sendInputEvent({ type: 'mouseMove', x: 110, y: 22 });
    // Selecting a child gives its native page focus. Return to the sidebar via its remove action.
    main.webContents.focus();
    await run(`document.querySelector('${folder} + .favorite-remove').focus();undefined`);
    for (const type of ['keyDown', 'keyUp']) main.webContents.sendInputEvent({type, keyCode: 'Tab', modifiers: ['shift']});
    await until(`document.activeElement.matches('${folder}:focus-visible')`, 'favorite folder keyboard focus');
    for (const type of ['keyDown', 'keyUp']) main.webContents.sendInputEvent({type, keyCode: 'Left'});
    await until(`document.querySelector('${folder}').getAttribute('aria-expanded')==='false'`, 'collapse favorite folder by keyboard');
    await wait(180);
    assert(await run(`document.activeElement.matches('${folder}:focus-visible')`), 'Keyboard focus stays on the folder');
    await shot('favorite-folder-focus-' + name);
  };
  const checkFavoriteStacks = async expected => {
    const counts = await run(`[...document.querySelectorAll('.favorites-grid .sidebar-app .group-icon-slot')].map(tile => {
      const box = tile.getBoundingClientRect();
      if (tile.querySelector(':scope > svg')) return 'folder';
      const icons = [...tile.children].map(icon => icon.getBoundingClientRect());
      if (icons.length === 1) {
        return Math.abs(icons[0].left + icons[0].width / 2 - box.left - box.width / 2) < 1 ? 1 : -1;
      }
      if (getComputedStyle(tile).display !== 'grid' || box.width !== 24 || box.height !== 24) return -1;
      for (const [i, icon] of icons.entries()) {
        if (!icon.width || !icon.height || icon.left < box.left || icon.right > box.right ||
          icon.top < box.top || icon.bottom > box.bottom || icons.slice(0, i).some(other =>
            icon.left < other.right && other.left < icon.right && icon.top < other.bottom && other.top < icon.bottom)) return -1;
      }
      return icons.length;
    })`);
    assert.deepEqual(counts, expected, 'Favorites uses distinct non-overlapping icons in the list');
  };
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
    const quick = group('quick:default', 'Quick tabs', [['Research', icons.blue], ['Linked article', icons.red], ['Notes', icons.green]])
      .map((tab, i) => ({ ...tab, quickTabUsedAt: Date.now(), ...(i === 1 && { openerTabId: 'quick:default-0', customName: 'Linked article' }) }));
    await run(`localStorage.setItem('kudiumbrowser-quick-tabs',${JSON.stringify(JSON.stringify(quick))});
      localStorage.setItem('kudiumbrowser-sidebar-width','420');
      localStorage.setItem('user_apps',JSON.stringify(JSON.parse(localStorage.getItem('user_apps')).map(tab =>
      ['mail','dev'].includes(tab.sessionId) ? {...tab,sessionProfileId:'fixture'} : tab)));
      window.electron.browser.preferences('update',{favoritesLayout:'groups'})`);
    for (const theme of ['light', 'dark']) {
      // A restored window can still point at a space removed in another window.
      if (theme === 'light') await run("sessionStorage.setItem('kudiumbrowser-active-space','removed-space')");
      await appearance(theme);
      await until("document.querySelectorAll('.group-view-tabs .sidebar-group-tab').length===3", 'active group');
      await checkGroupIcons(false);
      await shot('groups-' + theme);
      const unread = '.group-view-system [title="Unread"]';
      const touch = id => main.webContents.send('browser-tab-request', {action:'ai-tab-updated', id});
      const mark = async label => {
        await run("document.querySelector('.group-view-tabs [data-sidebar-tab-id=mail-1]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));undefined");
        await wait(200);
        const action = nativeMenu()?.items.find(item => item.label === label);
        assert(action, label);
        action.click();
        nativeMenu().closePopup(main);
        await wait(180);
      };
      await mark('Mark as unread');
      await until("!!document.querySelector('[data-sidebar-tab-id=mail-1] [data-activity=unread]')", 'unread marker');
      await shot('unread-dot-' + theme);
      await mark('Mark as read');
      await until("!document.querySelector('.unread-count')", 'manual read');
      await mark('Mark as unread');
      await appearance(theme);
      await until("document.querySelector('.unread-count')?.textContent==='1'", 'restore unread');
      touch('mail-2');
      touch('dev-0');
      touch('dev-0');
      await until("document.querySelector('.unread-count')?.textContent==='3'", 'three distinct unread tabs');
      for (const type of ['keyDown','keyUp']) main.webContents.sendInputEvent({ type, keyCode:'U', modifiers:['alt'] });
      await until("document.querySelectorAll('.unread-section').length===2", 'Unread shortcut');
      await hover('.unread-section .sidebar-group-tab');
      await shot('unread-' + theme);
      await click('.unread-heading');
      await until("document.querySelectorAll('.unread-section .sidebar-group-tab').length===2", 'collapse unread group');
      await click('.group-view-title input');
      await main.webContents.insertText('dev=0');
      await until("document.querySelectorAll('.unread-section .sidebar-group-tab').length===1", 'find collapsed unread');
      await click('.unread-section [data-sidebar-tab-id=dev-0]');
      await until("document.querySelector('.group-view-title')?.textContent==='Dev' && document.querySelector('.unread-count')?.textContent==='2'", 'open original group');
      await click(unread);
      await click('.unread-section .sidebar-group-tab-close');
      await until("document.querySelector('.unread-count')?.textContent==='1'", 'mark one');
      await click('[title="Mark all as read"]');
      await until("!document.querySelector('.unread-count')", 'mark all');
      await click('.favorites-column .sidebar-app[aria-label="Mail"]');
      await click('.group-view-tabs [data-sidebar-tab-id=mail-0]');
      // Switch straight out of an active filter, with and without matches.
      const activePage = await run("sessionStorage.getItem('user_last_app_id') || localStorage.getItem('user_last_app_id')");
      for (const query of ['mail=1', 'no such tab']) {
        await click('.group-view-tabs .group-tab-filter input');
        await main.webContents.insertText(query);
        await until("document.querySelector('.group-view-tabs input').value===" + JSON.stringify(query), 'tab query');
        assert.equal(await run("document.querySelectorAll('.group-tab-results .sidebar-group-tab').length"), query === 'mail=1' ? 1 : 0);
        // A second window can change the shared startup preference mid-search.
        await run("localStorage.setItem('kudiumbrowser-active-space', 'work')");
        await click('.favorites-column .sidebar-app[aria-label="Dev"]');
        await until("document.querySelector('.group-view-title')?.textContent==='Dev' && !document.querySelector('.group-view-tabs input').value", 'leave focused tab filter');
        await click('.favorites-column .sidebar-app[aria-label="Mail"]');
        await until("document.querySelectorAll('.group-view-tabs .sidebar-group-tab').length===3", 'return to unfiltered Mail');
        assert.equal(await run("sessionStorage.getItem('user_last_app_id') || localStorage.getItem('user_last_app_id')"), activePage);
        await run("localStorage.setItem('kudiumbrowser-active-space', 'default')");
      }
      const jump = async (keyCode, title, shift = false) => {
        for (const type of ['keyDown', 'keyUp']) main.webContents.sendInputEvent({
          type, keyCode, modifiers: [process.platform === 'darwin' ? 'meta' : 'control', 'alt', ...(shift ? ['shift'] : [])],
        });
        await until(`document.querySelector('.group-view-title')?.textContent===${JSON.stringify(title)}`, 'shortcut ' + keyCode + ' to ' + title);
      };
      const page = await run("localStorage.getItem('user_last_app_id')");
      await jump('0', 'Favorites');
      await jump('1', 'Quick tabs');
      await jump('2', 'Dev');
      await jump('Down', 'Design');
      await jump('Up', 'Dev');
      await jump('Up', 'Services');
      await jump('Down', 'Dev');
      const slotMenu = async () => {
        await run(`document.querySelector('.favorites-column [aria-label="Design"].sidebar-app').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));undefined`);
        await wait(220);
        return nativeMenu().items.find(item => item.label === 'Group shortcut').submenu;
      };
      const slots = await slotMenu();
      assert.equal(slots.items.filter(item=>/^[2-9]/.test(item.label)).length, 8);
      slots.items.find(item=>item.label.startsWith('9')).click();
      nativeMenu().closePopup(main);
      await until("JSON.parse(localStorage.getItem('kudium-group-numbers:default'))?.[9]==='design'", 'save number');
      await jump('9', 'Design');
      const letters = (await slotMenu()).items.find(item=>item.label==='Letters').submenu;
      letters.items.find(item=>item.label.startsWith('A')).click();
      nativeMenu().closePopup(main);
      await until("JSON.parse(localStorage.getItem('kudium-group-numbers:default'))?.A==='design'", 'save letter');
      await jump('2', 'Dev');
      await jump('A', 'Design', true);
      await until("!JSON.parse(localStorage.getItem('kudium-group-numbers:default'))?.[9]", 'release previous number');
      await jump('3', 'Mail');
      assert.equal(await run("localStorage.getItem('user_last_app_id')"), page, 'Browsing groups preserves the page');
      const checkHints = async name => {
        main.webContents.send('browser-shortcut','shortcut-hints-start');
        await wait(480);
        const labels = await run("[...document.querySelectorAll('.shortcut-hint-badge:not([hidden])')].map(el=>el.textContent)");
        const keys = name.includes('narrow') ? '012345' : '012A34';
        for (const digit of keys) {
          assert.ok(labels.some(label=>label.endsWith(digit)), 'Missing hint ' + digit + ' in ' + labels);
        }
        const offsets = await run(`[...document.querySelectorAll('.favorites-column .sidebar-app[data-shortcut-hint-attached]')].map((row,index)=>{
          const r = row.getBoundingClientRect();
          const key = ${JSON.stringify(keys)}[index];
          const badge = [...document.querySelectorAll('.shortcut-hint-badge:not([hidden])')].find(el=>
            el.textContent.endsWith(key) && /⇧|Shift/.test(el.textContent) === /[A-Z]/.test(key));
          const b = badge?.getBoundingClientRect();
          return b ? Math.abs(b.y+b.height/2-r.y-r.height/2) : -1;
        })`);
        assert.ok(offsets.length>=6 && offsets.every(d=>d>=0 && d<=1), 'Centered hints ' + offsets);
        // capturePage excludes the native overlay. Show its HTML fallback for review.
        await run("document.querySelector('.shortcut-hints-layer').dataset.native='false';undefined");
        await wait(120);
        await shot(name + theme);
        main.webContents.send('browser-shortcut','shortcut-hints-end');
        await wait(120);
      };
      await checkHints('group-shortcuts-');
      (await slotMenu()).items.find(item=>item.label==='Use sidebar order').click();
      nativeMenu().closePopup(main);
      await until("!JSON.parse(localStorage.getItem('kudium-group-numbers:default'))?.A", 'restore sidebar order');
      await jump('4', 'Mail');
      const filter = '.group-view-tabs .group-tab-filter input';
      const press = keyCode => {
        for (const type of ['keyDown', 'keyUp']) main.webContents.sendInputEvent({ type, keyCode });
      };
      const listTops = () => run("[...document.querySelectorAll('.group-view-system,.group-tab-results')].map(el=>el.getBoundingClientRect().top)");
      const before = await listTops();
      assert.equal(before.length, 2);
      assert.equal(await run("document.querySelectorAll('.group-tab-filter input').length"), 2);
      await hover('.favorites-list-heading');
      await shot('group-search-hover-' + theme);
      await click('.favorites-list-heading input');
      await main.webContents.insertText('services');
      await until("!!document.querySelector('.favorites-column [aria-label=Services]') && !document.querySelector('.favorites-column [aria-label=Mail]')", 'filter groups inside a collapsed collection');
      assert.equal(await run("document.querySelector('.group-view-title').textContent"), 'Mail');
      await wait(120);
      await shot('filtered-groups-' + theme);
      await main.webContents.insertText(' missing');
      await until("!!document.querySelector('.favorites-column .group-view-empty')", 'empty group filter');
      await wait(120);
      await shot('group-empty-' + theme);
      press('Escape');
      await until("!!document.querySelector('.favorites-column [aria-label=Mail]')", 'clear group filter');
      press('Escape');
      await until("!document.querySelector('.favorites-list-heading input:focus')", 'restore Groups heading');
      assert.deepEqual(await listTops(), before);
      await hover('.group-view-title');
      await shot('title-hover-' + theme);
      await click(filter);
      await until("document.activeElement.matches('.group-view-tabs input')", 'open tab filter');
      await hover(filter);
      await shot('filter-hover-' + theme);
      await click(filter);
      // Once visited, the fixture pages all report the same live title.
      await main.webContents.insertText(theme === 'light' ? 'sMs' : 'MaIl=2');
      await until("document.querySelectorAll('.group-tab-results .sidebar-group-tab').length===1 && !!document.querySelector('.group-tab-results [data-sidebar-tab-id=mail-2]')", 'filter by title or URL');
      await wait(120);
      assert.deepEqual(await listTops(), before);
      await shot('filter-focus-' + theme);
      await main.webContents.insertText(' nonexistent');
      await until("!!document.querySelector('.group-tab-results [role=status]')", 'empty filter');
      await wait(120);
      await shot('filter-empty-' + theme);
      press('Escape');
      await until("document.querySelectorAll('.group-tab-results .sidebar-group-tab').length===3", 'clear with Escape');
      await main.webContents.insertText('mail=1');
      await until("document.querySelectorAll('.group-tab-results .sidebar-group-tab').length===1", 'filter by URL');
      await click('.group-view-title .group-tab-filter button');
      assert(await run("document.activeElement.matches('.group-tab-filter input') && !document.activeElement.value"));
      await main.webContents.insertText('mail=1');
      press('Enter');
      await until("!!document.querySelector('.group-tab-results .active [data-sidebar-tab-id=mail-1]')", 'open first match');
      await hover('.sidebar-app[aria-label="Design"]');
      await shot('row-' + theme);
      await click('[data-sidebar-tab-id="mail-1"]');
      await hover('.group-view-tabs .sidebar-group-tab');
      await shot('hover-' + theme);
      await click('.sidebar-app[aria-label="Services"]');
      await until("document.querySelector('.group-view-title')?.textContent==='Services'", 'nested group');
      assert(await run("!document.querySelector('.group-view-title input').value"));
      await hover('.group-view-title');
      await click('.group-view-add');
      await until("!!document.querySelector('.command-dialog')", 'add tab from group heading');
      await shot('new-tab-' + theme);
      assert(await run("document.querySelector('.command-dialog').textContent.includes('Services')"));
      await click('.command-dismiss');
      await until("!document.querySelector('.command-dialog')", 'dismiss new tab');
      await click('.sidebar-app[aria-label="Mail"]');
      await until("!!document.querySelector('.group-view-tabs .active [data-sidebar-tab-id=mail-1]')", 'remembered tab');
      await click('.group-view-system [title="Favorites"]');
      await until("document.querySelectorAll('.group-view-tabs .favorite-row').length===7", 'favorites');
      await checkFavoriteStacks([4, 'folder', 1, 'folder', 'folder']);
      await checkFavoriteFolder('groups-' + theme);
      // Exercise the real four-icon tile against each smaller host's production rules.
      const clipped = await run(`(() => {
        const tile = document.querySelector('.favorites-grid .group-icons');
        return ['address-group-badge', 'assistant-page-header', 'autofill-source-heading',
          'archive-sidebar-list', 'ai-context-menu-item', 'ai-reference-link', 'ai-composer'].filter(name => {
          const host = document.createElement('div');
          host.className = name;
          host.style.cssText = 'position:fixed;left:-500px;display:flex;width:200px';
          const copy = host.appendChild(tile.cloneNode(true));
          document.body.append(host);
          const bounds = copy.getBoundingClientRect();
          const cells = [...copy.children].map(icon => icon.getBoundingClientRect());
          host.remove();
          return cells.length !== 4 || cells.some(cell => !cell.width || !cell.height ||
            cell.left < bounds.left - .5 || cell.right > bounds.right + .5 ||
            cell.top < bounds.top - .5 || cell.bottom > bounds.bottom + .5);
        });
      })()`);
      assert.deepEqual(clipped, [], 'Shared group stacks fit the available control');
      await click(filter);
      await main.webContents.insertText('soCiAl');
      await until("document.querySelectorAll('.favorite-row').length===1 && !!document.querySelector('.favorite-row [aria-label=Social]')", 'favorite group filter');
      await wait(150);
      await shot('favorites-filter-' + theme);
      press('Escape');
      await until("document.querySelectorAll('.favorite-row').length===7", 'restore favorites');
      await main.webContents.insertText('dev=1');
      await until("document.querySelectorAll('.favorite-row').length===1 && !!document.querySelector('[data-favorite-tab-id=dev-1]')", 'favorite tab URL filter');
      press('Escape');
      await until("document.querySelectorAll('.favorite-row').length===7", 'clear favorite URL filter');
      await hover('.favorites-grid .sidebar-app[aria-label="Social"]');
      await shot('favorite-stack-hover-' + theme);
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
      const child = '[data-sidebar-tab-id="quick:default-1"]';
      const toggle = '.quick-tabs-list .folder-tab-branch-toggle';
      await until(`!!document.querySelector('.quick-tabs-list .folder-tab-branch-children ${child}')`, 'nested quick tab');
      await hover('.quick-tabs-list .folder-tab-branch-header');
      await shot('quick-' + theme);
      const actions = await run(`[...document.querySelectorAll('.quick-tabs-list .folder-tab-branch-header button')].map(b => b.getBoundingClientRect().left)`);
      assert.equal(new Set(actions).size, 3, 'Keep, Close and Collapse have separate positions');
      await click(toggle);
      await until(`!document.querySelector('${child}')`, 'collapse quick links');
      const addPosition = await at('.quick-tabs .group-view-add');
      await click(filter);
      await main.webContents.insertText('article');
      await until(`document.querySelectorAll('.quick-tabs-list .sidebar-group-tab').length===1 && !!document.querySelector('${child}')`, 'search collapsed quick links');
      await wait(150);
      assert(await run(`!document.querySelector('[aria-label="Close all quick tabs"]')`), 'Filtering cannot close hidden tabs');
      assert.deepEqual(await at('.quick-tabs .group-view-add'), addPosition);
      await shot('quick-filter-' + theme);
      press('Escape');
      await until(`!document.querySelector('${child}')`, 'restore collapsed quick links');
      await hover('.quick-tabs-list .folder-tab-branch-header');
      await click(toggle);
      await until(`!!document.querySelector('${child}')`, 'expand quick links');
      await hover(child);
      await click(`.quick-tabs-list .sidebar-group-tab:has(${child}) .sidebar-group-tab-close`);
      await until("!JSON.parse(localStorage.getItem('kudiumbrowser-quick-tabs')).some(t=>t.id==='quick:default-1')", 'remove nested quick tab');
      main.webContents.send('browser-shortcut','reopen-tab');
      await until("JSON.parse(localStorage.getItem('kudiumbrowser-quick-tabs')).some(t=>t.id==='quick:default-1' && t.parentTabId==='quick:default-0')", 'restore nested quick tab');
      assert(await run("!JSON.parse(localStorage.getItem('user_apps')).some(t=>t.id==='quick:default-1')"), 'Quick undo stays out of saved groups');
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
      await checkHints('group-shortcuts-narrow-');
      await hover('.group-view-title');
      await shot('title-narrow-' + theme);
      await run("document.querySelector('.group-view-tabs .sidebar-group-tab-select').focus();undefined");
      press('/');
      await until("document.activeElement.matches('.group-view-tabs input')", 'keyboard tab filter');
      await click(filter);
      await main.webContents.insertText('mail=2');
      await until("document.querySelectorAll('.group-tab-results .sidebar-group-tab').length===1", 'narrow filter');
      press('Down');
      await until("document.activeElement.matches('[data-sidebar-tab-id=mail-2]')", 'focus matching tab');
      await wait(120);
      await shot('filter-narrow-' + theme);
      touch('dev-0');
      touch('mail-2');
      await until("!!document.querySelector('.unread-count')", 'Unread rail');
      await click(unread);
      await run("document.querySelector('.unread-section .sidebar-group-tab-select').focus();undefined");
      press('Tab');
      await wait(150);
      await shot('unread-narrow-' + theme);
      await click('[title="Mark all as read"]');
      assert(await run("document.querySelector('.favorites-column').offsetWidth < 60"));
      await click('.group-view-system [title="Favorites"]');
      await checkFavoriteFolder('rail-' + theme);
      await run(`document.querySelector('[data-favorite-tab-id="dev-1"]').focus();undefined`);
      for (const type of ['keyDown', 'char', 'keyUp']) main.webContents.sendInputEvent({ type, keyCode: type === 'char' ? '\r' : 'Enter' });
      await until(`!!document.querySelector('[data-favorite-tab-id="dev-1"][aria-current="page"]')`, 'keyboard favorite in the rail');
      await shot('favorite-keyboard-' + theme);
      await click('.group-view-system [title="Quick Tabs"]');
      await hover('.quick-tabs-list .folder-tab-branch-header');
      await shot('quick-narrow-' + theme);
      await click(filter);
      await main.webContents.insertText('no-such-result');
      await until("!!document.querySelector('.quick-tabs [role=status]')", 'empty Quick tabs filter');
      await wait(120);
      await shot('quick-empty-' + theme);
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
    for (const count of [20, 21]) {
      const many = Array.from({ length: count }, (_, i) => group(
        i ? 'extra' + i : 'mail', i ? 'Project ' + i : 'Mail',
        Array.from({ length: i ? 1 : count - 10 }, (_, n) => ['Page ' + n, icons.green]),
      )).flat();
      await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(many))});
        localStorage.setItem('user_last_app_id','mail-0');
        localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});undefined`);
      await appearance(count === 20 ? 'light' : 'dark');
      await until(`document.querySelectorAll('.group-tab-results .sidebar-group-tab').length===${count - 10}`, 'large group tab list');
      assert.equal(await run("document.querySelectorAll('.group-tab-filter input').length"), 2);
      await shot('inline-' + count);
    }
    await click('.group-view-tabs .group-tab-filter input');
    await main.webContents.insertText('mail=');
    await hover('.group-tab-results [data-sidebar-tab-id="mail-1"]');
    await click('.group-tab-results .sidebar-group-tab:has([data-sidebar-tab-id="mail-1"]) .sidebar-group-tab-close');
    await until("document.querySelectorAll('.group-tab-results .sidebar-group-tab').length===10", 'close across threshold');
    assert.equal(await run("document.querySelector('.group-view-tabs input').value"), 'mail=');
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
  await checkFavoriteStacks([4, 'folder', 1, 'folder', 'folder']);
  await checkFavoriteFolder('list-dark');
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
    await until(`!!document.querySelector('${folder} .group-icon-slot > svg')`, 'Automatic restores the saved folder style');
    await shot(`auto-wide-${theme}`);
    const list = await notice('Favorites are now a list');
    fs.writeFileSync(path.join(out, `auto-toast-${theme}.png`), (await list.webContents.capturePage()).toPNG());
    if (theme === 'light') {
      await drag(edge.x + 150, edge.x); assert.equal(await layout(), 'icons', 'Narrowing returns to icons');
      await until(`!!document.querySelector('${folder} .group-icons')`, 'Automatic uses compact icons again');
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
