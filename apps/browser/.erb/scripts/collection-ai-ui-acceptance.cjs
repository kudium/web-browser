// Production Main and AISidebar, native context menu, disposable workspace.
const assert = require('assert'), fs = require('fs'), path = require('path');
module.exports = async ({ main, evaluate, out, url, nativeMenu }) => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const run = code => evaluate(main, code);
  const until = async code => { for (let i = 0; i < 100; i++) { if (await run(code)) return; await wait(30); } throw new Error('Collection UI timed out: ' + code); };
  const tabs = [
    { id: 'studio-one', sessionId: 'studio-work', sessionName: 'Design references', sessionSlug: 'studio-work', folderId: 'studio' },
    { id: 'studio-two', sessionId: 'studio-research', sessionName: 'Research', sessionSlug: 'studio-research', folderId: 'studio' },
    { id: 'other', sessionId: 'other', sessionName: 'Other', sessionSlug: 'other' },
  ].map(tab => ({ ...tab, spaceId: 'default', name: tab.id, url: url + '/home', icon: '' }));
  const name = 'Atlas Studio references and shared project resources';
  const spaces = [{ id: 'default', name: 'Personal', color: 'iris', selectedAppId: 'studio-one', folders: [{ id: 'studio', name, icon: 'folder' }, { id: 'empty', name: 'Empty collection', icon: 'folder' }] }];
  const selector = `.folder-heading[aria-label="${name}"]`;
  const scope = 'kudium://collection/studio?space=default';
  const capture = async label => fs.writeFileSync(path.join(out, label + '.png'), (await main.capturePage()).toPNG());
  const openMenu = async target => {
    await run(`document.querySelector(${JSON.stringify(target)}).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));undefined`);
    await wait(100); return nativeMenu();
  };
  for (const appearance of ['light', 'dark']) for (const width of [1160, 720]) {
    await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','studio-one');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});localStorage.setItem('kudiumbrowser-appearance',${JSON.stringify(appearance)});localStorage.setItem('kudiumbrowser-sidebar-visible-mode','expanded');undefined`);
    main.reload();
    await until(`!!document.querySelector(${JSON.stringify(selector)})`);
    await wait(350);
    await run("document.querySelector('.onboarding-skip')?.click();undefined");
    main.setSize(width, 850); main.show(); main.focus(); main.webContents.focus();
    // This fixture owns a disposable Electron process. Keep the Mac clipboard untouched.
    const copied = [];
    let copyFails = false;
    require('electron').clipboard.writeText = text => {
      if (copyFails) throw Error('Fixture copy failure');
      copied.push(text);
    };
    await run("Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async()=>{throw new DOMException('Document is not focused.', 'NotAllowedError')}});undefined");
    const menu = await openMenu(selector);
    const copy = menu.items.find(item => item.label === 'Copy for AI');
    assert(copy && copy.enabled && !copy.submenu, 'One directly accessible Copy for AI action');
    assert.equal(menu.items.filter(item => item.label === 'Copy for AI').length, 1);
    assert.equal(copied.length, 0, 'Opening the lazy menu does not load or copy data');
    copy.click(); menu.closePopup(main); await wait(160);
    assert.deepEqual(copied, [scope], 'Copies only a stable collection identity');
    const toast = main.getChildWindows().find(window => !window.isDestroyed() && window.isVisible());
    assert(toast, 'A successful copy shows the shared native toast');
    assert.equal(await toast.webContents.executeJavaScript("document.querySelector('#title')?.textContent"), 'Copied for AI');
    assert(await toast.webContents.executeJavaScript("document.body.classList.contains('counting') && !!document.querySelector('.countdown .remaining') && document.body.style.getPropertyValue('--toast-duration')==='3000ms'"), 'Copy feedback uses the existing three-second countdown');
    fs.writeFileSync(path.join(out, `collection-${width}-${appearance}-toast.png`), (await toast.capturePage()).toPNG());
    assert(!(await run("document.querySelector('.tab-folder').textContent.includes('AI link copied')")), 'Success has one feedback surface');
    toast.destroy();
    await capture(`collection-${width}-${appearance}-copied`);
    const before = await run(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).querySelector('strong').getBoundingClientRect();return {left:r.left,width:r.width}})()`);
    await run(`document.documentElement.dataset.inputModality='keyboard';document.querySelector(${JSON.stringify(selector)}).focus();undefined`);
    await wait(100);
    assert.deepEqual(await run(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).querySelector('strong').getBoundingClientRect();return {left:r.left,width:r.width}})()`), before, 'Focus preserves collection title width');
    await capture(`collection-${width}-${appearance}-focus`);
    const groupMenu = await openMenu('.sidebar-app');
    const chat = groupMenu.items.find(item => item.label === 'Add to chat'); assert(chat);
    chat.click(); groupMenu.closePopup(main);
    await until("!!document.querySelector('.ai-group-picker')");
    await run(`window.electron.ai.groups(${JSON.stringify(scope)})`);
    await until(`document.querySelector('.ai-group-picker').textContent.includes(${JSON.stringify(name)})`);
    assert(await run("document.querySelector('.ai-group-picker').scrollWidth<=document.querySelector('.ai-group-picker').clientWidth+1"), 'Scope label fits narrow layouts');
    await capture(`collection-${width}-${appearance}-scope`);
    await run("document.querySelector('.ai-group-picker').click();undefined"); await wait(100);
    assert(await run(`Array.from(document.querySelectorAll('[role=option]')).some(item=>item.textContent.includes(${JSON.stringify(name)})&&item.textContent.includes('Collection'))`), 'Existing picker labels collection without an empty alias');
    assert(await run(`Array.from(document.querySelectorAll('[role=option]')).find(item=>item.title===${JSON.stringify(name)}).querySelector('strong').getBoundingClientRect().height<=36`), 'Long collection names stay within two lines, with the full name in the tooltip');
    await capture(`collection-${width}-${appearance}-picker`);
    await run("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));undefined");
    copyFails = true;
    const failedMenu = await openMenu(selector); failedMenu.items.find(item => item.label === 'Copy for AI').click(); failedMenu.closePopup(main);
    await wait(120);
    assert(await run("document.querySelector('.tab-folder').textContent.includes('Could not copy link')"), 'Copy errors remain actionable');
    assert(!main.getChildWindows().some(window => !window.isDestroyed() && window.isVisible()), 'Failed copy does not show a success toast');
    await capture(`collection-${width}-${appearance}-error`);
    copyFails = false;
    const retryMenu = await openMenu(selector); retryMenu.items.find(item => item.label === 'Copy for AI').click(); retryMenu.closePopup(main);
    await wait(160);
    assert(!(await run("document.querySelector('.tab-folder').textContent.includes('Could not copy link')")), 'A successful retry clears stale copy errors');
    main.getChildWindows().forEach(window => window.destroy());
    const emptyMenu = await openMenu('.folder-heading[aria-label="Empty collection"]');
    assert.equal(emptyMenu.items.find(item => item.label === 'Copy for AI').enabled, false, 'Empty collection is disabled'); emptyMenu.closePopup(main);
  }
  console.log('PASS production collection Copy for AI, lazy native menu, copy/error/empty states, retained row geometry and existing collection scope picker in light/dark and normal/narrow layouts. Evidence: ' + out);
};
