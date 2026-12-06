const assert = require('assert/strict');
const path = require('path');
const { webContents } = require('electron');

module.exports = async ({ main, evaluate, url, nativeMenu, runtimeDir }) => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (expression) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await evaluate(main, expression)) return;
      await wait(30);
    }
    throw new Error('Space unload timed out: ' + expression);
  };
  const tabs = ['local-a', 'local-b', 'local-favorite', 'foreign-favorite'].map(id => ({
    id, name: id, sessionId: id, sessionName: id,
    url: url + '/space-unload-' + id, icon: '', groupDisplay: 'folder',
    spaceId: id === 'foreign-favorite' ? 'other' : 'default',
    favorite: id.endsWith('favorite'), sessionChromeCollapsed: false,
  }));
  await evaluate(main, `window.electron.browser.preferences('update', {setupCompleted:true})`);
  await evaluate(main, `localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','local-a');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify([
    {id:'default',name:'Personal',color:'iris',folders:[],selectedAppId:'local-a'},
    {id:'other',name:'Other',color:'green',folders:[]},
  ]))});undefined`);
  await main.reload();
  const contents = id => webContents.getAllWebContents().find(item =>
    !item.isDestroyed() && item.getURL() === url + '/space-unload-' + id);
  const choose = async id => {
    main.webContents.send('browser-tab-request', {action:'select',id});
    await until(`!!document.querySelector('[data-tab-motion="horizontal-main-${id}"].active')`);
    for (let attempt=0; attempt<100; attempt++) {
      const page = contents(id);
      if (page && !page.isLoadingMainFrame()) return page;
      await wait(30);
    }
    throw new Error('Selected page did not load: ' + id);
  };
  const unload = async () => {
    await evaluate(main, `document.querySelector('.space-title-menu').click();undefined`);
    let item;
    for (let attempt=0; attempt<50; attempt++) {
      item = nativeMenu()?.items.find(entry => entry.label === 'Unload all groups in this space');
      if (item) break;
      await wait(20);
    }
    assert(item, 'Space options offer the bulk unload action');
    item.click();
    nativeMenu().closePopup();
  };
  const assertResting = async () => {
    await until(`!document.querySelector('.horizontal-tab.active')&&!!document.querySelector('.browser-start-page')`);
    await wait(400);
    assert(await evaluate(main, `!document.querySelector('.horizontal-tab.active')&&!!document.querySelector('.browser-start-page')`), 'The space stays on its default page');
    assert(tabs.filter(tab => tab.spaceId === 'default').every(tab => !contents(tab.id)), 'Every local group and favorite stays unloaded');
    assert.deepEqual(await evaluate(main, `JSON.parse(localStorage.getItem('user_apps')).map(tab=>tab.id)`), tabs.map(tab=>tab.id), 'Unloading preserves saved tabs');
  };
  for (const id of ['local-a','local-b','local-favorite','foreign-favorite','local-a']) await choose(id);
  const foreign = contents('foreign-favorite');
  await unload();
  await assertResting();
  assert(!foreign.isDestroyed(), 'Other-space favorites remain resident without being selected');
  await evaluate(main, `document.querySelector('[aria-label="Switch to Other"]').click();undefined`);
  await until(`!!document.querySelector('.space-title-search[aria-label="Search Other"]')`);
  await evaluate(main, `document.querySelector('[aria-label="Switch to Personal"]').click();undefined`);
  await until(`!!document.querySelector('.space-title-search[aria-label="Search Personal"]')`);
  await assertResting();
  await choose('local-b');
  assert(!contents('local-a')&&!contents('local-favorite'), 'Explicit reopening loads only the selected tab');
  await unload();
  await assertResting();

  const guarded = await choose('local-b');
  await guarded.executeJavaScript(`window.spaceUnloadGuard=event=>{event.preventDefault();event.returnValue='';};window.addEventListener('beforeunload',window.spaceUnloadGuard);undefined`);
  require(path.join(runtimeDir,'dialogs.js')).showBrowserDialog = async () => ({response:0});
  await unload();
  await wait(500);
  assert(!guarded.isDestroyed(), 'Cancelling an unsaved-page unload preserves the page');
  assert(await evaluate(main, `!!document.querySelector('[data-tab-motion="horizontal-main-local-b"].active')`), 'Cancellation restores the protected tab');
  await guarded.executeJavaScript(`window.removeEventListener('beforeunload',window.spaceUnloadGuard);undefined`);
  await unload();
  await assertResting();
  await evaluate(main, `document.querySelector('.favorites-grid [data-sidebar-group-id="foreign-favorite"]').click();undefined`);
  await until(`!!document.querySelector('[data-tab-motion="horizontal-main-foreign-favorite"].active')`);
  console.log('PASS: space-wide unload stays on the default page, unloads local groups and favorites, preserves other spaces, supports explicit reopening, and honors cancelled unsaved changes.');
};
