const { WebContentsView, webContents, ipcMain, nativeTheme } = require('electron');
const assert = require('assert/strict');
const fs = require('fs');
const path = require('path');

module.exports = async ({ main, evaluate, out, url, runtimeDir, MenuBuilder }) => {
  new MenuBuilder({mainWindow:main}).buildMenu();
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (expression) => {
    for (let index = 0; index < 100; index++) {
      if (await evaluate(main, expression)) return;
      await wait(20);
    }
    throw new Error('Tab switcher timed out: ' + expression);
  };
  const tabs = ['one', 'two', 'three'].map((id) => ({
    id,
    name: id,
    url: url + '/' + id,
    sessionName: 'Switch fixture',
    sessionId: 'switch-fixture',
    groupDisplay: 'folder',
    pinned: true,
    spaceId: 'default',
    icon: '',
  }));
  await evaluate(
    main,
    `localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify([{ id: 'default', name: 'Personal', color: 'iris', folders: [], selectedAppId: 'one' }]))});undefined`,
  );
  await main.reload();
  await until(`document.querySelectorAll('.horizontal-tab').length===3`);
  const active = () =>
    evaluate(
      main,
      `document.querySelector('.horizontal-tab.active')?.getAttribute('data-tab-motion')?.split('-').pop()`,
    );
  const captures = [];
  for (const id of ['two', 'three', 'one']) {
    await evaluate(
      main,
      `document.querySelector('[data-tab-motion="horizontal-${id}"] .horizontal-tab-select').click();undefined`,
    );
    await until(
      `document.querySelector('[data-tab-motion="horizontal-${id}"]').classList.contains('active')`,
    );
    let contents;
    for (let index=0;index<100;index++) {
      contents=webContents.getAllWebContents().find(item=>!item.isDestroyed()&&item.getURL()===url+'/'+id&&!item.isLoadingMainFrame());
      if (contents) break;
      await wait(20);
    }
    if (!contents) console.error('Switcher fixture state:', await evaluate(main, `({active:document.querySelector('.horizontal-tab.active')?.getAttribute('data-tab-motion'),apps:JSON.parse(localStorage.getItem('user_apps')||'[]').map(item=>({id:item.id,url:item.url,archived:item.archived}))})`), webContents.getAllWebContents().filter(item=>!item.isDestroyed()).map(item=>({id:item.id,url:item.getURL(),loading:item.isLoadingMainFrame()})));
    assert(contents, 'Visited page loaded: '+id);
    const original=contents.capturePage.bind(contents);
    contents.capturePage=(...args)=>{captures.push(id);return original(...args);};
    // Let the event-driven shared cache capture the visited page, without
    // enabling horizontal preview cards or requesting hidden-page screenshots.
    await wait(800);
  }
  let unobserves=0;
  const observeCleanup=event=>{if(event.sender===main.webContents)unobserves++;};
  ipcMain.on('browser-unobserve-tab-thumbnails',observeCleanup);
  await evaluate(main,`window.extraThumbnailUpdates=0;window.extraThumbnailStops=[window.electron.browser.onTabThumbnails(()=>window.extraThumbnailUpdates++),window.electron.browser.onTabThumbnails(()=>{})];undefined`);
  await until(`window.extraThumbnailUpdates>0`);
  await evaluate(main,`window.extraThumbnailStops.forEach(stop=>{stop();stop();});delete window.extraThumbnailStops;undefined`);
  await wait(50);
  ipcMain.removeListener('browser-unobserve-tab-thumbnails',observeCleanup);
  assert.equal(unobserves,0,'Unsubscribing additional consumers preserves the workspace thumbnail subscription');
  await evaluate(
    main,
    `window.switcherAppearances=0;new MutationObserver(()=>{if(document.querySelector('.tab-switcher-dialog'))window.switcherAppearances++}).observe(document.body,{childList:true,subtree:true});undefined`,
  );
  const key = (target, type, keyCode, modifiers = []) =>
    target.sendInputEvent({ type, keyCode, modifiers });
  const begin = (target, reverse = false) => {
    key(target, 'keyDown', 'Control', ['control']);
    key(target, 'keyDown', 'Tab', reverse ? ['control', 'shift'] : ['control']);
    key(target, 'keyUp', 'Tab', reverse ? ['control', 'shift'] : ['control']);
  };
  const end = (target) => key(target, 'keyUp', 'Control');
  const samples = [];
  const inputs = [];
  main.webContents.on('before-input-event', (_event, input) =>
    inputs.push(input),
  );
  main.focus();
  await wait(80);
  for (let index = 0; index < 6; index++) {
    const target =
      index % 2 === 0
        ? main.webContents
        : main.contentView.children.find(
            (view) =>
              view instanceof WebContentsView &&
              view.getVisible() &&
              view.webContents.session !== main.webContents.session,
          ).webContents;
    target.focus();
    const started = Date.now();
    begin(target);
    end(target);
    const expected = index % 2 === 0 ? 'three' : 'one';
    try {
      await until(
        `document.querySelector('[data-tab-motion="horizontal-${expected}"]').classList.contains('active')`,
      );
    } catch (error) {
      console.error('Native inputs:', inputs, 'Active:', await active());
      throw error;
    }
    samples.push({
      expected,
      elapsedMs: Date.now() - started,
      origin: index % 2 === 0 ? 'chrome' : 'website',
    });
  }
  assert.equal(
    await evaluate(main, 'window.switcherAppearances'),
    0,
    'Quick chords must never display the popup',
  );
  // A physical modifier release follows the new first responder when the
  // chooser moves focus from a webpage to chrome. Exercise both input sources
  // repeatedly with the production application menu installed.
  for (const origin of ['website', 'chrome', 'website']) {
    const target = origin === 'chrome' ? main.webContents :
      main.contentView.children.find(view => view instanceof WebContentsView && view.getVisible() && view.webContents.session !== main.webContents.session)?.webContents;
    assert(target, 'Held shortcut source is available: ' + origin);
    target.focus();
    const started = Date.now();
    begin(target);
    await until(`!!document.querySelector('.tab-switcher-dialog')`);
    assert(Date.now() - started < 700, 'Held chooser appears promptly from ' + origin);
    assert.equal(await active(), 'one', 'Holding does not commit from ' + origin);
    end(main.webContents);
    await until(`!document.querySelector('.tab-switcher-dialog') && document.querySelector('[data-tab-motion="horizontal-three"]').classList.contains('active')`);
    begin(main.webContents);
    end(main.webContents);
    await until(`document.querySelector('[data-tab-motion="horizontal-one"]').classList.contains('active')`);
    samples.push({origin, held:true, elapsedMs:Date.now()-started});
  }
  main.webContents.focus();
  begin(main.webContents);
  await wait(100);
  assert.equal(
    await evaluate(main, `!!document.querySelector('.tab-switcher-dialog')`),
    false,
    'Brief hold must stay quiet',
  );
  // Keep Control held while releasing Tab: the chooser must still open.
  const holdStarted = Date.now();
  await until(`!!document.querySelector('.tab-switcher-dialog')`);
  assert(Date.now() - holdStarted < 700, 'Held chooser must appear promptly');
  assert.equal(
    await active(),
    'one',
    'Holding must not activate the preview before release',
  );
  assert.equal(
    await evaluate(
      main,
      `document.querySelector('.tab-switcher-card[aria-current=true]').getAttribute('aria-label')`,
    ),
    'Home, Switch fixture',
  );
  key(main.webContents, 'keyDown', 'Tab', ['control']);
  key(main.webContents, 'keyUp', 'Tab', ['control']);
  await until(
    `document.querySelectorAll('.tab-switcher-card')[2].getAttribute('aria-current')==='true'`,
  );
  fs.writeFileSync(
    path.join(out, 'tab-switcher-held.png'),
    (await main.capturePage()).toPNG(),
  );
  end(main.webContents);
  await until(
    `!document.querySelector('.tab-switcher-dialog') && document.querySelector('[data-tab-motion="horizontal-two"]').classList.contains('active')`,
  );
  const beforeOpen=captures.length;
  begin(main.webContents, true);
  await until(`!!document.querySelector('.tab-switcher-dialog')`);
  await until(`document.querySelectorAll('.tab-switcher-preview [data-captured="true"] > img').length===3`);
  await wait(100);
  assert.equal(captures.slice(beforeOpen).filter(id=>id!=='two').length,0,'Opening recent tabs never captures hidden pages');
  assert(await evaluate(main,`!document.querySelector('.browser-chrome[data-tab-previews]')`),'Recent-tab screenshots work with horizontal previews off');
  key(main.webContents, 'keyDown', 'Escape', ['control']);
  key(main.webContents, 'keyUp', 'Escape', ['control']);
  end(main.webContents);
  await until(`!document.querySelector('.tab-switcher-dialog')`);
  assert.equal(
    await active(),
    'two',
    'Escape must cancel without activating the preview',
  );
  await evaluate(main,`window.electron.browser.preferences('update',{hoverTabPreviews:true});undefined`);
  const hover = async selector => {
    await until(`!!document.querySelector(${JSON.stringify(selector)})`);
    const point=await evaluate(main,`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()`);
    main.webContents.sendInputEvent({type:'mouseMove',...point});
    await until(`!!document.querySelector('.tab-hover-preview [data-captured="true"] img')`);
    assert.equal(await active(),'two','Hover previews never activate the hovered tab');
    assert(await evaluate(main,`(()=>{const b=document.querySelector('.tab-hover-preview')?.getBoundingClientRect();return !!b&&b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight})()`),'Hover card fits the window');
  };
  await hover('.horizontal-tab-select[data-tab-hover-id="three"]');
  const hoverImage=await evaluate(main,`document.querySelector('.tab-hover-preview img').src`);
  main.webContents.sendInputEvent({type:'mouseMove',x:1100,y:800});
  await until(`!document.querySelector('.tab-hover-preview')`);
  await evaluate(main,`document.querySelector('.sidebar-app[aria-label="Switch fixture"]').click();undefined`);
  await until(`!!document.querySelector('.sidebar-group[data-expanded="true"] .sidebar-group-tab-select[data-tab-hover-id="three"]')`);
  await wait(200);
  await hover('.sidebar-group[data-expanded="true"] .sidebar-group-tab-select[data-tab-hover-id="three"]');
  assert.equal(await evaluate(main,`document.querySelector('.tab-hover-preview img').src`),hoverImage,'Horizontal and vertical hover cards reuse the same frame');
  await until(`!!document.querySelector('.tab-hover-preview[data-native-overlay-page="ready"]')`);
  await evaluate(main,`window.electron.browser.preferences('update',{hoverTabPreviews:false});undefined`);
  await until(`!document.querySelector('.tab-hover-preview')`);
  const closeTabs=[...tabs,{...tabs[0],id:'other',sessionId:'other-fixture',sessionName:'Other fixture',url:url+'/other'}];
  const resetCloseTabs=async()=>{
    await evaluate(main,`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(closeTabs))});localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify([{id:'default',name:'Personal',color:'iris',folders:[],selectedAppId:'one'}]))});localStorage.setItem('user_last_app_id','one');undefined`);
    await main.reload();
    await until(`!!document.querySelector('.sidebar-app[aria-label="Other fixture"]')`);
    await choose('one');
  };
  const choose=async id=>{
    main.webContents.send('browser-tab-request',{action:'select',id});
    await until(`!!document.querySelector('[data-tab-motion="horizontal-${id}"].active')`);
  };
  const dismiss=async id=>evaluate(main,`document.querySelector('[data-tab-motion="horizontal-${id}"] .horizontal-tab-close').click();undefined`);
  const unload=async id=>evaluate(main,`window.electron.browser.command({id:${JSON.stringify(id)},action:'unload-tab'});undefined`);
  await resetCloseTabs();
  for(const id of ['two','other','one']) await choose(id);
  await dismiss('one');
  await until(`!!document.querySelector('[data-tab-motion="horizontal-other"].active')`);
  assert.equal(await active(),'other','Dismissal returns to recent work in another group before the next same-group tab');
  await choose('two');
  await dismiss('three');
  assert.equal(await active(),'two','Dismissing a background tab preserves selection');
  await unload('two');
  await until(`!!document.querySelector('[data-tab-motion="horizontal-other"].active')`);
  assert.equal(await active(),'other','Native unload returns to recent work, skipping archived tabs');
  await unload('other');
  await until(`!document.querySelector('.horizontal-tab.active')`);
  await choose('other');
  assert.equal(await active(),'other','Explicit selection can reopen an unloaded tab');
  const freshTabs=tabs.map(tab=>({...tab,id:'fresh-'+tab.id,url:url+'/fresh-'+tab.id,sessionId:'fresh-fixture',sessionName:'Fresh fixture',parentTabId:tab.id==='one'?undefined:tab.id==='two'?'fresh-one':'fresh-two'}));
  await evaluate(main,`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(freshTabs))});localStorage.setItem('user_last_app_id','fresh-one');undefined`);
  await main.reload();
  await until(`!!document.querySelector('[data-tab-motion="horizontal-fresh-one"].active')`);
  await choose('fresh-two');
  const storedTab = id => `JSON.parse(localStorage.getItem('user_apps')).find(t=>t.id===${JSON.stringify(id)})`;
  const findChild = () => webContents.getAllWebContents().find(w=>!w.isDestroyed() && w.getURL()===url+'/fresh-two' && !w.isLoadingMainFrame());
  for (let i=0;i<100 && !findChild();i++) await wait(30);
  const childPage = findChild();
  assert(childPage);
  await childPage.executeJavaScript("window.guard=e=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',window.guard);undefined");
  const dialogs = require(path.join(runtimeDir,'dialogs.js'));
  const originalDialog = dialogs.showBrowserDialog;
  let asked = false;
  dialogs.showBrowserDialog = async () => { asked=true; return {response:0}; };
  main.webContents.send('browser-shortcut','close-tab');
  for (let i=0;i<100 && !asked;i++) await wait(30);
  dialogs.showBrowserDialog = originalDialog;
  assert(asked && !childPage.isDestroyed(), 'Cancelling preserves the live nested page');
  assert.equal(await evaluate(main,storedTab('fresh-three')+'.parentTabId'),'fresh-two');
  await childPage.executeJavaScript("window.removeEventListener('beforeunload',window.guard);undefined");
  main.webContents.send('browser-shortcut','close-tab');
  await until(storedTab('fresh-two')+'.archived');
  assert.equal(await evaluate(main,storedTab('fresh-three')+'.parentTabId'),'fresh-one');
  assert.equal(await evaluate(main,'!!'+storedTab('fresh-three')+'.archived'),false);
  main.webContents.send('browser-shortcut','reopen-tab');
  await until(`!!document.querySelector('[data-tab-motion="horizontal-fresh-two"].active')`);
  assert.equal(await evaluate(main,storedTab('fresh-two')+'.parentTabId'),'fresh-one');
  await choose('fresh-one');
  main.webContents.send('browser-shortcut','close-tab');
  assert.equal(await evaluate(main,'!!'+storedTab('fresh-one')+'.archived'),false);
  console.log('PASS: nested close, cancellation, child promotion and undo');
  await until(`!!document.querySelector('[data-tab-motion="horizontal-fresh-two"].active')`);
  assert.equal(await active(),'two','Empty recent history falls back to the next tab in the same group');
  for(const placement of ['sidebar','header']) {
    await evaluate(main,`window.electron.browser.preferences('update',{addressBarPlacement:${JSON.stringify(placement)}});undefined`);
    await until(`!!document.querySelector('.address-bar[data-placement="${placement}"]')`);
    await evaluate(main,`if(!document.querySelector('.folder-tab-branch-add'))document.querySelector('.sidebar-app[aria-label="Fresh fixture"]').click();undefined`);
    await until(`!!document.querySelector('.folder-tab-branch-add')`);
    const before=await evaluate(main,`JSON.parse(localStorage.getItem('user_apps')).map(tab=>tab.id)`);
    await evaluate(main,`document.querySelector('.folder-tab-branch-add').click();undefined`);
    await until(`document.activeElement===document.querySelector('.address-bar input')&&document.querySelector('.address-bar input').value===''`);
    assert.equal(await evaluate(main,`document.querySelector('.address-bar input').value`),'','New blank child opens an empty address editor');
    const child=await evaluate(main,`JSON.parse(localStorage.getItem('user_apps')).find(tab=>!${JSON.stringify(before)}.includes(tab.id))`);
    assert(child?.parentTabId==='fresh-one'&&child.url==='about:blank','The plus creates a blank nested child');
    await main.webContents.insertText(url+'/typed');
    await until(`document.querySelector('.address-bar input').value===${JSON.stringify(url+'/typed')}`);
    await new Promise(resolve=>setTimeout(resolve,150));
    assert.equal(await evaluate(main,`document.querySelector('.address-bar input').value`),url+'/typed','Blank-page updates preserve typed addresses');
    key(main.webContents,'keyDown','Escape');
    key(main.webContents,'keyUp','Escape');
  }
  // History survives a reload, and stays readable from one tab up to ten.
  const size = main.getContentSize();
  for (const count of [1, 2, 7, 10]) {
    const many = Array.from({ length: count }, (_, index) => ({ ...tabs[0], id: 'many-' + count + '-' + index,
      name: index === 1 ? 'A much longer page title that has to be shortened' : 'Page ' + (index + 1),
      url: url + '/many-' + index, sessionId: 'many-' + (index % 2), sessionName: index % 2 ? 'Research' : 'Client work' }));
    await evaluate(main, `localStorage.setItem('kudiumbrowser-recent-tabs',${JSON.stringify(JSON.stringify(many.map(tab => tab.id)))});localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(many))});localStorage.setItem('user_last_app_id',${JSON.stringify(many[0].id)});undefined`);
    await main.reload();
    await until(`!!document.querySelector('[data-tab-motion="horizontal-${many[0].id}"].active')`);
    await wait(700);
    if (count === 1) {
      main.webContents.focus(); begin(main.webContents); await wait(500);
      assert.equal(await evaluate(main, `document.querySelectorAll('.tab-switcher-card').length`), 0, 'One tab has nothing to switch to');
      end(main.webContents);
      continue;
    }
    for (const [width, theme] of [[size[0], 'light'], [size[0], 'dark'], [760, 'light']]) {
      main.setContentSize(width, size[1]);
      nativeTheme.themeSource = theme;
      await wait(400);
      main.webContents.focus();
      begin(main.webContents);
      await until(`document.querySelectorAll('.tab-switcher-card').length===${count}`);
      await wait(350);
      assert(await evaluate(main, `(()=>{const d=document.querySelector('.tab-switcher-dialog'),b=d.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight&&d.scrollWidth<=d.clientWidth+1})()`), 'The switcher fits with ' + count + ' tabs at ' + width);
      fs.writeFileSync(path.join(out, `tab-switcher-${count}-${width}-${theme}.png`), (await main.capturePage()).toPNG());
      key(main.webContents, 'keyDown', 'Escape', ['control']);
      end(main.webContents);
      await until(`!document.querySelector('.tab-switcher-dialog')`);
    }
  }
  main.setContentSize(...size);
  nativeTheme.themeSource = 'light';
  fs.writeFileSync(
    path.join(out, 'tab-switcher-results.json'),
    JSON.stringify(
      {
        outcome: 'passed',
        runtime: {
          electron: process.versions.electron,
          chromium: process.versions.chrome,
        },
        checks: [
          'Opt-in horizontal and vertical hover cards reuse cached frames, preserve selection and render over the webpage',
          'Shared cached images work with horizontal previews off and no hidden-tab captures',
          'Additional thumbnail consumers replay cached state and unsubscribe independently',
          'Quick Ctrl+Tab toggles last/current from chrome and websites without popup',
          'Holding Control after releasing Tab opens chooser promptly',
          'Production native menu cannot prematurely commit held shortcuts from chrome or webpages',
          'Repeated Tab while held browses without activating',
          'Control release commits highlighted tab',
          'Reverse navigation and Escape cancellation',
          'Dismiss and native unload prefer recent work, preserve background selection and use same-group fallback',
          'History survives reload; one, two, seven and ten tabs fit wide and narrow windows in light and dark',
          'Nested-tab plus focuses an empty address editor and accepts typing in sidebar and header placements',
        ],
        samples,
      },
      null,
      2,
    ),
  );
  console.log(
    'PASS: native quick MRU switching, held chooser, cycling, release and Escape. Evidence: ' +
      out,
  );
};
