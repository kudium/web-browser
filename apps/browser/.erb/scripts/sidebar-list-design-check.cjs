const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

module.exports = async ({ main, evaluate, out, url }) => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async expression => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(main, expression)) return;
      await wait(50);
    }
    throw new Error('Sidebar timeout: ' + expression);
  };
  const group = (id, title, names, folderId) => names.map((name, index) => ({
    id: `${id}-${index}`, sessionId: id, sessionName: title, name, customName: name,
    url: `${url}/home?fixture=${id}-${index}`, icon: '', spaceId: 'default',
    sessionMode: 'separate', groupDisplay: 'folder', pinned: true, folderId,
  }));
  const tabs = [
    ...group('payment', 'Payment Gateway', ['Monnify Developer Documentation', 'MarasoftPay Quickstart Documentation']),
    ...group('abuse', 'Abuse', ['Reports']),
    ...group('mac', 'Mac Apps', ['Tools']),
    ...group('studio', 'Studio references with a deliberately long folder title', ['Design system references with a long item title', 'Typography guide'], 'collection'),
  ];
  const collectionName = 'Atlas Studio references and shared project resources';
  const spaces = [{ id: 'default', name: 'Personal', color: 'iris', selectedAppId: tabs[0].id,
    folders: [{ id: 'collection', name: collectionName, icon: 'folder' }] }];
  const selector = '.sidebar-app[aria-label="Payment Gateway"]';
  const report = [];
  for (const appearance of ['light', 'dark']) for (const width of [300, 240]) {
    await evaluate(main, `localStorage.setItem('kudiumbrowser-sidebar-visible-mode','expanded');undefined`);
    await evaluate(main, `localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','payment-0');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});localStorage.setItem('kudiumbrowser-appearance',${JSON.stringify(appearance)});undefined`);
    main.reload();
    await until(`!!document.querySelector(${JSON.stringify(selector)})`);
    await wait(500);
    await evaluate(main, `document.querySelector('.onboarding-skip')?.click();undefined`);
    await until(`!document.querySelector('.onboarding-dialog[data-state="open"]')`);
    main.setSize(width === 300 ? 1000 : 640, 720);
    await evaluate(main, `document.querySelector('.workspace-sidebar').style.width='${width}px';undefined`);
    main.focus(); main.webContents.focus();
    if (!main.webContents.debugger.isAttached()) main.webContents.debugger.attach('1.3');
    const move = (x, y) => main.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await move(500, 650);
    await evaluate(main, `document.activeElement.blur();document.documentElement.dataset.inputModality='pointer';undefined`);
    await wait(300);
    const setExpanded = async (query, value) => {
      await evaluate(main, `(()=>{const b=document.querySelector(${JSON.stringify(query)});if(b.getAttribute('aria-expanded')!==${JSON.stringify(String(value))})b.click()})();undefined`);
      await wait(150);
    };
    await setExpanded(selector, false);
    const capture = async name => fs.writeFileSync(path.join(out, `${width}-${appearance}-${name}.png`), (await main.capturePage()).toPNG());
    const closed = await evaluate(main, `(()=>{const b=document.querySelector(${JSON.stringify(selector)}),c=b.querySelector('.sidebar-folder-chevron');return{opacity:getComputedStyle(c).opacity,width:c.getBoundingClientRect().width}})()`);
    assert.equal(closed.opacity, '1', 'Collapsed disclosure stays visible without hover');
    assert.equal(closed.width, 14);
    await capture('collapsed');
    await setExpanded(selector, true);
    const collection = `.folder-heading[aria-label="${collectionName}"]`;
    await setExpanded(collection, true);
    const studio = '.sidebar-app[aria-label="Studio references with a deliberately long folder title"]';
    await setExpanded(studio, true);
    await move(500, 650);
    await evaluate(main, 'document.activeElement.blur();undefined');
    await wait(180);
    const metrics = () => evaluate(main, `(()=>{
      const b=document.querySelector(${JSON.stringify(selector)}),g=b.closest('.sidebar-group'),title=b.querySelector('strong'),caret=b.querySelector('.sidebar-folder-chevron'),tab=g.querySelector('.sidebar-group-tab-select'),label=tab.querySelector(':scope > span:not(.app-icon)'),close=g.querySelector('.sidebar-app-close'),side=document.querySelector('.workspace-sidebar'),folder=document.querySelector('.tab-folder'),nested=document.querySelector(${JSON.stringify(studio)});
      const rect=e=>{const r=e.getBoundingClientRect();return{left:r.left,right:r.right,width:r.width,height:r.height}};
      return{title:rect(title),caret:rect(caret),label:rect(label),tab:rect(tab),button:rect(b),side:rect(side),nested:rect(nested.querySelector('strong')),collection:rect(folder.querySelector('strong')),groupBackground:getComputedStyle(g).backgroundColor,collectionBackground:getComputedStyle(folder).backgroundColor,buttonBackground:getComputedStyle(b).backgroundColor,copyMask:getComputedStyle(b.querySelector('.sidebar-app-copy')).maskImage,iconMask:getComputedStyle(b.querySelector('.group-icon-slot')).maskImage,closeOpacity:getComputedStyle(close).opacity,tabWeight:getComputedStyle(tab).fontWeight,overflow:side.scrollWidth>side.clientWidth};
    })()`);
    const before = await metrics();
    assert(before.title.left - before.side.left <= 36, 'Root titles use a compact left inset');
    assert(before.caret.left - before.title.right <= 6.1, 'Disclosure follows the folder title');
    assert(before.label.left - before.title.left <= 7, 'Child indentation stays shallow');
    assert(Math.abs(before.nested.left - before.collection.left - 8) < 0.1, 'Collection nesting uses one shallow step');
    assert.equal(before.buttonBackground, 'rgba(0, 0, 0, 0)');
    assert.notEqual(before.groupBackground, 'rgba(0, 0, 0, 0)');
    assert.notEqual(before.collectionBackground, 'rgba(0, 0, 0, 0)');
    assert.equal(before.closeOpacity, '0');
    assert.equal(before.copyMask, 'none', 'Group titles stay unfaded without actions showing');
    assert.equal(before.tabWeight, '400');
    assert.equal(before.overflow, false);
    await capture('expanded');
    await move(before.button.left + 10, (await evaluate(main, `document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect().top`)) + 16);
    await until(`Number(getComputedStyle(document.querySelector(${JSON.stringify(selector)}).closest('.sidebar-app-row').querySelector('.sidebar-app-close')).opacity) > .99`);
    const hovered = await metrics();
    assert(Number(hovered.closeOpacity) > .99, 'Hover reveals the action overlay');
    assert.deepEqual(hovered.title, before.title, 'Hover preserves title bounds');
    assert.deepEqual(hovered.label, before.label, 'Hover preserves item bounds');
    assert.equal(hovered.buttonBackground, 'rgba(0, 0, 0, 0)');
    assert.notEqual(hovered.copyMask, 'none', 'Group titles fade beneath the action overlay');
    assert.equal(hovered.iconMask, 'none', 'Group icons remain unmasked');
    await capture('hover');
    // Hover/focus must fade only the text, never the adjacent favicon span.
    const tabPoint = await evaluate(main, `(()=>{const b=document.querySelector(${JSON.stringify(selector)}).closest('.sidebar-group').querySelector('.sidebar-group-tab-select');const r=b.getBoundingClientRect();return{x:r.left+10,y:r.top+16}})()`);
    await evaluate(main, 'document.activeElement.blur();undefined');
    await move(tabPoint.x, tabPoint.y);
    await wait(250);
    const iconMetrics = () => evaluate(main, `(()=>{const b=document.querySelector(${JSON.stringify(selector)}).closest('.sidebar-group').querySelector('.sidebar-group-tab-select'),icon=b.querySelector('.app-icon'),label=b.querySelector(':scope > span:not(.app-icon)'),r=icon.getBoundingClientRect();return{iconMask:getComputedStyle(icon).maskImage,labelMask:getComputedStyle(label).maskImage,iconWidth:r.width,iconOpacity:getComputedStyle(icon).opacity,hover:b.closest('.sidebar-group-tab').matches(':hover')}})()`);
    const tabHover = await iconMetrics();
    assert(tabHover.hover, 'The pointer actually hovers the tab row');
    assert.equal(tabHover.iconMask, 'none', 'Hover never masks the favicon');
    assert.notEqual(tabHover.labelMask, 'none', 'The hover fade still applies to the title');
    assert.equal(tabHover.iconWidth, 16);
    assert.equal(tabHover.iconOpacity, '1');
    await capture('tab-hover-icon');
    await move(500, 650);
    await evaluate(main, `document.querySelector(${JSON.stringify(selector)}).closest('.sidebar-group').querySelector('.sidebar-group-tab-select').focus();undefined`);
    assert.equal((await iconMetrics()).iconMask, 'none', 'Focus never masks the favicon');
    assert.notEqual((await iconMetrics()).labelMask, 'none');
    await capture('tab-focus-icon');
    await evaluate(main, 'document.activeElement.blur();undefined');
    await move(500, 650);
    await wait(250);
    const hoverState = () => evaluate(main, `(()=>{const g=document.querySelector(${JSON.stringify(selector)}).closest('.sidebar-group'),list=document.querySelector('.sidebar-apps');return{scrollTop:list.scrollTop,selected:Array.from(g.querySelectorAll('.sidebar-group-tab.active')).map(e=>e.querySelector('[data-sidebar-tab-id]').dataset.sidebarTabId),focus:document.activeElement?.outerHTML,rows:Array.from(g.querySelectorAll('.sidebar-group-tab-select')).map(e=>{const r=e.getBoundingClientRect();return{top:r.top,left:r.left,width:r.width,height:r.height}})}})()`);
    const pointerBefore = await hoverState();
    const hoverIndex = pointerBefore.selected[0] === 'payment-1' ? 0 : 1;
    const unselected = pointerBefore.rows[hoverIndex];
    await move(unselected.left + 10, unselected.top + 16);
    await wait(30);
    assert(await evaluate(main, `document.querySelector(${JSON.stringify(selector)}).closest('.sidebar-group').querySelectorAll('.sidebar-group-tab')[${hoverIndex}].getAnimations().some(a=>a.transitionProperty==='background-color')`), 'The visible tab row interpolates its hover background');
    for (let visit = 0; visit < 8; visit++) {
      const row = pointerBefore.rows[visit % 2];
      await move(row.left + 10, row.top + 16);
      await wait(30);
      assert.deepEqual(await hoverState(), pointerBefore, 'Pointer movement never changes selection, focus, scroll or row geometry');
    }
    await capture('pointer-sweep');
    await evaluate(main, `document.querySelector(${JSON.stringify(selector)}).focus();undefined`);
    assert.equal((await metrics()).buttonBackground, 'rgba(0, 0, 0, 0)', 'Pointer focus creates no inner surface');
    assert.notEqual((await metrics()).copyMask, 'none', 'Group focus reveals the title fade');
    await capture('pointer-focus');
    await move(500, 650);
    await evaluate(main, `document.documentElement.dataset.inputModality='keyboard';undefined`);
    const key = async name => {
      for (const type of ['keyDown', 'keyUp']) await main.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type, key: name, code: name, windowsVirtualKeyCode: name === 'Tab' ? 9 : name === 'ArrowLeft' ? 37 : 39 });
      await wait(100);
    };
    await key('ArrowLeft');
    assert.equal(await evaluate(main, `document.querySelector(${JSON.stringify(selector)}).getAttribute('aria-expanded')`), 'false', 'Keyboard collapse uses the actual group handler');
    await key('ArrowRight');
    assert.equal(await evaluate(main, `document.querySelector(${JSON.stringify(selector)}).getAttribute('aria-expanded')`), 'true');
    await key('Tab');
    assert(await evaluate(main, `document.activeElement.matches('.sidebar-app-terminal:focus-visible')`), 'Hover actions remain reachable with keyboard focus');
    await capture('keyboard-focus');
    await evaluate(main, `document.querySelector(${JSON.stringify(selector)}).closest('.sidebar-group').querySelectorAll('.sidebar-group-tab-select')[1].click();undefined`);
    await until(`document.querySelector(${JSON.stringify(selector)}).closest('.sidebar-group').querySelectorAll('.sidebar-group-tab')[1].classList.contains('active')`);
    await capture('selected-item');
    const longTitle = await evaluate(main, `(()=>{const b=document.querySelector(${JSON.stringify(studio)});b.scrollIntoView({block:'nearest'});const r=b.querySelector('strong').getBoundingClientRect();return{left:r.left,width:r.width}})()`);
    const longPoint = await evaluate(main, `(()=>{const r=document.querySelector(${JSON.stringify(studio)}).getBoundingClientRect();return{x:r.left+10,y:r.top+16}})()`);
    await move(longPoint.x, longPoint.y);
    await wait(250);
    assert.deepEqual(await evaluate(main, `(()=>{const r=document.querySelector(${JSON.stringify(studio)}).querySelector('strong').getBoundingClientRect();return{left:r.left,width:r.width}})()`), longTitle, 'Long titles retain their width beneath actions');
    await capture('long-title-hover');
    await move(500, 650);
    await evaluate(main, 'document.activeElement.blur();undefined');
    const collectionMetrics = () => evaluate(main, `(()=>{const b=document.querySelector(${JSON.stringify(collection)}),header=b.closest('.folder-header'),label=b.querySelector('.sidebar-folder-label'),icon=b.querySelector('.sidebar-collection-icon'),r=label.getBoundingClientRect();return{left:r.left,width:r.width,mask:getComputedStyle(label).maskImage,iconMask:getComputedStyle(icon).maskImage,optionsOpacity:getComputedStyle(header.querySelector('.folder-options')).opacity,background:getComputedStyle(b).backgroundColor}})()`);
    const collectionBefore = await collectionMetrics();
    assert.equal(collectionBefore.mask, 'none', 'Collection titles stay unfaded by default');
    const collectionPoint = await evaluate(main, `(()=>{const r=document.querySelector(${JSON.stringify(collection)}).getBoundingClientRect();return{x:r.left+10,y:r.top+16}})()`);
    await move(collectionPoint.x, collectionPoint.y);
    await until(`Number(getComputedStyle(document.querySelector(${JSON.stringify(collection)}).closest('.folder-header').querySelector('.folder-options')).opacity) > .99`);
    const collectionHover = await collectionMetrics();
    assert.notEqual(collectionHover.mask, 'none', 'Collection hover fades beneath Add and Options');
    assert.equal(collectionHover.iconMask, 'none', 'Collection icons remain unmasked');
    assert.equal(collectionHover.left, collectionBefore.left);
    assert.equal(collectionHover.width, collectionBefore.width, 'Collection actions never reduce title width');
    assert.equal(collectionHover.background, 'rgba(0, 0, 0, 0)');
    await capture('collection-hover');
    await move(500, 650);
    await evaluate(main, `document.querySelector(${JSON.stringify(collection)}).focus();undefined`);
    assert.notEqual((await collectionMetrics()).mask, 'none', 'Collection focus retains the title fade');
    assert.equal((await collectionMetrics()).iconMask, 'none');
    await capture('collection-focus');
    await evaluate(main, `document.activeElement.blur();document.querySelector('.sidebar-apps').scrollTop=10000;undefined`);
    await wait(120);
    assert(await evaluate(main, `(()=>{const list=document.querySelector('.sidebar-apps');return list.scrollHeight<=list.clientHeight || list.scrollTop>0})()`), 'Items remain reachable by scrolling');
    await capture('scrolled');
    report.push({ appearance, width, before });
    if (width === 240) {
      await evaluate(main, `localStorage.setItem('kudiumbrowser-sidebar-visible-mode','compact');undefined`);
      main.reload();
      await until(`!!document.querySelector('.workspace.compact-sidebar')`);
      await wait(250);
      assert(await evaluate(main, `Array.from(document.querySelectorAll('.sidebar-folder-label')).every(e=>getComputedStyle(e).display==='none')`), 'Compact icons have no empty title column');
      await capture('compact');
    }
  }
  fs.writeFileSync(path.join(out, 'sidebar-layout.json'), JSON.stringify(report, null, 2));
  console.log('PASS actual sidebar at 300/240px in light/dark: shallow nesting, visible disclosure, full-width hover/focus actions, keyboard expansion and selected items. Evidence: ' + out);
};
