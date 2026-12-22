// Quick tabs in the real app: open, shared lasting login, kept across reloads, row actions, keep, close and layouts.
const assert = require('assert'), fs = require('fs'), path = require('path');
const { dialog, webContents } = require('electron');
module.exports = async ({ main, evaluate, out, url, nativeMenu }) => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const run = (code) => evaluate(main, code);
  const shot = async (name) => fs.writeFileSync(path.join(out, `quick-tabs-${name}.png`), (await main.capturePage()).toPNG());
  const until = async (code, label) => {
    for (let i = 0; i < 150; i++) { if (await run(code)) return; await wait(40); }
    await shot('failure');
    throw Error(`Quick tabs timed out: ${label || code}`);
  };
  const at = (selector) => run(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);
  const hover = async (selector) => { const point = await at(selector); for (const step of [3, 0]) { main.webContents.sendInputEvent({ type: 'mouseMove', x: point.x + step, y: point.y }); await wait(160); } await wait(220); };
  const away = async () => { main.webContents.sendInputEvent({ type: 'mouseMove', x: 900, y: 500 }); await wait(260); };
  const click = async (selector) => { const point = await at(selector); main.webContents.sendInputEvent({ type: 'mouseMove', ...point }); for (const type of ['mouseDown', 'mouseUp']) main.webContents.sendInputEvent({ type, button: 'left', clickCount: 1, ...point }); await wait(260); };
  const quickRows = () => run(`[...document.querySelectorAll('.quick-tabs-list .sidebar-group-tab-select')].map(e=>e.textContent)`);
  const saved = () => run(`JSON.parse(localStorage.getItem('user_apps')||'[]').map(t=>t.id)`);
  const pageFor = (fragment) => webContents.getAllWebContents().find((contents) => !contents.isDestroyed() && contents.getURL().includes(fragment));
  const openQuick = async (fragment, via = 'button') => {
    if (via === 'button') await click('.quick-tabs-heading');
    else main.webContents.send('browser-shortcut', 'quick-tab');
    await until(`document.activeElement?.matches('.command-dialog input')`, 'command bar');
    const scope = await run(`document.querySelector('.command-dialog')?.textContent||''`);
    assert(scope.includes('Quick tabs'), `The command bar is aimed at quick tabs: ${scope.slice(0, 120)}`);
    main.webContents.insertText(`${url}/home?quick=${fragment}`); await wait(250);
    const detail = await run(`document.querySelector('.command-dialog')?.textContent||''`);
    assert(detail.includes('Current group · Quick tabs'), `The first choice opens a quick tab: ${detail.slice(0, 200)}`);
    for (const type of ['keyDown', 'char', 'keyUp']) main.webContents.sendInputEvent({ type, keyCode: type === 'char' ? '\r' : 'Enter' });
    await until(`[...document.querySelectorAll('.quick-tabs-list .sidebar-group-tab')].length && !document.querySelector('.command-dialog')`, 'quick tab row');
    for (let i = 0; i < 100 && !pageFor(`quick=${fragment}`); i++) await wait(50);
    const page = pageFor(`quick=${fragment}`);
    assert(page, `The quick tab loaded ${fragment}`);
    for (let i = 0; i < 100 && page.isLoading(); i++) await wait(50);
    return page;
  };

  const tabs = [
    { id: 'dev-0', sessionId: 'dev', sessionName: 'Dev', name: 'Docs', icon: '', url: `${url}/home?dev=0`, spaceId: 'default', pinned: true, groupDisplay: 'folder', sessionChromeCollapsed: true },
    { id: 'mail-0', sessionId: 'mail', sessionName: 'Mail', name: 'Inbox', icon: '', url: `${url}/home?mail=0`, spaceId: 'default', pinned: true, groupDisplay: 'folder', sessionChromeCollapsed: true },
  ];
  const spaces = [{ id: 'default', name: 'Personal', color: 'iris', selectedAppId: 'dev-0', folders: [] }];
  await run(`window.electron.browser.preferences('update',{setupCompleted:true,addressBarPlacement:'page',favoritesLayout:'icons',showSpaceSuggestions:false,hoverTabPreviews:false,quickTabsClose:'12h'})`);
  await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','dev-0');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});localStorage.setItem('kudiumbrowser-active-space','default');localStorage.setItem('kudiumbrowser-sidebar-visible-mode','expanded');localStorage.setItem('kudiumbrowser-sidebar-width','320');localStorage.removeItem('kudiumbrowser-quick-tabs');undefined`);
  main.setSize(1280, 820); main.show(); main.focus(); main.webContents.focus();
  const appearance = async (value) => { await run(`localStorage.setItem('kudiumbrowser-appearance','${value}');undefined`); main.reload(); await until(`!!document.querySelector('.quick-tabs-heading')`, 'quick tabs heading'); await wait(900); };

  // Empty: a single quiet heading above the groups.
  await appearance('light');
  const empty = await run(`(()=>{const s=document.querySelector('.quick-tabs'),g=document.querySelector('.sidebar-section[aria-label="Pinned groups"]');return {text:s.querySelector('.quick-tabs-heading span').textContent,list:!!s.querySelector('.quick-tabs-list'),height:Math.round(s.getBoundingClientRect().height),above:s.getBoundingClientRect().bottom<=g.getBoundingClientRect().top+1,button:s.querySelector('.quick-tabs-heading').getAttribute('aria-label'),tag:s.querySelector('.quick-tabs-heading').tagName}})()`);
  assert.deepEqual([empty.text, empty.list, empty.above, empty.button], ['Quick tabs', false, true, 'New quick tab'], JSON.stringify(empty));
  assert(empty.height <= 40, `Empty section stays one row: ${empty.height}`);
  assert.equal(empty.tag, 'BUTTON', 'The whole Quick tabs row is one button');
  const plusOpacity = () => run(`getComputedStyle(document.querySelector('.quick-tabs-add-icon')).opacity`);
  await away();
  assert.equal(await plusOpacity(), '0', '+ is hidden until hover');
  await hover('.quick-tabs-heading');
  assert.notEqual(await run(`getComputedStyle(document.querySelector('.quick-tabs-heading')).backgroundColor`), 'rgba(0, 0, 0, 0)', 'Hover highlights the whole row');
  assert.equal(await plusOpacity(), '1', 'Hovering the row shows +');
  await away();
  await shot('empty-light');
  // A space without groups: Get started sits close under the empty row.
  await run(`localStorage.setItem('user_apps','[]');undefined`);
  for (const theme of ['light', 'dark']) {
    await appearance(theme);
    await until(`!!document.querySelector('.empty-space-welcome')`, 'get started');
    await wait(700);
    const gap = await run(`Math.round(document.querySelector('.empty-space-intro h2').getBoundingClientRect().top-document.querySelector('.quick-tabs').getBoundingClientRect().bottom)`);
    assert(gap <= 16, `Get started follows the empty Quick tabs row closely: ${gap}px`);
    await shot(`welcome-${theme}`);
  }
  await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});undefined`);
  await appearance('light');

  // The + uses the same command bar as a group's new tab: Quick tabs is prefilled like a group,
  // Back clears it, and Quick tabs can be found again by name.
  await click('.quick-tabs-heading');
  await until(`document.activeElement?.matches('.command-dialog input')`, 'command bar');
  const chip = () => run(`document.querySelector('.command-dialog .command-search-scope span')?.textContent||''`);
  assert.equal(await chip(), 'Quick tabs');
  // The empty bar suggests websites from the user's other groups instead of a blank strip.
  await until(`document.querySelector('.command-dialog')?.textContent.includes('Frequently visited')`, 'frequent websites');
  await wait(250);
  const paletteBounds = () => run(`(() => {
    const dialog = document.querySelector('.command-dialog');
    const { top, height } = dialog.getBoundingClientRect();
    return [top, height, dialog.querySelector('input').getBoundingClientRect().top,
      dialog.querySelector('footer').getBoundingClientRect().bottom];
  })()`);
  const initialBounds = await paletteBounds();
  await shot('palette-light');
  main.webContents.insertText('https://example.invalid/quick-tabs');
  await until(`document.querySelectorAll('.command-dialog .command-result').length === 1`, 'single address result');
  assert.deepEqual(await paletteBounds(), initialBounds, 'Typing keeps the Quick tabs dialog still');
  await hover('.command-dialog .command-result');
  await shot('palette-address-light');
  await run(`document.querySelector('.command-dialog input').select()`);
  for (const type of ['keyDown', 'keyUp']) main.webContents.sendInputEvent({ type, keyCode: 'Backspace' });
  await until(`document.querySelector('.command-dialog')?.textContent.includes('Frequently visited')`, 'clear address');
  assert.deepEqual(await paletteBounds(), initialBounds, 'Clearing keeps the Quick tabs dialog still');
  for (const type of ['keyDown', 'keyUp']) main.webContents.sendInputEvent({ type, keyCode: 'Backspace' });
  await until(`!document.querySelector('.command-dialog .command-search-scope')`, 'Back clears Quick tabs');
  main.webContents.insertText('quick'); await wait(250);
  assert((await run(`document.querySelector('.command-dialog')?.textContent||''`)).includes('Group · Closes when unused'), 'Quick tabs is listed as a group');
  for (const type of ['keyDown', 'keyUp']) main.webContents.sendInputEvent({ type, keyCode: 'Tab' });
  await until(`document.querySelector('.command-dialog .command-search-scope span')?.textContent==='Quick tabs'`, 'Tab enters Quick tabs');
  await click('.command-dialog .command-dismiss');
  await until(`!document.querySelector('.command-dialog')`, 'command bar closed');

  // Open from the + button and from the shortcut.
  const first = await openQuick('first');
  assert.equal(first.session.isPersistent(), true, 'Quick tabs keep their login after quitting, like a group');
  const second = await openQuick('a-much-longer-search-for-flights-to-lisbon-next-month', 'shortcut');
  assert.equal(second.session, first.session, 'Quick tabs in one space share one login');
  assert.deepEqual((await quickRows()).length, 2);
  assert.deepEqual(await saved(), ['dev-0', 'mail-0'], 'Quick tabs stay out of the synced group list');
  assert.equal((await run(`JSON.parse(localStorage.getItem('kudiumbrowser-quick-tabs')||'[]').length`)), 2, 'Quick tabs are kept in their own local list');
  assert(await run(`document.querySelector('.quick-tabs-list .sidebar-group-tab.active')!==null`), 'The new quick tab is selected');
  assert(!(await run(`[...document.querySelectorAll('.sidebar-group .sidebar-folder-label')].map(e=>e.textContent).join(',')`)).includes('Quick tabs'), 'Quick tabs never appear as a group');

  // The heading, icons and titles line up with the group rows below.
  const align = await run(`(()=>{const L=s=>Math.round(document.querySelector(s).getBoundingClientRect().left),C=s=>{const r=document.querySelector(s).getBoundingClientRect();return Math.round(r.left+r.width/2)},R=s=>Math.round(document.querySelector(s).getBoundingClientRect().right);const q='.quick-tabs-list .sidebar-group-tab',g='.sidebar-section[aria-label="Pinned groups"] .sidebar-app';return {label:L('.quick-tabs-heading span'),icon:L(q+' .app-icon'),groupIcon:L(g+' .group-icon-slot'),iconCenter:C(q+' .app-icon'),groupIconCenter:C(g+' .group-icon-slot'),title:L(q+' .sidebar-group-tab-select > span:not(.app-icon)'),groupTitle:L(g+' .sidebar-app-copy'),plus:R('.quick-tabs-add-icon'),groupAction:R(g+' ~ .sidebar-app-close'),close:R(q+' .sidebar-group-tab-close')}})()`);
  assert(Math.abs(align.label - align.groupIcon) <= 1, `The heading starts at the icons: ${JSON.stringify(align)}`);
  assert(Math.abs(align.iconCenter - align.groupIconCenter) <= 1, `Icons share a centre line: ${JSON.stringify(align)}`);
  assert(Math.abs(align.title - align.groupTitle) <= 1, `Titles share a left edge: ${JSON.stringify(align)}`);
  assert(Math.abs(align.plus - align.groupAction) <= 1 && Math.abs(align.close - align.groupAction) <= 1, `+ lines up with the row actions: ${JSON.stringify(align)}`);
  // Hover and keyboard focus reveal Keep and Close without moving the title.
  const row = '.quick-tabs-list .sidebar-group-tab:last-child';
  const label = () => run(`(()=>{const s=document.querySelector(${JSON.stringify(row)}+' .sidebar-group-tab-select > span:not(.app-icon)').getBoundingClientRect();return [Math.round(s.left),Math.round(s.width)]})()`);
  const actions = () => run(`[...document.querySelectorAll(${JSON.stringify(row)}+' button')].map(b=>[b.getAttribute('aria-label').split(' ')[0],getComputedStyle(b).opacity])`);
  await away();
  const before = await label();
  assert.deepEqual((await actions()).map(([, opacity]) => opacity), ['0', '0']);
  await hover(row);
  assert.deepEqual(await label(), before, 'Actions overlay the title instead of shortening it');
  const visible = await run(`(()=>{const r=document.querySelector(${JSON.stringify(row)}),s=r.querySelector('.sidebar-group-tab-select > span:not(.app-icon)'),k=r.querySelector('.quick-tab-keep'),t=document.createRange();t.selectNodeContents(s);return {text:t.getBoundingClientRect().right,fade:s.getBoundingClientRect().right-(parseFloat(getComputedStyle(r).getPropertyValue('--sidebar-tab-title-action-width'))||0),keep:k.getBoundingClientRect().left}})()`);
  assert(visible.fade >= visible.keep - 12, `The fade starts at the actions, not over the title: ${JSON.stringify(visible)}`);
  assert.deepEqual(await actions(), [['Keep', '1'], ['Close', '1']]);
  const transparent = await run(`getComputedStyle(document.querySelector(${JSON.stringify(row)}+' .sidebar-group-tab-select')).backgroundColor`);
  assert(/rgba\(0, 0, 0, 0\)|transparent/.test(transparent), `One row background: ${transparent}`);
  await shot('hover-light');
  await away();
  await run(`document.querySelector(${JSON.stringify(row)}+' .sidebar-group-tab-select').focus();undefined`);
  main.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' }); await wait(260);
  assert(await run(`document.activeElement?.matches('.quick-tab-keep')`), 'Keyboard reaches Keep');
  assert.deepEqual((await actions()).map(([, opacity]) => opacity), ['1', '1'], 'Keyboard focus shows the actions');
  await shot('focus-light');

  // Quick tabs are kept: reloading the window brings the same two back.
  const reopen = async () => {
    await until(`document.querySelectorAll('.quick-tabs-list .sidebar-group-tab').length===2`, 'quick tabs come back after reload');
    const titles = await run(`[...document.querySelectorAll('.quick-tabs-list .sidebar-group-tab-select')].map(e=>e.title)`);
    assert(titles[0].includes('quick=first') && titles[1].includes('quick=a-much-longer'), `Reload keeps the quick tabs in order: ${JSON.stringify(titles)}`);
  };
  await appearance('dark');
  await click('.quick-tabs-heading');
  // Kept quick tabs are listed first, like any group's open tabs.
  await until(`document.querySelector('.command-dialog')?.textContent.includes('Switch to tab · Quick tabs')`, 'kept quick tabs in dark');
  await shot('palette-dark');
  await click('.command-dialog .command-dismiss');
  await until(`!document.querySelector('.command-dialog')`, 'command bar closed');
  await reopen();
  await shot('rest-dark');
  await hover(row); await shot('hover-dark'); await away();
  for (const theme of ['dark', 'light']) {
    await run(`localStorage.setItem('kudiumbrowser-sidebar-width','240');undefined`);
    await appearance(theme);
    await reopen();
    const fit = await run(`(()=>{const s=document.querySelector('.quick-tabs');return {scroll:s.scrollWidth,width:s.clientWidth,heading:document.querySelector('.quick-tabs-heading').getBoundingClientRect().right<=s.getBoundingClientRect().right+1}})()`);
    assert(fit.scroll <= fit.width + 1 && fit.heading, `Narrow sidebar fits: ${JSON.stringify(fit)}`);
    await shot(`narrow-${theme}`);
    await hover(row); await shot(`narrow-hover-${theme}`); await away();
  }
  await run(`localStorage.setItem('kudiumbrowser-sidebar-width','320');undefined`);
  await appearance('light');
  await reopen();

  // Keep moves the tab into a group after the existing confirmation.
  const originalMessageBox = dialog.showMessageBox;
  dialog.showMessageBox = async () => ({ response: 0 });
  try {
    await hover('.quick-tabs-list .sidebar-group-tab:first-child');
    await click('.quick-tabs-list .sidebar-group-tab:first-child .quick-tab-keep');
    await until(`document.activeElement?.matches('.tab-group-picker input')`, 'keep picker search focused');
    const picker = () => run(`[...document.querySelectorAll('.tab-group-picker [role=option] strong')].map(e=>e.textContent)`);
    assert.deepEqual(await picker(), ['Dev', 'Mail'], 'Keep lists the unlocked groups');
    assert(await run(`document.querySelector('.tab-group-picker-footer')?.textContent.includes('New group')`), 'Keep offers a new group');
    assert.equal(await run(`getComputedStyle(document.querySelector('.quick-tabs-list .sidebar-group-tab:first-child .quick-tab-keep')).opacity`), '1', 'Keep stays visible while its picker is open');
    await shot('keep-picker-light');
    main.webContents.insertText('de'); await wait(200);
    assert.deepEqual(await picker(), ['Dev'], 'Search narrows the groups');
    for (const type of ['keyDown', 'char', 'keyUp']) main.webContents.sendInputEvent({ type, keyCode: type === 'char' ? '\r' : 'Enter' });
    await until(`JSON.parse(localStorage.getItem('user_apps')||'[]').length===3`, 'kept tab saved');
  } finally {
    dialog.showMessageBox = originalMessageBox;
  }
  const kept = await run(`JSON.parse(localStorage.getItem('user_apps')).find(t=>t.url.includes('quick=first'))`);
  assert.equal(kept.sessionId, 'dev', 'The kept tab joins the chosen group');
  assert.equal((await quickRows()).length, 1);

  // Closing the last quick tab keeps the shared login, like closing a group's tab.
  const remaining = pageFor('quick=a-much-longer');
  await remaining.executeJavaScript(`document.cookie='quick=1; path=/';localStorage.setItem('quick','1');undefined`);
  assert.equal(await remaining.executeJavaScript('document.cookie'), 'quick=1');
  const quickSession = remaining.session;
  await hover('.quick-tabs-list .sidebar-group-tab');
  await click('.quick-tabs-list .sidebar-group-tab .sidebar-group-tab-close');
  await until(`!document.querySelector('.quick-tabs-list')`, 'quick tab closed');
  assert(!(await run(`document.body.textContent.includes('Undo')`)), 'A closed quick tab offers no Undo');
  await wait(400);
  assert.equal((await quickSession.cookies.get({ name: 'quick' })).length, 1, 'Closing the last quick tab keeps its login');
  const fresh = await openQuick('fresh');
  assert.equal(await fresh.executeJavaScript('document.cookie'), 'quick=1', 'A new quick tab is still signed in');
  assert.equal(await fresh.executeJavaScript(`localStorage.getItem('quick')`), '1', 'A new quick tab keeps site storage');
  await fresh.executeJavaScript(`document.cookie='quick=; max-age=0; path=/';localStorage.removeItem('quick');undefined`);
  assert.deepEqual((await saved()).length, 3);
  // The tab menu's Move/Copy to Group open the same searchable picker at the row.
  const freshRow = '.quick-tabs-list .sidebar-group-tab';
  const point = await at(freshRow);
  main.webContents.sendInputEvent({ type: 'mouseMove', ...point });
  for (const type of ['mouseDown', 'mouseUp']) main.webContents.sendInputEvent({ type, button: 'right', clickCount: 1, ...point });
  for (let i = 0; i < 50 && !nativeMenu()?.items.some((item) => item.label === 'Move to Group…'); i++) await wait(40);
  const menuItems = nativeMenu().items;
  assert(menuItems.some((item) => item.label === 'Copy to Group…' && !item.submenu), 'Copy to Group opens a picker, not a submenu');
  menuItems.find((item) => item.label === 'Move to Group…').click();
  nativeMenu().closePopup(main);
  await until(`document.activeElement?.matches('.tab-group-picker input')`, 'move picker search focused');
  const near = await run(`(()=>{const r=document.querySelector('.tab-group-picker').getBoundingClientRect();return {top:Math.round(r.top),left:Math.round(r.left)}})()`);
  assert(Math.abs(near.top - point.y) < 40 && Math.abs(near.left - point.x) < 60, `The picker opens at the row: ${JSON.stringify({ near, point })}`);
  assert.deepEqual(await run(`[...document.querySelectorAll('.tab-group-picker [role=option] strong')].map(e=>e.textContent)`), ['Dev', 'Mail']);
  await shot('move-picker-light');
  main.webContents.insertText('mai'); await wait(200);
  dialog.showMessageBox = async () => ({ response: 0 });
  try {
    for (const type of ['keyDown', 'char', 'keyUp']) main.webContents.sendInputEvent({ type, keyCode: type === 'char' ? '\r' : 'Enter' });
    await until(`JSON.parse(localStorage.getItem('user_apps')||'[]').some(t=>t.url.includes('quick=fresh')&&t.sessionId==='mail')`, 'moved tab saved in Mail');
  } finally {
    dialog.showMessageBox = originalMessageBox;
  }
  // Clear all overlays the heading on hover and closes every quick tab at once.
  await openQuick('clear-one');
  await openQuick('clear-two', 'shortcut');
  await away();
  const clearOpacity = () => run(`getComputedStyle(document.querySelector('.quick-tabs-clear')).opacity`);
  assert.equal(await clearOpacity(), '0', 'Clear all is hidden until hover');
  const headingWidth = await run(`Math.round(document.querySelector('.quick-tabs-heading').getBoundingClientRect().width)`);
  await hover('.quick-tabs-heading');
  assert.equal(await clearOpacity(), '1', 'Hovering the heading shows Clear all');
  const geometry = await run(`(()=>{const c=document.querySelector('.quick-tabs-clear').getBoundingClientRect(),p=document.querySelector('.quick-tabs-add-icon').getBoundingClientRect(),h=document.querySelector('.quick-tabs-heading').getBoundingClientRect();return {gap:Math.round(p.left-c.right),width:Math.round(h.width),inside:c.top>=h.top-1&&c.bottom<=h.bottom+1}})()`);
  assert(geometry.gap >= 0 && geometry.gap <= 4 && geometry.inside && geometry.width === headingWidth, `Clear all overlays the heading beside +: ${JSON.stringify(geometry)}`);
  await shot('clear-hover-light');
  await click('.quick-tabs-clear');
  await until(`!document.querySelector('.quick-tabs-list')`, 'clear all closes quick tabs');
  assert.equal(await run(`localStorage.getItem('kudiumbrowser-quick-tabs')`), '[]', 'Cleared quick tabs are not restored');
  assert(!(await run(`!!document.querySelector('.quick-tabs-clear')`)), 'Clear all hides when there is nothing to clear');
  console.log('PASS quick tabs: empty heading, + and shortcut, shared lasting login, kept across reloads, overlay actions on hover and keyboard focus, light/dark and 320/240px, keep in group, close without undo, login kept, move to group picker, clear all');
};
