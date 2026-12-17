const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');

module.exports = async ({ main, evaluate, out, url, nativeMenu }) => {
  const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  const until = async expression => {
    for (let attempt = 0; attempt < 80; attempt++) {
      if (await evaluate(main, expression)) return;
      await wait(30);
    }
    fs.writeFileSync(path.join(out, 'space-search-failure.png'), (await main.capturePage()).toPNG());
    const state=await evaluate(main, `({active:document.activeElement?.outerHTML,heading:document.querySelector('.space-heading')?.outerHTML,sidebar:document.querySelector('.workspace-sidebar')?.getBoundingClientRect().toJSON(),favoriteStyles:Array.from(document.querySelectorAll('.favorites-grid .sidebar-app'),b=>({name:b.getAttribute('aria-label'),style:b.getAttribute('style'),active:b.getAttribute('aria-current')})),tabColors:Array.from(document.querySelectorAll('.horizontal-tab'),b=>({id:b.dataset.tabMotion,style:b.getAttribute('style')}))})`);
    state.pages = await Promise.all(main.contentView.children.filter(view=>view.webContents && !view.webContents.isDestroyed()).map(async view=>({url:view.webContents.getURL(),meta:await view.webContents.executeJavaScript(`document.querySelector('meta[name="theme-color"]')?.content`).catch(()=>undefined)})));
    throw new Error('Space search timed out: ' + expression + ' '+JSON.stringify(state));
  };
  const spaces = [
    { id: 'default', name: 'Personal', color: 'iris', folders: [{ id: 'work', name: 'Atlas Studio' }] },
    { id: 'other', name: 'Other', color: 'green', folders: [] },
  ];
  const tabs = [
    { id: 'favorite', sessionId: 'favorite-group', sessionName: 'Reference', customName: 'Pinned reference', name: 'Reference', favorite: true },
    ...[2, 3].flatMap(count => Array.from({length:count}, (_, index) => ({
      id: 'favorite-' + count + '-' + index,
      sessionId: 'favorite-' + count,
      sessionName: count === 2 ? 'Pair' : 'Stack',
      name: 'Favorite ' + index,
      favorite: true,
      url: url + '/favorite-theme?color=' + (count === 2 ? ['c0392b', '568fe0'][index] : 'none'),
      icon: 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" rx="4" fill="' + ['#4a6966', '#b77952', '#697da8'][index] + '"/></svg>').toString('base64'),
    }))),
    { id: 'research', sessionId: 'research-group', sessionName: 'Café Research', name: 'Home', folderId: 'work', pinned: true, groupDisplay: 'folder', tabLinksCollapsed: true },
    { id: 'faq', sessionId: 'research-group', sessionName: 'Café Research', customName: 'Trading availability FAQ', name: 'FAQ', folderId: 'work', pinned: true, parentTabId: 'research', url: url + '/theme-fixture?market=alpaca' },
    { id: 'planning', sessionId: 'planning-group', sessionName: 'Planning', name: 'Home', folderId: 'work', pinned: true, groupDisplay: 'folder' },
    { id: 'shopping', sessionId: 'shopping-group', sessionName: 'Shopping', name: 'Home', pinned: false, groupDisplay: 'folder' },
    { id: 'foreign', sessionId: 'foreign-group', sessionName: 'Research elsewhere', name: 'Home', spaceId: 'other' },
    { id: 'archived', sessionId: 'archived-group', sessionName: 'Research archived', name: 'Home', archived: true },
  ].map(tab => ({ url: url + '/theme-fixture', icon: '', spaceId: 'default', ...tab }));
  await evaluate(main, `window.electron.browser.preferences('update', { setupCompleted: true, nestedLinkTabs: true })`);
  await evaluate(main, `localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','shopping');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});localStorage.setItem('kudiumbrowser-collapsed-spaces','["default"]');localStorage.setItem('kudiumbrowser-collapsed-folders','["work"]');undefined`);
  await main.reload();
  await until(`!!document.querySelector('.space-search-trigger')`);
  await wait(500);
  const click = async selector => {
    const point = await evaluate(main, `(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
    main.focus(); main.webContents.focus();
    main.webContents.sendInputEvent({type:'mouseMove', ...point});
    await wait(100);
    main.webContents.sendInputEvent({ type: 'mouseDown', button: 'left', clickCount: 1, ...point });
    main.webContents.sendInputEvent({ type: 'mouseUp', button: 'left', clickCount: 1, ...point });
    await wait(70);
  };
  const names = () => evaluate(main, `[...document.querySelectorAll('#space-group-list .space-search-result')].map(b=>b.getAttribute('aria-label'))`);
  const headerLayout = () => evaluate(main, `(()=>{const h=document.querySelector('.space-heading').getBoundingClientRect();return {top:h.top,bottom:h.bottom,height:h.height,favoriteHeight:document.querySelector('.favorites-grid').getBoundingClientRect().height}})()`);
  const assertStable = (actual, expected, message) => assert(Object.keys(expected).every(key => Math.abs(actual[key]-expected[key]) < 0.5), message + ': ' + JSON.stringify({actual,expected}));
  assert(await evaluate(main, `!document.querySelector('#space-group-list').hidden`), 'Legacy space collapse never hides the group list');
  if (process.argv.includes('--collapse-groups-only')) {
    const collapse = async () => {
      await click('.space-title-menu');
      let item;
      for (let attempt=0; attempt<40; attempt++) {
        item=nativeMenu()?.items.find(candidate=>candidate.label==='Collapse Groups');
        if(item) break;
        await wait(30);
      }
      assert(item, 'Space menu always offers Collapse Groups');
      assert(!nativeMenu().items.some(candidate=>candidate.label==='Expand Groups'));
      item.click();
      nativeMenu().closePopup();
      await until(`!document.querySelector('.sidebar-group[data-expanded=true]')`);
    };
    await click('.folder-heading');
    await until(`document.querySelector('.folder-heading').getAttribute('aria-expanded')==='true'`);
    for (const name of ['Shopping', 'Café Research', 'Planning']) {
      await click(`.sidebar-app[aria-label="${name}"] .group-icon-slot`);
      await until(`document.querySelector('.sidebar-app[aria-label="${name}"]').getAttribute('aria-expanded')==='true'`);
    }
    const before=await evaluate(main, `({selected:localStorage.getItem('user_last_app_id'),tabs:JSON.parse(localStorage.getItem('user_apps'))})`);
    await collapse();
    assert(await evaluate(main, `!document.querySelector('#space-group-list').hidden&&['Shopping','Café Research','Planning'].every(name=>document.querySelector('.sidebar-app[aria-label="'+name+'"]').getBoundingClientRect().height>0)`), 'All group headers remain visible');
    await until(`JSON.parse(localStorage.getItem('user_apps')).filter(tab=>!tab.favorite&&!tab.archived&&tab.spaceId==='default').every(tab=>tab.sessionChromeCollapsed===true)`);
    const after=await evaluate(main, `({selected:localStorage.getItem('user_last_app_id'),tabs:JSON.parse(localStorage.getItem('user_apps'))})`);
    assert.equal(after.selected,before.selected,'Collapsing preserves the active tab');
    assert.deepEqual(after.tabs,before.tabs.map(tab=>!tab.favorite&&!tab.archived&&tab.spaceId==='default'?{...tab,sessionChromeCollapsed:true}:tab),'Only group expansion metadata changes');
    await collapse();
    await main.reload();
    await until(`!!document.querySelector('.space-search-trigger')`);
    assert(await evaluate(main, `!document.querySelector('#space-group-list').hidden&&!document.querySelector('.sidebar-group[data-expanded=true]')`), 'Groups stay folded and visible after reload');
    await click('.folder-heading');
    await until(`document.querySelector('.folder-heading').getAttribute('aria-expanded')==='false'`);
    await click('.space-search-trigger');
    main.webContents.insertText('atlas');
    await until(`document.querySelector('.space-search-status')?.textContent==='2 groups'`);
    await collapse();
    assert(await evaluate(main, `document.querySelector('.space-group-search input').value==='atlas'&&document.querySelectorAll('#space-group-list .sidebar-app').length===2`), 'Collapse keeps search text and results');
    await click('.space-group-search input');main.webContents.sendInputEvent({type:'keyDown',keyCode:'Down'});main.webContents.sendInputEvent({type:'keyUp',keyCode:'Down'});await until(`!!document.querySelector('.space-search-suggestions [role=option]')`);main.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});main.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});await until(`!!document.querySelector('[aria-label="Clear group filter"]')`);main.webContents.insertText('availability');await evaluate(main,`document.activeElement.blur();undefined`);await until(`!!document.querySelector('[aria-label="Reveal Trading availability FAQ in group"]')`);await click('[aria-label="Reveal Trading availability FAQ in group"]');
    await until(`!document.querySelector('.space-group-search')&&document.activeElement?.getAttribute('data-sidebar-tab-id')==='faq'`);
    assert(await evaluate(main, `document.querySelector('.folder-heading').getAttribute('aria-expanded')==='true'&&document.querySelector('.sidebar-app[aria-label="Café Research"]').getAttribute('aria-expanded')==='true'&&document.querySelector('[data-sidebar-tab-id="faq"]').closest('.folder-tab-branch-children')&&document.querySelector('[data-sidebar-tab-id="faq"]').closest('.sidebar-group-tab').classList.contains('active')`), 'Target reveals and focuses a nested tab through its collapsed collection and group');
    await wait(500);
    assert(await evaluate(main, `document.activeElement?.getAttribute('data-sidebar-tab-id')==='faq'&&document.querySelector('.sidebar-app[aria-label="Café Research"]').getAttribute('aria-expanded')==='true'`), 'Pending bulk collapse cannot override a later reveal');
    await click('.space-search-trigger');
    main.webContents.insertText('reference');
    await until(`document.querySelector('.space-search-status')?.textContent==='1 group'`);
    await click('.space-group-search input');main.webContents.sendInputEvent({type:'keyDown',keyCode:'Down'});main.webContents.sendInputEvent({type:'keyUp',keyCode:'Down'});await until(`!!document.querySelector('.space-search-suggestions [role=option]')`);main.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});main.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});await until(`!!document.querySelector('[aria-label="Clear group filter"]')`);await evaluate(main,`document.activeElement.blur();undefined`);await until(`!!document.querySelector('[aria-label="Reveal Pinned reference in group"]')`);await click('[aria-label="Reveal Pinned reference in group"]');
    await until(`!document.querySelector('.space-group-search')&&document.activeElement?.getAttribute('data-sidebar-group-id')==='favorite-group'`);
    console.log('PASS: Collapse Groups folds every group, preserves visible headers, tabs, collections and search, stays collapsed on repeat, and persists across reload.');
    console.log('PASS: Search targets clear the filter, select and focus nested tabs through collapsed containers, and reveal favorite tiles.');
    return;
  }
  const initialLayout = await headerLayout();
  if (process.argv.includes('--space-search-autocomplete-only')) {
    await click('.space-search-trigger');
    main.focus();main.webContents.focus();
    await evaluate(main, `document.querySelector('.space-group-search input')?.focus();undefined`);
    await until(`document.activeElement?.matches('.space-group-search input')`);
    main.webContents.sendInputEvent({type:'keyDown',keyCode:'Down'});main.webContents.sendInputEvent({type:'keyUp',keyCode:'Down'});
    await until(`!!document.querySelector('.space-search-suggestions')`);
    main.webContents.insertText('cafe');
    await until(`document.querySelector('.space-group-search input')?.value==='cafe'&&document.querySelector('.space-search-suggestions [role=option]')?.textContent.includes('Café Research')`);
    main.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});
    main.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});
    await until(`document.querySelector('[aria-label="Clear group filter"]')?.title.includes('Café Research')&&document.querySelector('.space-group-search input')?.value===''`);
    await wait(300);
    fs.writeFileSync(path.join(out,'space-search-geometry.json'),JSON.stringify(await evaluate(main, `(()=>{const h=document.querySelector('.space-heading'),p=document.querySelector('.space-search-suggestions'),i=h.querySelector('input');return {header:h.getBoundingClientRect().toJSON(),popup:p?.getBoundingClientRect().toJSON(),input:i.getBoundingClientRect().toJSON(),clear:h.querySelector('.space-group-search >button:last-child').getBoundingClientRect().toJSON(),controls:[...h.querySelectorAll('.space-title-action,.space-scope-trigger')].map(e=>getComputedStyle(e).display),focus:document.activeElement?.outerHTML}})()`),null,2));
    fs.writeFileSync(path.join(out,'space-search-autocomplete-geometry.png'),(await main.capturePage()).toPNG());
    assert(await evaluate(main, `(()=>{const h=document.querySelector('.space-heading'),p=document.querySelector('.space-search-suggestions'),i=h.querySelector('input'),x=h.querySelector('.space-group-search >button:last-child'),r=document.querySelector('.sidebar-navigation').getBoundingClientRect(),d=p.getBoundingClientRect();return Math.abs(r.width-d.width)<.5&&Math.abs(r.left-d.left)<.5&&x.getBoundingClientRect().left>=i.getBoundingClientRect().right&&[...h.querySelectorAll('.space-title-menu,.space-scope-trigger')].every(e=>getComputedStyle(e).display==='none')})()`),'Popup spans the sidebar, clear trails input, the name and Focus hide while typing');
    assert(await evaluate(main, `getComputedStyle(document.querySelector('.sidebar-tab-list-region')).visibility==='hidden'`),'Underlying controls cannot show through the glass');
    assert(await evaluate(main, `!document.querySelector('.space-search-suggestions').textContent.includes('Planning')`),'Completion limits suggestions to selected group');
    fs.writeFileSync(path.join(out,'space-search-autocomplete.png'),(await main.capturePage()).toPNG());
    await evaluate(main, `document.querySelector('.space-group-search input').blur();undefined`);
    assert(await evaluate(main, `[...document.querySelectorAll('.space-heading > .space-scope-trigger')].every(e=>getComputedStyle(e).display==='none')`),'Dismissing suggestions preserves input width');
    assert(await evaluate(main, `getComputedStyle(document.querySelector('.sidebar-tab-list-region')).visibility==='visible'`),'Dismissal restores the existing list');
    await click('.space-group-search input');
    main.webContents.insertText('FAQ');
    main.webContents.sendInputEvent({type:'keyDown',keyCode:'Down'});main.webContents.sendInputEvent({type:'keyUp',keyCode:'Down'});
    await until(`document.querySelector('.space-search-suggestions [role=option]')?.textContent.includes('Trading availability FAQ')`);
    main.webContents.sendInputEvent({type:'keyDown',keyCode:'Enter'});
    main.webContents.sendInputEvent({type:'keyUp',keyCode:'Enter'});
    await until(`localStorage.getItem('user_last_app_id')==='faq'`);
    console.log('PASS: Production space search completes groups with Tab, searches only their tabs, opens a tab with Enter, matches field geometry and preserves input width after dismissal.');
    return;
  }
  if (process.argv.includes('--space-search-shortcut-only')) {
    const shortcut = async () => {
      main.focus();main.webContents.focus();await wait(100);
      main.webContents.sendInputEvent({type:'keyDown',keyCode:'Meta',modifiers:['meta']});
      main.webContents.sendInputEvent({type:'keyDown',keyCode:'f',modifiers:['meta','alt']});
      await until(`document.activeElement?.matches('.space-group-search input')`);
      main.webContents.sendInputEvent({type:'keyUp',keyCode:'f',modifiers:['meta','alt']});
      main.webContents.sendInputEvent({type:'keyUp',keyCode:'Meta'});
    };
    for (const mode of ['compact','hidden']) {
      await evaluate(main, `localStorage.setItem('kudiumbrowser-sidebar-visible-mode',${JSON.stringify(mode === 'compact' ? 'compact' : 'expanded')});localStorage.setItem('kudiumbrowser-sidebar-hidden',${JSON.stringify(String(mode === 'hidden'))});undefined`);
      await main.reload();await until(`!!document.querySelector('.space-heading')`);await wait(350);
      await shortcut();
      assert(await evaluate(main, `!document.querySelector('.workspace-sidebar').hidden&&!document.querySelector('.workspace').classList.contains('compact-sidebar')`),'Shortcut reveals the expanded current-space sidebar');
      assert.equal(await evaluate(main, `document.activeElement.getAttribute('aria-label')`),'Search Personal');
      assert.equal(await evaluate(main, `document.activeElement.getAttribute('aria-keyshortcuts')`),'Meta+Alt+F');
      main.webContents.insertText('research');await until(`document.querySelector('.space-group-search input')?.value==='research'`);
      await evaluate(main, `document.querySelector('.space-group-search input').setSelectionRange(3,3);undefined`);
      await shortcut();
      await until(`(()=>{const input=document.querySelector('.space-group-search input');return input?.value==='research'&&input.selectionStart===0&&input.selectionEnd===8;})()`);
      assert(await evaluate(main, `(()=>{const input=document.querySelector('.space-group-search input');return input.value==='research'&&input.selectionStart===0&&input.selectionEnd===8;})()`),'Repeated shortcut preserves and selects the query');
      fs.writeFileSync(path.join(out,`space-search-shortcut-${mode}.png`),(await main.capturePage()).toPNG());
    }
    console.log('PASS: Command+Option+F reveals current-space search from compact/hidden sidebars, focuses the existing input, and preserves/selects its query.');
    return;
  }

  assert(await evaluate(main, `document.querySelector('.space-title-menu').textContent==='Personal'&&!!document.querySelector('.space-title-slot .space-search-trigger[aria-label="Search Personal"]')`), 'Idle row names the space and offers search');
  assert(initialLayout.favoriteHeight > 0, 'Fixture includes a favorite strip');
  require('electron').app.focus({steal:true});main.focus();main.webContents.focus();await wait(150);
  await click('.space-title-menu');
  assert(['New Tab…', 'Create Group…', 'Manage Space…'].every(label=>nativeMenu().items.some(item=>item.label===label)), 'Creation stays in the space menu');
  nativeMenu().closePopup(main); await wait(150);
  await click('.space-search-trigger');
  main.webContents.insertText('face');
  await evaluate(main, `document.activeElement?.blur();undefined`);
  main.webContents.sendInputEvent({type:'mouseMove', x:1000, y:700});
  await wait(100);
  assert(await evaluate(main, `document.querySelector('.space-group-search input').value==='face'&&getComputedStyle(document.querySelector('.space-group-search button')).opacity==='0'`), 'Blurred search keeps its filter and hides the clear button while idle');
  await evaluate(main, `document.querySelector('.space-group-search button').focus();undefined`);
  assert(await evaluate(main, `getComputedStyle(document.querySelector('.space-group-search button')).opacity==='1'`), 'Keyboard focus reveals the clear button');
  await click('.space-group-search button');
  await until(`document.querySelector('.space-group-search input')?.value===''`);
  await click('.space-group-search button');
  await until(`!!document.querySelector('.space-search-trigger')`);
  console.log('PASS space search clear control: idle visibility, retained filter, keyboard access and clearing.');
  if (process.argv.includes('--space-search-actions-only')) return;
  const key = async keyCode => {
    require('electron').app.focus({steal:true});main.focus();main.webContents.focus();await wait(100);
    await evaluate(main, `document.querySelector('.space-group-search input')?.focus();undefined`);
    main.webContents.sendInputEvent({ type:'keyDown', keyCode });
    main.webContents.sendInputEvent({ type:'keyUp', keyCode });
    await wait(80);
  };
  const groupNames = () => evaluate(main, `Array.from(document.querySelectorAll('#space-group-list .sidebar-app'), row=>row.getAttribute('aria-label'))`);
  await click('.space-search-trigger');await until(`document.activeElement?.matches('.space-group-search input')`);
  await key('Tab');await until(`document.activeElement?.getAttribute('aria-label')==='Close group search'`);
  assert(await evaluate(main,`!!document.querySelector('.space-group-search input')`),'Empty search survives keyboard focus moving to Close');
  main.webContents.sendInputEvent({type:'keyDown',keyCode:'Enter'});main.webContents.sendInputEvent({type:'char',keyCode:'\r'});main.webContents.sendInputEvent({type:'keyUp',keyCode:'Enter'});
  await until(`!!document.querySelector('.space-search-trigger')`);

  await click('.space-search-trigger');
  await until(`document.activeElement?.matches('.space-group-search input')`);
  assert(await evaluate(main, `!document.querySelector('.space-search-suggestions')`), 'Focusing does not open suggestions');
  main.webContents.insertText('cafe');
  await until(`document.querySelector('.space-search-status')?.textContent==='1 group'`);
  assert.deepEqual(await groupNames(), ['Café Research']);
  assert(await evaluate(main, `!document.querySelector('.space-search-suggestions')&&!document.querySelector('.space-search-result')`), 'Typing filters existing groups without a popup or flat tab list');
  assertStable(await headerLayout(), initialLayout, 'Filtering preserves header geometry');
  await click('.favorites-grid .sidebar-app');
  assert(await evaluate(main, `document.querySelector('.space-group-search input').value==='cafe'&&!document.querySelector('.space-search-suggestions')`), 'Selecting a favorite preserves the filter without reopening a popup');
  await click('.space-group-search input');
  await key('Down');
  await until(`!!document.querySelector('.space-search-suggestions [role=option]')`);
  await key('Escape');
  await until(`!document.querySelector('.space-search-suggestions')`);
  assert(await evaluate(main, `document.querySelector('.space-group-search input').value==='cafe'`), 'Escape dismisses suggestions without clearing the filter');
  await evaluate(main, `document.activeElement.blur();document.querySelector('.space-group-search input').focus();undefined`);
  assert(await evaluate(main, `!document.querySelector('.space-search-suggestions')`), 'Refocusing does not reopen dismissed suggestions');
  for (const theme of ['dark','light']) for (const width of [240,300,420]) {
    await evaluate(main, `document.querySelector('.workspace-sidebar').style.width='${width}px';document.querySelector('.radix-themes').classList.remove('light','dark');document.querySelector('.radix-themes').classList.add('${theme}');undefined`);
    await wait(180);
    await click('.space-group-search input');
    const geometry = await headerLayout();
    assert(await evaluate(main, `(()=>{const h=document.querySelector('.space-heading'),i=h.querySelector('input'),r=i.getBoundingClientRect(),s=getComputedStyle(i);return r.width>70&&h.scrollWidth<=h.clientWidth+1&&s.backgroundColor==='rgba(0, 0, 0, 0)'&&s.boxShadow==='none'&&i.placeholder==='Filter groups…'})()`), 'Search is transparent, readable and fits at '+width);
    const crop=await evaluate(main, `(()=>{const r=document.querySelector('.space-heading').getBoundingClientRect();return {x:Math.floor(r.x),y:Math.max(0,Math.floor(r.y)-4),width:Math.ceil(r.width),height:Math.ceil(r.height)+8}})()`);
    fs.writeFileSync(path.join(out, `space-inline-${theme}-${width}-focused.png`),(await main.capturePage(crop)).toPNG());
    await evaluate(main, `document.activeElement.blur();undefined`);
    main.webContents.sendInputEvent({type:'mouseMove',x:1000,y:700});await wait(100);
    assertStable(await headerLayout(),geometry,'Blur preserves geometry');
    assert(await evaluate(main, `document.querySelector('.space-group-search input').value==='cafe'&&!document.querySelector('.space-search-suggestions')`), 'Blur preserves inline filtering');
    fs.writeFileSync(path.join(out, `space-inline-${theme}-${width}-blurred.png`),(await main.capturePage(crop)).toPNG());
    await key('Tab');await evaluate(main, `document.querySelector('.space-group-search input').focus();undefined`);await wait(100);
    fs.writeFileSync(path.join(out, `space-inline-${theme}-${width}-keyboard.png`),(await main.capturePage(crop)).toPNG());
    const point=await evaluate(main, `(()=>{const r=document.querySelector('.space-heading').getBoundingClientRect();return {x:Math.round(r.left+12),y:Math.round(r.top+18)}})()`);
    main.webContents.sendInputEvent({type:'mouseMove',...point});await wait(100);
    fs.writeFileSync(path.join(out, `space-inline-${theme}-${width}-hover.png`),(await main.capturePage(crop)).toPNG());
  }
  await click('[aria-label="Clear group search"]');main.webContents.insertText('missing');
  await until(`document.querySelector('.space-search-status')?.textContent==='No matches'`);
  assert.deepEqual(await groupNames(),[]);
  await click('[aria-label="Clear group search"]');main.webContents.insertText('availability');
  await until(`document.querySelector('.space-search-status')?.textContent==='No matches'`);
  assert.deepEqual(await groupNames(),[],'Default filter searches group metadata rather than tab titles');
  await click('[aria-label="Clear group search"]');main.webContents.insertText('atlas');
  await until(`document.querySelector('.space-search-status')?.textContent==='2 groups'`);
  assert.deepEqual((await groupNames()).sort(),['Café Research','Planning']);
  await click('[aria-label="Clear group search"]');main.webContents.insertText('shopping');
  await until(`document.querySelector('.space-search-status')?.textContent==='1 group'`);
  assert.deepEqual(await groupNames(),['Shopping']);
  await key('Escape');await until(`!!document.querySelector('.space-search-trigger')`);
  assert(await evaluate(main, `!document.querySelector('.space-search-status')`),'Closing clears only the filter');

  // Groups | Tabs: the switch sits under the field and Tabs lists every open tab of the space.
  const modeSpace = `(()=>{const q=s=>document.querySelector(s).getBoundingClientRect(),f=q('.space-group-search'),m=q('.space-search-modes'),s=q('.space-search-mode-switch'),c=q('.space-search-modes .space-search-status'),g=q('.favorites-grid');return {gap:m.top-f.bottom,before:g.top-m.top,clear:c.left-s.right,fits:m.right<=q('.workspace-sidebar').right}})()`;
  const tabNames = () => names();
  await click('.space-search-trigger');await until(`document.activeElement?.matches('.space-group-search input')`);
  assert.equal(await evaluate(main,`document.querySelector('.space-search-mode-switch [aria-pressed=true]').textContent`),'Groups','Groups stays the default');
  await click('.space-search-mode-switch button:last-child');
  await until(`document.querySelectorAll('#space-group-list .space-search-result').length===10`);
  assert(await evaluate(main,`document.activeElement.matches('.space-group-search input')&&document.activeElement.placeholder==='Search tabs…'`),'Switching keeps the field focused');
  assert.equal(await evaluate(main,`document.querySelector('.space-search-status').textContent`),'10 tabs');
  for (const theme of ['light','dark']) for (const width of [240,320]) {
    await evaluate(main,`document.querySelector('.workspace-sidebar').style.width='${width}px';document.querySelector('.radix-themes').classList.remove('light','dark');document.querySelector('.radix-themes').classList.add('${theme}');undefined`);await wait(400);
    const space=await evaluate(main,modeSpace);
    assert(space.gap>=0&&space.gap<16&&space.before>20&&space.clear>=4&&space.fits,JSON.stringify({theme,width,space}));
    fs.writeFileSync(path.join(out,`space-tabs-${theme}-${width}.png`),(await main.capturePage()).toPNG());
  }
  main.webContents.insertText('availability');
  await until(`document.querySelector('.space-search-status')?.textContent==='1 tab'`);
  assert.deepEqual(await tabNames(),['Trading availability FAQ'],'Tabs finds a page inside a collapsed group');
  assert(!(await evaluate(main,`!!document.querySelector('.space-search-suggestions')`)),'Tabs needs no popup');
  await wait(350);
  fs.writeFileSync(path.join(out,'space-tabs-match.png'),(await main.capturePage()).toPNG());
  await key('Enter');await until(`localStorage.getItem('user_last_app_id')==='faq'`);
  await click('[aria-label="Clear tab search"]');main.webContents.insertText('research');
  await until(`document.querySelector('.space-search-status')?.textContent==='2 tabs'`);
  await key('Down');
  const listKey = async keyCode => { main.webContents.sendInputEvent({type:'keyDown',keyCode});main.webContents.sendInputEvent({type:'keyUp',keyCode});await wait(80); };
  await until(`document.activeElement===document.querySelectorAll('.space-search-result')[0]`);
  await listKey('Down');await until(`document.activeElement===document.querySelectorAll('.space-search-result')[1]`);
  await wait(350);
  fs.writeFileSync(path.join(out,'space-tabs-keyboard.png'),(await main.capturePage()).toPNG());
  await listKey('Up');await listKey('Up');await until(`document.activeElement.matches('.space-group-search input')`);
  await click('[aria-label="Clear tab search"]');main.webContents.insertText('zzz');
  await until(`document.querySelector('.space-search-status')?.textContent==='No matches'`);
  await wait(350);
  fs.writeFileSync(path.join(out,'space-tabs-none.png'),(await main.capturePage()).toPNG());
  await key('Escape');await until(`!!document.querySelector('.space-search-trigger')`);
  assert(await evaluate(main,`!document.querySelector('.space-search-modes')&&!document.querySelector('.space-search-result')`),'Closing restores the group list');
  await main.reload();await until(`!!document.querySelector('.space-search-trigger')`);await wait(400);
  await click('.space-search-trigger');
  await until(`document.querySelector('.space-search-mode-switch [aria-pressed=true]')?.textContent==='Tabs'`);
  await click('.space-search-mode-switch button:first-child');
  main.webContents.insertText('availability');
  await until(`document.querySelector('#space-group-list .new-tab-button')?.textContent==='Search tabs instead'`);
  await wait(350);
  fs.writeFileSync(path.join(out,'space-groups-none.png'),(await main.capturePage()).toPNG());
  await click('#space-group-list .new-tab-button');
  await until(`document.querySelector('.space-search-result')?.getAttribute('aria-label')==='Trading availability FAQ'`);
  assert.equal(await evaluate(main,`document.querySelector('.space-group-search input').value`),'availability','The query carries over');
  await click('.space-search-mode-switch button:first-child');await key('Escape');await until(`!!document.querySelector('.space-search-trigger')`);
  console.log('PASS: Groups | Tabs switches what space search looks through, lists every open tab, works by keyboard and is remembered.');
  for(const theme of ['dark','light'])for(const width of [240,420]){
    await evaluate(main,`document.querySelector('.workspace-sidebar').style.width='${width}px';document.querySelector('.radix-themes').classList.remove('light','dark');document.querySelector('.radix-themes').classList.add('${theme}');undefined`);await wait(150);
    const point=await evaluate(main,`(()=>{const r=document.querySelector('.space-search-trigger').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);main.webContents.sendInputEvent({type:'mouseMove',...point});await wait(100);
    await evaluate(main,`document.querySelector('.space-search-trigger').focus();undefined`);await wait(100);
    const crop=await evaluate(main,`(()=>{const r=document.querySelector('.space-heading').getBoundingClientRect();return {x:Math.floor(r.x),y:Math.max(0,Math.floor(r.y)-4),width:Math.ceil(r.width),height:Math.ceil(r.height)+8}})()`);
    fs.writeFileSync(path.join(out,`space-inline-${theme}-${width}-idle-hover-focus.png`),(await main.capturePage(crop)).toPNG());
    fs.writeFileSync(path.join(out,`space-inline-${theme}-${width}-idle-styles.json`),JSON.stringify(await evaluate(main,`(()=>{const e=document.querySelector('.space-search-trigger'),p=e.parentElement;const keys=['backgroundColor','backgroundImage','boxShadow','filter','backdropFilter','appearance','outline','opacity'];const read=(e,pseudo)=>Object.fromEntries(keys.map(k=>[k,getComputedStyle(e,pseudo)[k]]));return {html:document.documentElement.outerHTML.slice(0,700),element:e.outerHTML,parent:read(p),button:read(e),before:read(e,'::before'),after:read(e,'::after')}})()`),null,2));
    await evaluate(main,`document.activeElement.blur();undefined`);main.webContents.sendInputEvent({type:'mouseMove',x:1000,y:700});await wait(300);
    fs.writeFileSync(path.join(out,`space-inline-${theme}-${width}-idle-rest.png`),(await main.capturePage(crop)).toPNG());
  }

  if (process.argv.includes('--space-search-header-only')) { console.log('PASS production inline space search at 240/300/420px in light/dark. Evidence: '+out);return; }
  await click('.space-search-trigger');main.webContents.insertText('cafe');await until(`!!document.querySelector('.space-search-status')`);
  await click('[aria-label="Switch to Other"]');
  await until(`!!document.querySelector('.space-search-trigger[aria-label="Search Other"]')`);
  assert(await evaluate(main, `!document.querySelector('.space-group-search')`), 'Changing space resets search');
  await click('[aria-label="Switch to Personal"]');
  await until(`!!document.querySelector('.space-search-trigger[aria-label="Search Personal"]')`);
  assert(await evaluate(main, `!document.querySelector('.space-group-search')&&!document.querySelector('#space-group-list').hidden`));
  await evaluate(main, `document.querySelector('.workspace-sidebar').style.width='240px';undefined`);
  await wait(350);
  for (const iteration of [0, 1]) {
    const label = 'Collapse Groups';
    await click('.space-title-menu');
    let item;
    for (let attempt=0;attempt<40;attempt++) {
      item=nativeMenu()?.items.find(candidate=>candidate.label===label);
      if (item) break;
      await wait(30);
    }
    assert(item, 'Space options preserve the ' + label + ' action: ' + JSON.stringify(nativeMenu()?.items.map(candidate=>candidate.label)));
    item.click();
    nativeMenu().closePopup();
    await until(`!document.querySelector('#space-group-list').hidden&&!document.querySelector('.sidebar-group[data-expanded=true]')`);
    if (iteration === 0) {
      for (const width of [240, 300, 420]) {
        await evaluate(main, `document.querySelector('.workspace-sidebar').style.width='${width}px';undefined`);
        await wait(350);
        const hierarchy = await evaluate(main, `(()=>{const row=document.querySelector('.sidebar-app[aria-label="Shopping"]'),groupIcon=row.querySelector('.group-icon-slot').getBoundingClientRect(),groupText=row.querySelector('.sidebar-app-copy').getBoundingClientRect(),collectionIcon=document.querySelector('.sidebar-collection-icon').getBoundingClientRect(),collectionText=document.querySelector('.folder-heading strong').getBoundingClientRect();return {groupIcon:groupIcon.left,collectionIcon:collectionIcon.left,groupText:groupText.left,collectionText:collectionText.left}})()`);
        assert(Math.abs(hierarchy.groupIcon-hierarchy.collectionIcon)<.5 && Math.abs(hierarchy.groupText-hierarchy.collectionText)<.5, 'Top-level groups and collections share icon and text columns at '+width+': '+JSON.stringify(hierarchy));
        fs.writeFileSync(path.join(out, 'sidebar-hierarchy-' + width + '.png'), (await main.capturePage()).toPNG());
      }
      await evaluate(main, `document.querySelector('.workspace-sidebar').style.width='240px';undefined`);
      await wait(350);
      await click('.folder-heading');
      await until(`document.querySelector('.folder-heading').getAttribute('aria-expanded')==='true'`);
      assert(await evaluate(main, `(()=>{const outside=document.querySelector('.sidebar-app[aria-label="Shopping"] .group-icon-slot').getBoundingClientRect(),inside=document.querySelector('.folder-content .sidebar-app .group-icon-slot').getBoundingClientRect();return inside.left-outside.left>=7.5&&inside.left-outside.left<=8.5})()`), 'Groups inside collections retain a compact 8px nesting level');
      await click('.folder-heading');
      await click('.sidebar-app[aria-label="Shopping"] .group-icon-slot');
      await until(`document.querySelector('.sidebar-app[aria-label="Shopping"]').getAttribute('aria-expanded')==='true'`);
      await wait(300);
      await click('.sidebar-group[data-expanded=true] .sidebar-group-tab-select');
      await until(`!!document.querySelector('.sidebar-group[data-expanded=true] .sidebar-group-tab.active')`);
      assert(await evaluate(main, `(()=>{const group=document.querySelector('.sidebar-app[aria-label="Shopping"]').closest('.sidebar-group'),heading=group.querySelector('.group-icon-slot').getBoundingClientRect(),tab=group.querySelector('.sidebar-group-tab-select .app-icon').getBoundingClientRect();return tab.left-heading.left>=7.5&&tab.left-heading.left<=8.5})()`), 'Group tabs use the documented shared 8px nesting level');
      const typography=await evaluate(main, `(()=>{const group=document.querySelector('.sidebar-app[aria-label="Shopping"]').closest('.sidebar-group'),tab=group.querySelector('.sidebar-group-tab'),collection=getComputedStyle(document.querySelector('.folder-heading strong')),heading=getComputedStyle(group.querySelector('.sidebar-app-copy strong')),favorite=document.querySelector('.favorites-grid .sidebar-app');return {collectionSize:parseFloat(collection.fontSize),collectionWeight:collection.fontWeight,headingSize:parseFloat(heading.fontSize),headingWeight:heading.fontWeight,tabWeight:getComputedStyle(tab).fontWeight,tabBackground:getComputedStyle(tab).backgroundColor,groupBackground:getComputedStyle(group).backgroundColor,favoriteHeight:favorite.getBoundingClientRect().height}})()`);
      assert(typography.collectionSize<=typography.headingSize&&Number(typography.headingWeight)>Number(typography.tabWeight)&&typography.tabWeight==='400'&&typography.tabBackground!==typography.groupBackground&&typography.favoriteHeight===40, 'Group and tab typography differ at the configured font size; selection stands above the group tint; favorites stay compact: '+JSON.stringify(typography));
      fs.writeFileSync(path.join(out, 'sidebar-nesting-240.png'), (await main.capturePage()).toPNG());
      await click('.folder-heading');
      await until(`document.querySelector('.folder-heading').getAttribute('aria-expanded')==='true'`);
      await wait(300);
      await evaluate(main, `document.activeElement?.blur();undefined`);
      main.webContents.sendInputEvent({type:'mouseMove', x:1000, y:700});
      // Automatic turns Favorites into a list when there is room; tiles are checked as Icons.
      await evaluate(main, `window.electron.browser.preferences('update',{favoritesLayout:'icons'});undefined`);
      for (const width of [240, 300, 420]) {
        await evaluate(main, `document.querySelector('.workspace-sidebar').style.width='${width}px';undefined`);
        await wait(350);
        const favorites = await evaluate(main, `Array.from(document.querySelectorAll('.favorites-grid .sidebar-app'),button=>{const r=button.getBoundingClientRect(),icons=Array.from(button.querySelectorAll('.group-icon-slot > .app-icon'),icon=>icon.getBoundingClientRect());const left=Math.min(...icons.map(i=>i.left)),right=Math.max(...icons.map(i=>i.right)),top=Math.min(...icons.map(i=>i.top)),bottom=Math.max(...icons.map(i=>i.bottom));return {count:icons.length,width:r.width,height:r.height,dx:(left+right-r.left-r.right)/2,dy:(top+bottom-r.top-r.bottom)/2}})`);
        assert.deepEqual(favorites.map(f=>f.count).sort(), [1,2,3], 'Fixture includes single, paired and three-icon favorites');
        assert(favorites.every(f=>f.width>=44 && f.width<=64 && f.height===40 && Math.abs(f.dx)<.5 && Math.abs(f.dy)<.5), 'Favorite tiles keep a compact size and center their visible icons at '+width+': '+JSON.stringify(favorites));
        const crop = await evaluate(main, `(()=>{const r=document.querySelector('.sidebar-page').getBoundingClientRect(),bottom=document.querySelector('.new-tab-button').getBoundingClientRect().bottom;return {x:Math.floor(r.x),y:Math.floor(r.y),width:Math.ceil(r.width),height:Math.ceil(Math.min(r.height,bottom-r.y+12))}})()`);
        fs.writeFileSync(path.join(out, 'sidebar-polish-' + width + '.png'), (await main.capturePage(crop)).toPNG());
      }
      await evaluate(main, `document.querySelector('.workspace-sidebar').style.width='240px';undefined`);
      await wait(350);
      await click('.folder-heading');
      await click('.sidebar-app[aria-label="Shopping"] .group-icon-slot');
    }
  }
  await click('.favorites-grid .sidebar-app[aria-label="Pair"]');
  await until(`document.querySelector('.favorites-grid .sidebar-app.active')?.style.getPropertyValue('--website-color').toLowerCase()==='#c0392b'`);
  await wait(160);
  const activeFavoriteBounds = await evaluate(main, `document.querySelector('.favorites-grid .sidebar-app.active').getBoundingClientRect().toJSON()`);
  const redFinish = await evaluate(main, `getComputedStyle(document.querySelector('.favorites-grid .sidebar-app.active')).backgroundImage`);
  const favoriteFinish = await evaluate(main, `(()=>{const s=getComputedStyle(document.querySelector('.favorites-grid .sidebar-app.active')),canvas=document.createElement('canvas');canvas.width=canvas.height=1;const context=canvas.getContext('2d');context.fillStyle=s.backgroundColor;context.fillRect(0,0,1,1);return {background:s.backgroundImage,clips:s.backgroundClip,shadow:s.boxShadow,alpha:context.getImageData(0,0,1,1).data[3],active:document.querySelectorAll('.favorites-grid .sidebar-app.active').length}})()`);
  assert(favoriteFinish.alpha===0 && favoriteFinish.background.includes('radial-gradient') && favoriteFinish.background.includes('linear-gradient') && favoriteFinish.clips==='padding-box, padding-box, border-box' && favoriteFinish.shadow.includes('inset') && favoriteFinish.active===1, 'Active favorite uses the website color in a gradient rim, softly rounded face and inner groove, preserved on focus: '+JSON.stringify(favoriteFinish));
  await until(`!!document.querySelector('[data-tab-motion="horizontal-favorite-2-1"] .horizontal-tab-select')`);
  await click('[data-tab-motion="horizontal-favorite-2-1"] .horizontal-tab-select');
  await until(`document.querySelector('.favorites-grid .sidebar-app.active')?.style.getPropertyValue('--website-color').toLowerCase()==='#568fe0'`);
  assert.notEqual(await evaluate(main, `getComputedStyle(document.querySelector('.favorites-grid .sidebar-app.active')).backgroundImage`), redFinish, 'Switching within a favorite group follows its focused tab color');
  assert.deepEqual(await evaluate(main, `document.querySelector('.favorites-grid .sidebar-app.active').getBoundingClientRect().toJSON()`), activeFavoriteBounds, 'Color and depth do not change tile geometry');
  await evaluate(main, `document.activeElement?.blur();undefined`);
  main.webContents.sendInputEvent({type:'mouseMove', x:1000, y:700});
  await wait(200);
  const favoriteCrop = await evaluate(main, `(()=>{const r=document.querySelector('.favorites-grid').getBoundingClientRect();return {x:Math.floor(r.x)-2,y:Math.floor(r.y)-3,width:Math.ceil(r.width)+4,height:Math.ceil(r.height)+6}})()`);
  fs.writeFileSync(path.join(out, 'favorites-colored.png'), (await main.capturePage(favoriteCrop)).toPNG());
  await evaluate(main, `document.querySelector('.radix-themes').classList.replace('dark','light');undefined`);
  await wait(150);
  fs.writeFileSync(path.join(out, 'favorites-colored-light.png'), (await main.capturePage(favoriteCrop)).toPNG());
  await evaluate(main, `document.querySelector('.radix-themes').classList.replace('light','dark');undefined`);
  await click('.favorites-grid .sidebar-app[aria-label="Stack"]');
  await until(`document.querySelector('.favorites-grid .sidebar-app[aria-label="Stack"]').getAttribute('aria-current')==='page'`);
  assert(await evaluate(main, `(()=>{const button=document.querySelector('.favorites-grid .sidebar-app.active');return !button.style.getPropertyValue('--website-color')&&getComputedStyle(button).getPropertyValue('--favorite-color').trim()===getComputedStyle(document.querySelector('.workspace')).getPropertyValue('--kudium-primary').trim()})()`), 'Pages without a primary color use the space accent');
  console.log('PASS production inline group filtering, accents/collections/unpinned/no-results, explicit suggestions, blur/refocus, retained query, one transparent field and stable geometry at 240/300/420px in light/dark. Evidence: '+out);
};
