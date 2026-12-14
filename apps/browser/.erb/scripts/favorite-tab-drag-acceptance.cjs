// Production drag handlers and styles, disposable native windows and tabs.
const assert=require('assert'),fs=require('fs'),path=require('path');
module.exports=async({main,evaluate,out,url})=>{
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms)),run=code=>evaluate(main,code);
  const until=async code=>{for(let i=0;i<100;i++){if(await run(code))return;await wait(25);}throw Error('Favorite drag timed out: '+code)};
  const shot=async label=>fs.writeFileSync(path.join(out,label+'.png'),(await main.capturePage()).toPNG());
  const saved=()=>run("JSON.parse(localStorage.getItem('user_apps'))");
  const identity=tabs=>tabs.map(({id,sessionId,sessionProfileId,spaceId,folderId,tabFavorite,favorite})=>({id,sessionId,sessionProfileId,spaceId,folderId,tabFavorite,favorite}));
  for(const appearance of ['light','dark'])for(const width of [1160,720])for(const target of ['empty','tab','group']){
    const tabs=[
      {id:'one',customName:'Design reference',sessionId:'studio',sessionName:'Atlas Studio',folderId:'collection',sessionMode:'separate',sessionProfileId:'studio-login'},
      {id:'two',customName:'Typography reference',sessionId:'studio',sessionName:'Atlas Studio',folderId:'collection',sessionMode:'separate',sessionProfileId:'studio-login'},
      {id:'other',customName:'Reading reference',sessionId:'reading',sessionName:'Reading',tabFavorite:target==='tab',favorite:target==='group'},
    ].map(tab=>({name:tab.id,url:url+'/home',icon:'',spaceId:'default',groupDisplay:'folder',...tab}));
    const spaces=[{id:'default',name:'Personal',color:'iris',selectedAppId:'one',folders:[{id:'collection',name:'Atlas collection'}]}];
    await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','one');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});localStorage.setItem('kudiumbrowser-active-space','default');localStorage.setItem('kudiumbrowser-appearance',${JSON.stringify(appearance)});localStorage.setItem('kudiumbrowser-sidebar-visible-mode','expanded');window.electron.browser.preferences('update',{setupCompleted:true,hoverTabPreviews:false,tabDisplayMode:'horizontal'})`);
    main.reload();await until("!!document.querySelector('#page-tab-two')");main.setSize(width,800);main.show();main.focus();main.webContents.focus();await wait(200);
    const before=await saved(),top=await run("document.querySelector('.space-heading').getBoundingClientRect().top");
    await run("window.favoriteTransfer=new DataTransfer();window.favoriteDragSource=document.querySelector('#page-tab-two').closest('.horizontal-tab');window.favoriteDragSource.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:window.favoriteTransfer}));undefined");
    await until("!!document.querySelector('.tab-drag-preview')");
    if(target==='empty')assert(await run("document.querySelector('.space-heading').dataset.emptyFavoriteDrop==='true'"),'Empty Favorites announces the tab drop target');
    assert.equal(await run("document.querySelector('.space-heading').getBoundingClientRect().top"),top,'Drag hint must not shift content');
    const selector=target==='empty'?'.space-heading':target==='tab'?'[data-favorite-tab-id="other"]':'.favorites-grid [data-sidebar-group-id="reading"]';
    await run(`document.querySelector(${JSON.stringify(selector)}).dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:window.favoriteTransfer}));undefined`);
    await until(target==='empty'?"document.querySelector('.space-heading').dataset.favoriteDrop==='true'":"document.querySelector('.favorites-grid').dataset.dropTarget==='true'");
    await shot(`favorite-drag-${width}-${appearance}-${target}-pending`);
    await run(`document.querySelector(${JSON.stringify(selector)}).dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:window.favoriteTransfer}));window.favoriteDragSource.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:window.favoriteTransfer}));undefined`);
    await until("!!document.querySelector('[data-favorite-tab-id=two]')&&!document.querySelector('.tab-drag-preview')");
    assert.deepEqual(identity(await saved()),identity(before.map(tab=>tab.id==='two'?{...tab,tabFavorite:true}:tab)),'Only the dragged tab favorite changes; folder, group, login and neighbors remain');
    assert.equal(await run("document.querySelectorAll('#page-tab-one,#page-tab-two').length"),2,'Both tabs remain in the same strip');
    assert(!(await run("document.querySelector('.space-heading').hasAttribute('data-empty-favorite-drop')")),'Hint clears after drop');
    await shot(`favorite-drag-${width}-${appearance}-${target}-done`);
    if(target==='empty'){
      const original=identity(await saved());
      await run("window.favoriteTransfer=new DataTransfer();window.favoriteDragSource=document.querySelector('#page-tab-one').closest('.horizontal-tab');window.favoriteDragSource.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:window.favoriteTransfer}));undefined");
      await until("!!document.querySelector('.tab-drag-preview')");
      await run("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));window.favoriteDragSource.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:window.favoriteTransfer}));undefined");
      await until("!document.querySelector('.tab-drag-preview')");
      assert.deepEqual(identity(await saved()),original,'Cancelled drag preserves favorites');
    }
  }
  console.log('PASS 12 production tab-drop layouts: empty Favorites, existing tab/group tiles, unchanged group/collection/login identity, no layout shift, cleaned hints and cancellation, light/dark at 1160/720px. Drag events are simulated; native window drag lifecycle runs. Evidence: '+out);
};
