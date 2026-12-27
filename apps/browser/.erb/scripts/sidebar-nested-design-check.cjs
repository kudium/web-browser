const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');

module.exports = async ({ main, evaluate, out, url }) => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async expression => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(main, expression)) return;
      await wait(50);
    }
    throw new Error('Nested sidebar timeout: ' + expression);
  };
  const tabs = Array.from({ length: 20 }, (_, index) => ({
    id: `nested-${index}`, sessionId: 'nested-group', sessionName: 'Studio references',
    name: index ? `Reference ${index} with a deliberately long page title` : 'API reference with a deliberately long parent title',
    customName: index ? `Reference ${index} with a deliberately long page title` : 'API reference with a deliberately long parent title',
    url: `${url}/home?nested=${index}`, icon: '', spaceId: 'default', folderId: 'reference-collection',
    sessionMode: 'separate', groupDisplay: 'folder', pinned: true,
    parentTabId: index === 0 || index === 19 ? null : index === 2 ? 'nested-1' : 'nested-0',
    tabLinksCollapsed: false,
  }));
  const spaces = [{ id: 'default', autoTidyTabs: false, name: 'Personal', color: 'iris', selectedAppId: 'nested-1',
    folders: [{ id: 'reference-collection', name: 'Reference collection', icon: 'folder' }] }];
  const group = '.sidebar-app[aria-label="Studio references"]';
  const collection = '.folder-heading[aria-label="Reference collection"]';
  const root = '[data-sidebar-tab-id="nested-0"]';
  const report = [];
  for (const appearance of ['light', 'dark']) for (const width of [300, 240]) {
    const automatic = width === 240;
    spaces[0].autoTidyTabs = automatic ? undefined : false;
    tabs[19].parentTabId = automatic ? 'nested-0' : null;
    await evaluate(main, `window.electron.browser.preferences('update',{nestedLinkTabs:true,hoverTabPreviews:false})`);
    await evaluate(main, `localStorage.setItem('kudiumbrowser-sidebar-visible-mode','expanded');localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','nested-1');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});localStorage.setItem('kudiumbrowser-appearance',${JSON.stringify(appearance)});undefined`);
    main.reload();
    await until(`!!document.querySelector(${JSON.stringify(group)})`);
    await wait(500);
    await evaluate(main, `document.querySelector('.onboarding-skip')?.click();undefined`);
    await until(`!document.querySelector('.onboarding-dialog[data-state="open"]')`);
    main.setSize(width === 300 ? 1000 : 640, 720);
    await evaluate(main, `document.querySelector('.workspace-sidebar').style.width='${width}px';undefined`);
    if (!main.webContents.debugger.isAttached()) main.webContents.debugger.attach('1.3');
    main.focus(); main.webContents.focus();
    const move = (x, y) => main.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    const capture = async state => fs.writeFileSync(path.join(out, `${width}-${appearance}-${state}.png`), (await main.capturePage()).toPNG());
    await evaluate(main, `for(const query of ${JSON.stringify([collection, group])}){const b=document.querySelector(query);if(b.getAttribute('aria-expanded')!=='true')b.click()}document.activeElement.blur();undefined`);
    await until(`!!document.querySelector(${JSON.stringify(root)})?.closest('.folder-tab-branch')`);
    // Exercise the real group menu without displaying a native popup.
    const { Menu } = require('electron');
    const popup = Menu.prototype.popup;
    let menu;
    Menu.prototype.popup = function(options) {
      menu = this;
      this.closePopup = () => { this.emit('menu-will-close'); options.callback?.(); };
    };
    try {
      await evaluate(main, `document.querySelector(${JSON.stringify(group)}).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));undefined`);
      for (let attempt=0; attempt<60 && !menu; attempt++) await wait(25);
      const tidy = menu?.items.find(item => item.label === 'Tidy tabs');
      if (automatic) assert(!tidy, 'Auto tidy hides the manual action');
      else assert(tidy?.enabled, 'Manual tidying is available when auto tidy is off');
      assert.equal(menu.items.at(-1).label, 'Group shortcut');
      if (!automatic) tidy.click();
      menu.closePopup();
      await until(`JSON.parse(localStorage.getItem('user_apps')).find(t=>t.id==='nested-19').parentTabId==='nested-0'`);
    } finally {
      Menu.prototype.popup = popup;
    }
    await wait(250);
    await evaluate(main, `document.querySelector('.sidebar-apps').scrollTop=0;undefined`);
    await move(500, 650);
    const state = () => evaluate(main, `(()=>{const list=document.querySelector('.sidebar-apps');return{scroll:list.scrollTop,focus:document.activeElement.tagName+':'+(document.activeElement.getAttribute('data-sidebar-tab-id')||document.activeElement.getAttribute('aria-label')||''),selected:Array.from(list.querySelectorAll('.sidebar-group-tab.active')).map(e=>e.querySelector('[data-sidebar-tab-id]').dataset.sidebarTabId),rows:Array.from(list.querySelectorAll('[data-sidebar-tab-id]')).map(e=>{const r=e.getBoundingClientRect();return{id:e.dataset.sidebarTabId,top:r.top,left:r.left,width:r.width,height:r.height}})}})()`);
    const base = await state();
    assert.equal(base.rows.length, 20);
    assert.equal(await evaluate(main, `document.querySelectorAll('.folder-tab-branch-children').length`), 1, 'Deep opener chains remain a shallow visual list');
    assert(Math.abs(base.rows[1].left - base.rows[2].left) < 1, 'Descendants share one indentation level');
    assert.equal(base.rows[1].left - base.rows[0].left, 12, 'Nested tabs use the shared 12px step');
    const metrics = () => evaluate(main, `(()=>{const b=document.querySelector(${JSON.stringify(root)}),row=b.closest('.sidebar-group-tab'),header=row.closest('.folder-tab-branch-header'),label=b.querySelector(':scope > span:not(.app-icon)'),icon=b.querySelector('.app-icon'),r=label.getBoundingClientRect();const rect=e=>{const r=e.getBoundingClientRect();return{left:r.left,right:r.right,top:r.top,width:r.width,height:r.height}};return{label:rect(label),icon:rect(icon),iconMask:getComputedStyle(icon).maskImage,mask:getComputedStyle(label).maskImage,background:getComputedStyle(row).backgroundColor,primaryBackground:getComputedStyle(b).backgroundColor,actions:Array.from(header.querySelectorAll('.sidebar-group-tab-close,.folder-tab-branch-add,.folder-tab-branch-toggle')).map(e=>({...rect(e),className:e.className,opacity:getComputedStyle(e).opacity}))}})()`);
    const before = await metrics();
    assert.equal(before.mask, 'none');
    await capture('expanded');
    for (const target of ['label', ...before.actions.map(action => action.className)]) {
      const rect = target === 'label' ? before.label : before.actions.find(action => action.className === target);
      await move(rect.left + Math.min(10, rect.width / 2), rect.top + rect.height / 2);
      await until(`Array.from(document.querySelector(${JSON.stringify(root)}).closest('.folder-tab-branch-header').querySelectorAll('.sidebar-group-tab-close,.folder-tab-branch-add,.folder-tab-branch-toggle')).every(e=>Number(getComputedStyle(e).opacity)>.99)`);
      await wait(220);
      const hovered = await metrics();
      assert.deepEqual(hovered.label, before.label, 'Parent title geometry stays fixed across sibling controls');
      assert.deepEqual(hovered.icon, before.icon);
      assert.equal(hovered.iconMask, 'none');
      assert.notEqual(hovered.mask, 'none', 'Parent fade remains present over every control');
      assert.notEqual(hovered.background, 'rgba(0, 0, 0, 0)', 'Sibling actions retain the single row background');
      assert.equal(hovered.primaryBackground, 'rgba(0, 0, 0, 0)');
      assert.deepEqual(await state(), base, 'Parent hover does not move focus, selection, scroll or rows');
      await capture('parent-' + target);
    }
    const sorted = before.actions.slice().sort((a, b) => a.left - b.left);
    assert(sorted.every((a, i) => !i || a.left >= sorted[i - 1].right), 'Parent actions do not overlap');
    await move(base.rows[1].left + 10, base.rows[1].top + 16);
    await wait(250);
    const childState = await metrics();
    assert.equal(childState.mask, 'none', 'Child hover does not fade the parent');
    assert(childState.actions.every(action => Number(action.opacity) < .01), 'Child hover does not expose parent actions');
    assert.deepEqual(await state(), base);
    await capture('child-hover');
    await move(500, 650);
    await evaluate(main, `document.querySelector(${JSON.stringify(root)}).closest('.folder-tab-branch-header').querySelector('.folder-tab-branch-add').focus();undefined`);
    await wait(220);
    assert.notEqual((await metrics()).mask, 'none', 'Sibling keyboard focus retains the parent title fade');
    await capture('parent-focus');
    await evaluate(main, `document.activeElement.blur();document.querySelector(${JSON.stringify(root)}).closest('.folder-tab-branch-header').querySelector('.folder-tab-branch-toggle').click();undefined`);
    await until(`!document.querySelector('[data-sidebar-tab-id="nested-1"]')`);
    assert(await evaluate(main, `!!document.querySelector(${JSON.stringify(root)})`), 'Collapsing keeps the parent visible');
    await capture('collapsed');
    await evaluate(main, `document.querySelector(${JSON.stringify(root)}).closest('.folder-tab-branch-header').querySelector('.folder-tab-branch-toggle').click();undefined`);
    await until(`!!document.querySelector('[data-sidebar-tab-id="nested-19"]')`);
    // Put the first child just across the upper scroll edge, then sweep both edges.
    await evaluate(main, `(()=>{const list=document.querySelector('.sidebar-apps'),r=document.querySelector('[data-sidebar-tab-id="nested-1"]').getBoundingClientRect();list.scrollTop+=r.top-list.getBoundingClientRect().top+12})() ;undefined`);
    await move(500, 650);
    await wait(220);
    const edgeBase = await state();
    const viewport = await evaluate(main, `(()=>{const r=document.querySelector('.sidebar-apps').getBoundingClientRect();return{top:r.top,bottom:r.bottom}})()`);
    for (let i = 0; i < 8; i++) {
      await move(edgeBase.rows[1].left + 70, i % 2 ? viewport.top + 4 : viewport.bottom - 4);
      await wait(40);
      assert.deepEqual(await state(), edgeBase, 'Nested pointer sweeps preserve state at both scroll edges');
    }
    await capture('scroll-edges');
    const saved = await evaluate(main, `JSON.parse(localStorage.getItem('user_apps')).find(t=>t.id==='nested-2').parentTabId`);
    assert.equal(saved, 'nested-1', 'Presentation never rewrites the deeper parent relationship');
    await evaluate(main, `window.electron.browser.preferences('update',{nestedLinkTabs:false})`);
    await until(`!document.querySelector('.folder-tab-branch-children')`);
    assert.equal(await evaluate(main, `document.querySelectorAll('[data-sidebar-tab-id]').length`), 20, 'Disabling nesting keeps every tab');
    await capture('nesting-disabled');
    report.push({ appearance, width, children: 19, rootTitleWidth: before.label.width });
  }
  // Browsing another group keeps the selected page. Existing loose tabs must
  // still get a first tidy pass, even when no tab opened during the visit.
  const fixturePage = subdomain => {
    const page = new URL('/home', url);
    page.hostname = subdomain + '.example.localhost';
    return page.href;
  };
  const savedPages = [
    {...tabs[0], url:fixturePage('docs'), folderId:undefined, parentTabId:undefined},
    {...tabs[1], url:fixturePage('support'), folderId:undefined, parentTabId:undefined},
    {...tabs[0], folderId:undefined, id:'mail', sessionName:'Mail', sessionId:'mail', parentTabId:undefined},
  ];
  await evaluate(main, `window.electron.browser.preferences('update',{favoritesLayout:'groups',nestedLinkTabs:true})`);
  await evaluate(main, `localStorage.setItem('user_apps',JSON.stringify(${JSON.stringify(savedPages)}));
    localStorage.setItem('user_last_app_id','mail');
    localStorage.setItem('kudiumbrowser-sidebar-width','420');
    localStorage.setItem('kudiumbrowser-spaces', JSON.stringify([{id:'default',name:'Personal',color:'iris',folders:[],selectedAppId:'mail'}]));undefined`);
  main.setSize(1100,720);
  main.reload();
  await until(`!!document.querySelector(${JSON.stringify(group)})`);
  await evaluate(main, `document.querySelector(${JSON.stringify(group)}).click();undefined`);
  await until(`document.querySelector('.group-view-title')?.textContent.includes('Studio references')`);
  await evaluate(main, `document.querySelector('.sidebar-app[aria-label="Mail"]').click();undefined`);
  await until(`JSON.parse(localStorage.getItem('user_apps')).find(t=>t.id==='nested-1')?.parentTabId==='nested-0'`);
  console.log('PASS Auto tidy across sibling subdomains on Group View exit without selecting a different page');
  fs.writeFileSync(path.join(out, 'nested-layout.json'), JSON.stringify(report, null, 2));
  console.log('PASS nested collection/group/tab hierarchy at 300/240px in light/dark: stable hover/focus, sibling actions, child isolation, collapse, scroll edges and preserved parent metadata. Evidence: ' + out);
};
