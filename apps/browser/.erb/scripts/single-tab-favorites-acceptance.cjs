// Production Main, real native menus, fictional tabs and a disposable profile.
const assert = require('assert'), fs = require('fs'), path = require('path');
module.exports = async ({ main, evaluate, out, url, nativeMenu, runtimeDir }) => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const run = code => evaluate(main, code);
  const until = async code => { for(let i=0;i<100;i++){if(await run(code))return;await wait(30);}throw Error('Single favorite timed out: '+code); };
  const tabs = [
    {id:'one',sessionId:'studio',sessionName:'Atlas Studio',customName:'Design reference',customIconEmoji:'🧭'},
    {id:'two',sessionId:'studio',sessionName:'Atlas Studio',customName:'Typography reference',customIconEmoji:'Aa'},
    {id:'group-one',sessionId:'reading',sessionName:'Reading',favorite:true},
    {id:'group-two',sessionId:'reading',sessionName:'Reading',favorite:true},
    {id:'foreign',sessionId:'foreign-group',spaceId:'other',tabFavorite:true,customName:'Foreign reference'},
  ].map(tab=>({spaceId:'default',name:tab.id,url:url+'/home',icon:'',groupDisplay:'folder',...tab}));
  const spaces=[{id:'default',name:'Personal',color:'iris',selectedAppId:'one',folders:[]},{id:'other',name:'Other',color:'green',folders:[]}];
  const saved = () => run("JSON.parse(localStorage.getItem('user_apps'))");
  // Website title/icon updates can settle while menus are open. Check workspace
  // identity and favorite preferences independently of that live page metadata.
  const identity = tabs => tabs.map(({id,sessionId,sessionProfileId,spaceId,folderId,favorite,tabFavorite,pinned,archived}) =>
    ({id,sessionId,sessionProfileId,spaceId,folderId,favorite,tabFavorite,pinned,archived}));
  const tile = id => `[data-favorite-tab-id="${id}"]`;
  const shot = async name => fs.writeFileSync(path.join(out,name+'.png'),(await main.capturePage()).toPNG());
  const open = async selector => {
    await run(`document.querySelector(${JSON.stringify(selector)}).dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));undefined`);
    await wait(100);return nativeMenu();
  };
  const choose = async (selector,label) => {
    const menu=await open(selector),item=menu.items.find(item=>item.label===label);
    assert(item&&item.enabled,'Native action available: '+label);item.click();menu.closePopup(main);await wait(120);
  };
  for(const appearance of ['light','dark'])for(const width of [1160,720]) {
    await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','one');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});localStorage.setItem('kudiumbrowser-active-space','default');localStorage.setItem('kudiumbrowser-appearance',${JSON.stringify(appearance)});localStorage.setItem('kudiumbrowser-sidebar-visible-mode','expanded');undefined`);
    await run("window.electron.browser.preferences('update',{setupCompleted:true,hoverTabPreviews:true,tabDisplayMode:'horizontal'})");
    main.reload();await until("!!document.querySelector('#page-tab-one')");
    main.setSize(width,800);main.show();main.focus();main.webContents.focus();await wait(200);
    const before=await saved();
    const unopened=await open('#page-tab-two');
    assert.deepEqual(identity(await saved()),identity(before),'Opening a lazy menu performs no workspace mutation');unopened.closePopup(main);
    await choose('#page-tab-two','Add tab to Favorites');
    await until(`!!document.querySelector('${tile('two')}')`);
    const after=await saved();
    assert.deepEqual(identity(after),identity(before.map(tab=>tab.id==='two'?{...tab,tabFavorite:true}:tab)),'Only the selected tab preference changes');
    assert(await run("!!document.querySelector('.sidebar-app[aria-label=\"Atlas Studio\"]')"),'Its group remains in the normal sidebar');
    assert.equal(await run("document.querySelectorAll('.favorites-grid [data-sidebar-group-id]').length"),1,'Existing favorite group stays one tile');
    await choose('#page-tab-one','Add tab to Favorites');
    await until(`!!document.querySelector('${tile('one')}')`);
    assert.equal(await run("document.querySelectorAll('[data-favorite-tab-id]').length"),3,'Same-group shortcuts remain distinct, including another-space shortcut');
    await run(`document.querySelector('${tile('two')}').click();undefined`);
    await until(`document.querySelector('${tile('two')}').getAttribute('aria-current')==='page'`);
    assert.equal(await run('document.querySelector(".horizontal-tab.active .horizontal-tab-select").id'),'page-tab-two','Favorite opens the exact existing tab');
    assert.equal((await saved()).length,before.length,'Selection creates no duplicate');
    const r=await run(`document.querySelector('${tile('two')}').getBoundingClientRect().toJSON()`);
    main.webContents.sendInputEvent({type:'mouseMove',x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)});await wait(350);
    await until("!!document.querySelector('.tab-hover-preview')");
    // Beside the sidebar, never over neighbouring favorites or the group list below.
    const placed=await run(`(()=>{const p=document.querySelector('.tab-hover-preview'),r=p.getBoundingClientRect(),s=document.querySelector('#workspace-sidebar').getBoundingClientRect(),t=document.querySelector('${tile('two')}').getBoundingClientRect();return{side:p.dataset.side,clear:r.left>=s.right-1||r.right<=s.left+1,level:Math.abs(r.top-t.top)<=1}})()`);
    if(placed.side==='bottom')assert(width<640,'Only narrow windows fall back below: '+JSON.stringify(placed));
    else assert(placed.clear&&placed.level,'Single favorite preview opens beside the sidebar: '+JSON.stringify(placed));
    await shot(`single-favorites-${width}-${appearance}-hover`);
    main.webContents.sendInputEvent({type:'mouseMove',x:width-40,y:740});await wait(100);
    main.focus();main.webContents.focus();
    main.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});main.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});
    await wait(150);
    await run(`document.querySelector('${tile('two')}').focus();undefined`);await wait(100);
    assert(await run(`document.querySelector('${tile('two')}').matches(':focus-visible')`),'Favorite exposes keyboard focus');
    await shot(`single-favorites-${width}-${appearance}-focus`);
    await run(`document.querySelector('${tile('two')}').dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true,cancelable:true}));undefined`);await wait(100);
    assert(nativeMenu().items.some(item=>item.label==='Remove tab from Favorites'),'Keyboard menu reuses individual tab actions');nativeMenu().closePopup(main);
    main.reload();await until(`!!document.querySelector('${tile('two')}')`);
    await run(`document.querySelector('${tile('foreign')}').click();undefined`);
    await until("document.querySelector('.space-title-name').textContent.includes('Other')");
    assert(await run(`document.querySelector('${tile('foreign')}').getAttribute('aria-current')==='page'`),'Cross-space favorite opens its owning space');
    await run(`document.querySelector('${tile('two')}').click();undefined`);
    await until("document.querySelector('.space-title-name').textContent.includes('Personal')");
    await choose('.sidebar-app[aria-label="Atlas Studio"]','Pin to Favorites');
    await until("!!document.querySelector('.favorites-grid [data-sidebar-group-id=studio]')");
    assert(await run("!!document.querySelector('[data-favorite-tab-id=one]')&&!!document.querySelector('[data-favorite-tab-id=two]')"),'Individual shortcuts remain directly accessible alongside the group');
    assert((await saved()).filter(tab=>tab.sessionId==='studio').every(tab=>tab.tabFavorite),'Whole-group favorite retains individual preferences');
    await run(`document.querySelector('${tile('one')}').click();undefined`);
    await until("document.querySelector('.horizontal-tab.active .horizontal-tab-select')?.id==='page-tab-one'");
    await choose('.favorites-grid .sidebar-app[aria-label="Atlas Studio"]','Remove from Favorites');
    await until(`!!document.querySelector('${tile('two')}')&&!!document.querySelector('${tile('one')}')&&!document.querySelector('.favorites-grid [data-sidebar-group-id="studio"]')`);
    await choose(tile('two'),'Remove tab from Favorites');
    await until(`!document.querySelector('${tile('two')}')`);
    assert((await saved()).find(tab=>tab.id==='one').tabFavorite,'Removing one shortcut leaves its neighbor');
    await shot(`single-favorites-${width}-${appearance}-removed`);
  }
  const api=require(path.join(runtimeDir,'electronBrowser.js'));
  await api.getGroupLocks().change('protect','foreign-group');
  await until(`document.querySelector('${tile('foreign')}').getAttribute('aria-label')==='Locked group'`);
  assert(await run(`!document.querySelector('${tile('foreign')}').hasAttribute('data-tab-hover-id')&&!document.querySelector('${tile('foreign')} .app-icon')`),'Locked shortcut exposes neither tab appearance nor preview');
  await shot('single-favorites-locked');
  console.log('PASS single-tab native favorite menus, independent same-group shortcuts, exact tab/session identity, persistence, cross-space selection, coexisting group favorites, removal and locks; production light/dark, wide/narrow, hover and keyboard. Evidence: '+out);
};
