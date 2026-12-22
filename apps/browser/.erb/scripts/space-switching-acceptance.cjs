const { app, WebContentsView, ipcMain } = require('electron');
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');

module.exports = async ({ main, evaluate, out, url, nativeMenu }) => {
  const tabs = ['default', 'work', 'browse'].flatMap(spaceId => [1, 2].flatMap(group => [1, 2].map(tab => ({
    id: `${spaceId}-${group}-${tab}`, spaceId, sessionId: `${spaceId}-${group}`,
    sessionName: `${spaceId} group ${group}`, name: `Tab ${tab}`, icon: '',
    url: `${url}/${spaceId}-${group}-${tab}`, pinned: true, groupDisplay: spaceId === 'browse' ? 'folder' : 'stack',
  }))));
  tabs.push({ ...tabs[0], id:'folder', sessionId:'folder', sessionName:'Folder', groupDisplay:'folder',
    sessionChromeCollapsed:true, url:url+'/folder' });
  const spaces = ['default', 'work', 'browse'].map(id => ({ id, name: id, color: 'iris', folders: [], selectedAppId: `${id}-1-1` }));
  await evaluate(main, `window.electron.browser.preferences('update',{setupCompleted:true})`);
  await evaluate(main, `localStorage.setItem('user_last_app_id','default-1-1');localStorage.setItem('kudium-space-layouts','{"browse":"groups"}');localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});sessionStorage.clear();undefined`);
  await main.reload();
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async predicate => {
    for (let index = 0; index < 200; index++) {
      if (await predicate()) return;
      await wait(10);
    }
    throw new Error('Space/group switching did not settle within two seconds');
  };
  await until(() => evaluate(main, `!!document.querySelector('[data-footer-space="work"]')`));
  const requests = [];
  const navigations = [];
  const watchPage = (_, contents) => contents.on('did-start-navigation', (_event, address) => {
    if (typeof address === 'string' && address.startsWith(url + '/')) navigations.push(address);
  });
  app.on('web-contents-created', watchPage);
  const observe = (event, layout) => {
    if (event.sender === main.webContents && !layout.geometryOnly) requests.push(layout.focusedId);
  };
  ipcMain.on('browser-sync', observe);
  const mark = (event, command) => { if (event.sender === main.webContents && command.id === 'fixture-switch-marker') requests.length = 0; };
  ipcMain.on('browser-command', mark);
  const originals = new Map();
  const samples = [];
  const visible = id => main.contentView.children.find(view => view instanceof WebContentsView &&
    !view.webContents.isDestroyed() && view.getVisible() && view.webContents.getURL() === `${url}/${id}`);
  const click = async (expression, expected, measured = true) => {
    // Let the previous page commit its title and layout before the next input marker.
    await evaluate(main, 'new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))');
    requests.length = 0;
    const started = performance.now();
    await evaluate(main, `window.electron.browser.command({id:'fixture-switch-marker',action:'reload'});${expression}.click();undefined`);
    try { await until(() => !!visible(expected)); } catch (error) {
      console.error({expected,requests,element:await evaluate(main,`${expression}.outerHTML`),views:main.contentView.children.filter(view=>view instanceof WebContentsView).map(view=>({url:view.webContents.getURL(),visible:view.getVisible()})),ui:await evaluate(main,`({active:document.querySelector('.horizontal-tab.active')?.getAttribute('data-tab-motion'),space:document.querySelector('[data-sidebar-page]')?.getAttribute('data-sidebar-page')})`)});
      throw error;
    }
    if (measured) samples.push(performance.now() - started);
    assert(requests.every(id => !id || id === expected), `Intermediate native focus: ${requests} instead of ${expected}`);
    const view = visible(expected);
    if (originals.has(expected)) assert.equal(view.webContents.id, originals.get(expected), 'Switching must retain the live page');
    else originals.set(expected, view.webContents.id);
  };
  const group = (space, number) => `document.querySelector('.sidebar-apps button.sidebar-app[aria-label="${space} group ${number}"]')`;
  const tab = id => `document.querySelector('[data-tab-motion="horizontal-${id}"] .horizontal-tab-select')`;
  const browseSpace = async space => {
    const selector = `[data-footer-space="${space}"]`;
    const current = main.contentView.children.find(view => view instanceof WebContentsView &&
      view.getVisible() && view.webContents.getURL().startsWith(url + '/'));
    assert(current, 'Missing current page');
    await click(`document.querySelector('${selector}')`, current.webContents.getURL().slice(url.length + 1), false);
    await until(() => evaluate(main, `document.querySelector('${selector}').getAttribute('aria-pressed')==='true'`));
    assert(current.getVisible(), 'Browsing another space must keep the current page visible');
  };
  try {
    await until(() => visible('default-1-1'));
    const original = visible('default-1-1');
    const folder = `document.querySelector('[data-sidebar-group-id="folder"]')`;
    await click(folder, 'default-1-1', false);
    await until(() => evaluate(main, `${folder}.getAttribute('aria-expanded')==='true'`));
    await until(() => evaluate(main, `JSON.parse(localStorage.getItem('user_apps')).find(t=>t.id==='folder').sessionChromeCollapsed===false`));
    assert(original.getVisible());
    for (const key of ['ArrowLeft', 'ArrowRight']) {
      await evaluate(main, `${folder}.dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true }));undefined`);
      await until(() => evaluate(main, `${folder}.getAttribute('aria-expanded')==='${key === 'ArrowRight'}'`));
      assert(original.getVisible());
    }
    await evaluate(main, `window.electron.groupLocks.request({action:'protect',groupId:'folder'})`);
    await until(() => evaluate(main, `!!${folder}.querySelector('.sidebar-group-lock') && ${folder}.getAttribute('aria-expanded')==='false'`));
    await click(folder, 'default-1-1', false);
    await until(() => evaluate(main, `${folder}.getAttribute('aria-expanded')==='true'`));
    assert(original.getVisible(), 'Unlocking a folder must only reveal its tabs');
    await browseSpace('browse');
    await until(() => evaluate(main, `!!${group('browse',2)}`));
    await click(group('browse',2), 'default-1-1', false);
    await until(() => evaluate(main, `!!document.querySelector('.group-view-tabs [data-sidebar-tab-id="browse-2-2"]')`));
    assert(original.getVisible());
    assert(!navigations.some(address => address === url + '/folder' || address.startsWith(url + '/browse-')),
      'Browsing started a hidden navigation');
    assert(!main.contentView.children.some(view => view instanceof WebContentsView &&
      (view.webContents.getURL() === url+'/folder' || view.webContents.getURL().startsWith(url+'/browse-'))),
      'Browsing created a page before an explicit tab choice');
    await click(`document.querySelector('.group-view-tabs [data-sidebar-tab-id="browse-2-2"]')`, 'browse-2-2', false);
    assert(navigations.includes(url + '/browse-2-2'), 'The explicit choice must start navigation');
    await browseSpace('default');
    await until(() => evaluate(main, `!!${folder}`));
    await click(`document.querySelector('[data-sidebar-tab-id="folder"]')`, 'folder', false);
    // Warm each group and remember its second tab through actual UI actions.
    for (const space of ['default', 'work']) {
      if (space === 'work') await browseSpace('work');
      for (const number of [1, 2]) {
        await click(group(space, number), `${space}-${number}-1`, false);
        await click(tab(`${space}-${number}-2`), `${space}-${number}-2`, false);
      }
    }
    for (let index = 0; index < 10; index++) {
      for (const space of ['default', 'work']) {
        await browseSpace(space);
        await click(group(space, index % 2 ? 2 : 1), `${space}-${index % 2 ? 2 : 1}-2`);
      }
    }
    // Space navigation keeps both panels and the focused tab.
    const before = nativeMenu();
    await evaluate(main, `document.querySelector('#page-tab-work-2-1').dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 500, clientY: 20 })
    ); undefined`);
    await until(() => nativeMenu() !== before);
    const entries = menu => menu.items.flatMap(item => [item, ...(item.submenu ? entries(item.submenu) : [])]);
    const split = entries(nativeMenu()).find(item => item.label === 'Open on Right');
    assert(split);
    split.click();
    nativeMenu().closePopup(main);
    await until(() => visible('work-2-1') && visible('work-2-2'));
    const panes = [visible('work-2-1'), visible('work-2-2')];
    const focused = await evaluate(main, "sessionStorage.getItem('user_last_app_id')");
    await evaluate(main, `document.querySelector('[data-footer-space="browse"]').click();undefined`);
    await until(() => evaluate(main, `!!document.querySelector('.group-view-tabs')`));
    assert(panes.every(view => view.getVisible()), 'Browsing must retain both split panels');
    assert.equal(await evaluate(main, "sessionStorage.getItem('user_last_app_id')"), focused);
    samples.sort((a, b) => a - b);
    const report = { switches: samples.length, medianMs: samples[Math.floor(samples.length / 2)],
      p95Ms: samples[Math.floor(samples.length * .95)], maxMs: samples.at(-1), retainedPages: originals.size,
      method: 'Production React renderer and real Electron WebContentsViews, UI click to matching visible native page; 10 ms observation interval; local warmed pages in a disposable profile.' };
    fs.writeFileSync(path.join(out, 'space-switching.json'), JSON.stringify(report, null, 2));
    fs.writeFileSync(path.join(out, 'space-switching.png'), (await main.capturePage()).toPNG());
    console.log('PASS: folder and space browsing without loading, explicit tab selection, no intermediate wrong native focus, retained pages. ' + JSON.stringify(report));
  } finally {
    app.removeListener('web-contents-created', watchPage);
    ipcMain.removeListener('browser-sync', observe);
    ipcMain.removeListener('browser-command', mark);
  }
};
