// Real production Main and native layout menus with disposable fictional data.
const assert = require('assert'), fs = require('fs'), path = require('path');
module.exports = async ({ main, evaluate, out, url, nativeMenu, runtimeDir }) => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const run = code => evaluate(main, code);
  const until = async code => { for(let i=0;i<100;i++){if(await run(code))return;await wait(30);}throw Error('Favorites list timed out: '+code+' '+JSON.stringify(await run("({active:document.activeElement?.outerHTML,selected:[...document.querySelectorAll('.horizontal-tab.active')].map(e=>e.textContent),popup:document.querySelector('.anchored-tab-preview')?.textContent,buttons:[...document.querySelectorAll('.anchored-tab-preview button')].map(e=>({label:e.getAttribute('aria-label'),current:e.getAttribute('aria-current')}))})"))); };
  const tabs = [
    {id:'one',sessionId:'studio',sessionName:'Atlas Studio',customName:'Design reference',tabFavorite:true},
    {id:'two',sessionId:'studio',sessionName:'Atlas Studio',customName:'Typography reference with a very long title',tabFavorite:true},
    {id:'three',sessionId:'reading',sessionName:'Reading collection',favorite:true},
    {id:'four',sessionId:'reading',sessionName:'Reading collection',favorite:true},
  ].map(tab=>({spaceId:'default',name:tab.id,url:url+'/home',icon:'',customIconEmoji:'📄',groupDisplay:'folder',...tab}));
  const spaces=[{id:'default',name:'Personal',color:'iris',selectedAppId:'one',folders:[]}];
  const shot=async name=>fs.writeFileSync(path.join(out,name+'.png'),(await main.capturePage()).toPNG());
  const choose=async label=>{
    await run("document.querySelector('.favorites-column').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));undefined");
    await wait(80);
    const menu=nativeMenu(),item=menu.items.find(item=>item.label==='Layout')?.submenu?.items.find(item=>item.label===label);
    assert(item?.enabled,'Native layout choice: '+label);item.click();menu.closePopup(main);await wait(150);
  };
  for(const appearance of ['light','dark'])for(const width of [1160,720]) {
    if(process.argv.includes('--favorite-reveal-only'))break;
    await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','one');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});localStorage.setItem('kudiumbrowser-active-space','default');localStorage.setItem('kudiumbrowser-appearance',${JSON.stringify(appearance)});localStorage.setItem('kudiumbrowser-sidebar-visible-mode','expanded');localStorage.setItem('kudiumbrowser-sidebar-width','300');localStorage.removeItem('kudiumbrowser-favorites-layout');localStorage.removeItem('kudiumbrowser-favorites-width');undefined`);
    await run("window.electron.browser.preferences('update',{setupCompleted:true,hoverTabPreviews:false,tabDisplayMode:'horizontal',showSpaceSuggestions:false,favoritesLayout:'icons'})");
    main.reload();main.setSize(width,800);main.show();main.focus();main.webContents.focus();
    await until("!!document.querySelector('[data-favorite-tab-id=two]')");
    assert.equal(await run("document.querySelector('.favorites-space-layout').dataset.layout"),'icons');
    await choose('List');
    await until("document.querySelector('.favorites-space-layout').dataset.layout==='list'");
    const geometry=await run(`(()=>{const a=document.querySelector('.favorites-column').getBoundingClientRect(),b=document.querySelector('.current-space-column').getBoundingClientRect();return {ax:a.x,bx:b.x,ay:a.y,by:b.y,aw:a.width,bw:b.width};})()`);
    if(width===1160){assert(geometry.bx>geometry.ax+140&&geometry.bw>=200,'Two readable columns');}
    else assert(geometry.by>geometry.ay&&geometry.ax===geometry.bx,'Narrow mode stacks navigation');
    const headers=await run(`(()=>{const a=document.querySelector('.favorites-list-heading'),b=document.querySelector('.space-heading'),at=a.querySelector('span'),bt=b.querySelector('.space-title-name'),ar=a.getBoundingClientRect(),br=b.getBoundingClientRect(),atr=at.getBoundingClientRect(),btr=bt.getBoundingClientRect();return {topA:ar.top,topB:br.top,heightA:ar.height,heightB:br.height,textCenterA:(atr.top+atr.bottom)/2,textCenterB:(btr.top+btr.bottom)/2,fontA:getComputedStyle(at).fontSize,fontB:getComputedStyle(bt).fontSize};})()`);
    assert.equal(headers.heightA,headers.heightB,'Headers share the same row height');
    assert.equal(headers.fontA,headers.fontB,'Header labels share typography');
    if(width===1160){assert.equal(headers.topA,headers.topB,'Header top edges align');assert(Math.abs(headers.textCenterA-headers.textCenterB)<1,'Header label baselines align');}
    assert.equal(await run("getComputedStyle(document.querySelector('[data-favorite-tab-id=two] .favorite-tab-title')).display"),'block');
    assert.equal(await run("document.querySelectorAll('.favorites-grid [data-sidebar-group-id]').length"),1);
    await shot(`favorites-list-${width}-${appearance}-normal`);
    const favoriteKeys=()=>run("[...document.querySelectorAll('.favorites-grid [data-favorite-key]')].map(e=>e.dataset.favoriteKey)");
    const dragFavorite=async(sourceKey,targetKey,after=false)=>{
      const point=await run(`(()=>{const e=document.querySelector('[data-favorite-key="'+${JSON.stringify(targetKey)}+'"]'),r=e.getBoundingClientRect();return {x:r.left+r.width*${after ? '.8' : '.2'},y:r.top+r.height*${after ? '.8' : '.2'}}})()`);
      main.webContents.sendInputEvent({type:'mouseMove',x:Math.round(point.x),y:Math.round(point.y)});await wait(80);
      await run("window.favoriteTransfer={values:{},types:[],files:[],setData(k,v){this.values[k]=v;if(!this.types.includes(k))this.types.push(k)},getData(k){return this.values[k]||''},setDragImage(){},effectAllowed:'move',dropEffect:'move'};undefined");
      // Supply the native drag contract to the real production Main handlers.
      await run(`(()=>{const source=document.querySelector('[data-favorite-key="'+${JSON.stringify(sourceKey)}+'"] button,button[data-favorite-key="'+${JSON.stringify(sourceKey)}+'"]');const start=new Event('dragstart',{bubbles:true,cancelable:true});Object.defineProperty(start,'dataTransfer',{value:window.favoriteTransfer});source.dispatchEvent(start);})()`);
      await wait(100);
      await run(`(()=>{const target=document.querySelector('[data-favorite-key="'+${JSON.stringify(targetKey)}+'"]');const over=new MouseEvent('dragover',{bubbles:true,cancelable:true,clientX:${point.x},clientY:${point.y}});Object.defineProperty(over,'dataTransfer',{value:window.favoriteTransfer});target.dispatchEvent(over);})()`);
      await wait(150);
      assert.equal(await run(`document.querySelector('[data-favorite-key="'+${JSON.stringify(targetKey)}+'"]')?.dataset.favoritePlacement`),after?'after':'before','Visible insertion target');
      assert(await run("!document.querySelector('.split-drop-targets')&&!document.querySelector('.session-drop-zone')"),'Reordering shows only the insertion line');
      const indicator=await run(`getComputedStyle(document.querySelector('[data-favorite-key="'+${JSON.stringify(targetKey)}+'"]'),'::after').getPropertyValue('height')`);
      if(await run("document.querySelector('.favorites-space-layout').dataset.layout==='list'"))assert.equal(indicator,'2px','List insertion line is horizontal');
      await shot(`favorites-reorder-${width}-${appearance}-${await run("document.querySelector('.favorites-space-layout').dataset.layout")}`);
      await run(`(()=>{const drop=new MouseEvent('drop',{bubbles:true,cancelable:true,clientX:${point.x},clientY:${point.y}});Object.defineProperty(drop,'dataTransfer',{value:window.favoriteTransfer});document.querySelector('[data-favorite-key="'+${JSON.stringify(targetKey)}+'"]')?.dispatchEvent(drop);})()`);
      await wait(100);
      await run(`document.querySelector('[data-favorite-key="'+${JSON.stringify(sourceKey)}+'"] button,button[data-favorite-key="'+${JSON.stringify(sourceKey)}+'"]')?.dispatchEvent(new Event('dragend',{bubbles:true}));undefined`);
    };
    await dragFavorite('tab:two','group:reading');
    assert.deepEqual(await favoriteKeys(),['tab:two','group:reading','tab:one'],'A tab can precede a group favorite');
    await run("(()=>{const button=document.querySelector('[data-favorite-key=\"tab:two\"]');button.focus();button.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',altKey:true,bubbles:true,cancelable:true}));})()");await wait(100);
    assert.deepEqual(await favoriteKeys(),['group:reading','tab:two','tab:one'],'Keyboard reorders mixed favorites');
    assert(await run("document.activeElement?.dataset.favoriteKey==='tab:two'"),'Reordering retains keyboard focus');
    await choose('Icons');
    await dragFavorite('tab:one','group:reading');
    assert.deepEqual(await favoriteKeys(),['tab:one','group:reading','tab:two'],'Icons use the same mixed order');
    await dragFavorite('group:reading','tab:two',true);
    assert.deepEqual(await favoriteKeys(),['tab:one','tab:two','group:reading'],'Group favorites also drag within the mixed order');
    await run("document.querySelector('[data-favorite-key=\"group:reading\"] button').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowUp',altKey:true,bubbles:true,cancelable:true}));undefined");await wait(100);
    await choose('List');main.reload();
    await until("!!document.querySelector('[data-favorite-key=\"tab:two\"]')");
    assert.deepEqual(await favoriteKeys(),['tab:one','group:reading','tab:two'],'Mixed order survives reload');
    assert.deepEqual(await run("JSON.parse(localStorage.getItem('user_apps')).map(t=>({id:t.id,sessionId:t.sessionId}))"),tabs.map(t=>({id:t.id,sessionId:t.sessionId})),'Reordering preserves tab identity and groups');
    await run("window.beforeCancel=localStorage.getItem('user_apps');window.cancelTransfer=new DataTransfer();window.cancelSource=document.querySelector('[data-favorite-tab-id=one]');window.cancelSource.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:window.cancelTransfer}));undefined");await wait(80);
    await run("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));window.cancelSource.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:window.cancelTransfer}));undefined");await wait(100);
    assert(await run("localStorage.getItem('user_apps')===window.beforeCancel&&!document.querySelector('[data-favorite-placement]')&&!document.querySelector('.tab-drag-preview')"),'Canceling retains saved order and clears drag feedback');
    require('electron').app.focus({steal:true});main.focus();main.webContents.focus();await wait(100);
    await run("window.beforeReveal=JSON.parse(localStorage.getItem('user_apps')).map(t=>({id:t.id,sessionId:t.sessionId,favorite:t.favorite,tabFavorite:t.tabFavorite}));document.querySelector('[data-favorite-tab-id=two]').closest('.favorite-row').querySelector('.favorite-reveal').focus();undefined");
    await until("getComputedStyle(document.querySelector('[data-favorite-tab-id=two]').closest('.favorite-row').querySelector('.favorite-reveal')).opacity==='1'");
    assert(await run("(()=>{const row=document.querySelector('[data-favorite-tab-id=two]').closest('.favorite-row'),a=row.querySelector('.favorite-reveal').getBoundingClientRect(),b=row.querySelector('.favorite-remove').getBoundingClientRect();return a.right<=b.left&&a.width>=24&&b.width>=24})()"),'Reveal and minus share distinct targets without overlap');
    await shot(`favorites-reveal-${width}-${appearance}-focus`);
    await run("document.querySelector('[data-favorite-tab-id=two]').closest('.favorite-row').querySelector('.favorite-reveal').click();undefined");
    await until("document.activeElement?.matches('.sidebar-group-tab-select[data-sidebar-tab-id=two]')");
    assert(await run("document.querySelector('.sidebar-group-tab-select[data-sidebar-tab-id=two]').closest('.sidebar-group').dataset.expanded==='true'&&!!document.querySelector('[data-favorite-tab-id=two]')"),'Reveal opens the owning group and retains the shortcut');
    assert(await run("JSON.stringify(JSON.parse(localStorage.getItem('user_apps')).map(t=>({id:t.id,sessionId:t.sessionId,favorite:t.favorite,tabFavorite:t.tabFavorite})))===JSON.stringify(window.beforeReveal)"),'Reveal preserves groups and favorite flags');
    await shot(`favorites-reveal-${width}-${appearance}-group`);
    const bounds=await run("document.querySelector('[data-favorite-tab-id=two]').getBoundingClientRect().toJSON()");
    main.webContents.sendInputEvent({type:'mouseMove',x:Math.round(bounds.x+40),y:Math.round(bounds.y+15)});await wait(250);
    assert.deepEqual(await run("document.querySelector('[data-favorite-tab-id=two]').getBoundingClientRect().toJSON()"),bounds,'Hover retains row bounds');
    await shot(`favorites-list-${width}-${appearance}-hover`);
    for(let attempt=0;attempt<5;attempt++) {
      require('electron').app.focus({steal:true});main.focus();main.webContents.focus();await wait(100);
      main.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});main.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});await wait(150);
      await run("document.querySelector('[data-favorite-tab-id=two]').focus();undefined");await wait(80);
      if(await run("document.querySelector('[data-favorite-tab-id=two]').matches(':focus-visible')"))break;
    }
    assert(await run("document.querySelector('[data-favorite-tab-id=two]').matches(':focus-visible')"));
    assert.equal(await run("getComputedStyle(document.querySelector('[data-favorite-tab-id=two]')).outlineStyle"),'solid','Keyboard focus survives global production styles');
    await shot(`favorites-list-${width}-${appearance}-focus`);
    await run("document.querySelector('[data-favorite-tab-id=two]').click();undefined");
    await until("document.querySelector('.horizontal-tab.active .horizontal-tab-select')?.id==='page-tab-two'");
    assert.equal(await run("JSON.parse(localStorage.getItem('user_apps')).length"),4,'No duplicate tabs');
    if(width===1160){
      await run("document.querySelector('.favorites-column-divider').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));undefined");
      assert.equal(await run("localStorage.getItem('kudiumbrowser-favorites-width')"),'186','Keyboard resize saved');
    }
    // Changing layout retains the actual search input and draft.
    await wait(250);require('electron').app.focus({steal:true});main.focus();main.webContents.focus();await wait(100);
    assert.equal(await run("getComputedStyle(document.querySelector('.space-search-trigger')).webkitAppRegion"),'no-drag','Nested search button remains clickable');
    assert.equal(await run("getComputedStyle(document.querySelector('.space-title-search')).webkitAppRegion"),'no-drag','Entire labeled search area remains clickable');
    await run("document.querySelector('.space-title-name').click();undefined");
    await until("!!document.querySelector('.space-group-search input')");
    assert(await run("[...document.querySelectorAll('.space-group-search input,.space-group-search button')].every(e=>getComputedStyle(e).webkitAppRegion==='no-drag')"),'Nested search editor controls remain interactive');
    await run("window.favoriteSearchInput=document.querySelector('.space-group-search input');const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;setter.call(window.favoriteSearchInput,'design');window.favoriteSearchInput.dispatchEvent(new Event('input',{bubbles:true}));undefined");
    if(width===1160)assert(await run("document.querySelector('.space-heading').getBoundingClientRect().top===document.querySelector('.favorites-list-heading').getBoundingClientRect().top"),'Search editing retains aligned headers');
    await shot(`favorites-list-${width}-${appearance}-search`);
    await choose('Icons');
    assert(await run("window.favoriteSearchInput===document.querySelector('.space-group-search input')&&window.favoriteSearchInput.value==='design'"),'Search input and draft retained');
    await choose('List');main.reload();
    await until("document.querySelector('.favorites-space-layout')?.dataset.layout==='list'");
    if(width===1160)assert.equal(await run("document.querySelector('.favorites-space-layout').style.getPropertyValue('--favorites-width')"),'186px');
    await shot(`favorites-list-${width}-${appearance}-restored`);
    await run("document.querySelector('[data-favorite-tab-id=two]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}));undefined");await wait(80);
    const removeMenu=nativeMenu(),remove=removeMenu.items.find(item=>item.label==='Remove tab from Favorites');
    assert(remove?.enabled);remove.click();removeMenu.closePopup(main);
    await until("!document.querySelector('[data-favorite-tab-id=two]')");
    const favoriteArea=await run("document.querySelector('.favorites-column').getBoundingClientRect().toJSON()");
    main.webContents.sendInputEvent({type:'mouseMove',x:Math.round(favoriteArea.x+20),y:Math.round(favoriteArea.y+45)});await wait(80);
    await run("window.favoriteTransfer=new DataTransfer();window.favoriteDragSource=document.querySelector('#page-tab-two').closest('.horizontal-tab');window.favoriteDragSource.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:window.favoriteTransfer}));undefined");
    await until("!!document.querySelector('.tab-drag-preview')");
    assert.equal(await run("document.querySelector('.session-drop-zone').textContent.trim()"),'Drop here to open in a new group','New group has its own action label');
    await run("document.querySelector('.favorites-column').dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:window.favoriteTransfer}));undefined");
    await until("document.querySelector('.session-drop-zone')?.textContent.trim()==='Drop to add to Favorites'");
    assert.equal(await run("getComputedStyle(document.querySelector('.session-drop-zone')).pointerEvents"),'none','Feedback cannot intercept the actual drop');
    await run("document.querySelector('.workspace-sidebar').dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:window.favoriteTransfer}));undefined");
    await until("document.querySelector('.session-drop-zone')?.textContent.trim()==='Drop here to open in a new group'");
    await run("document.querySelector('.favorites-column').dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:window.favoriteTransfer}));undefined");
    await until("document.querySelector('.session-drop-zone')?.textContent.trim()==='Drop to add to Favorites'");
    await wait(150);
    await shot(`favorites-list-${width}-${appearance}-drop-feedback`);
    assert.equal(await run("document.querySelector('.session-drop-zone').textContent.trim()"),'Drop to add to Favorites','Capture retains the hovered destination');
    await run("document.querySelector('.favorites-column').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:window.favoriteTransfer}));window.favoriteDragSource.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:window.favoriteTransfer}));undefined");
    await until("!!document.querySelector('[data-favorite-tab-id=two]')&&!document.querySelector('.tab-drag-preview')");
    assert.equal(await run("JSON.parse(localStorage.getItem('user_apps')).find(tab=>tab.id==='two').sessionId"),'studio','Drop into blank column preserves group');
    require('electron').app.focus({steal:true});main.focus();main.webContents.focus();await wait(150);
    await run("window.beforeRemove=JSON.parse(localStorage.getItem('user_apps'));document.querySelector('[data-favorite-tab-id=two]').closest('.favorite-row').querySelector('.favorite-remove').focus();undefined");
    await until("document.querySelector('[data-favorite-tab-id=two]').closest('.favorite-row').matches(':focus-within')");
    await until("getComputedStyle(document.querySelector('[data-favorite-tab-id=two]').closest('.favorite-row').querySelector('.favorite-remove')).opacity==='1'");
    const removeBounds=await run("document.querySelector('[data-favorite-tab-id=two]').getBoundingClientRect().toJSON()");
    assert.equal(await run("getComputedStyle(document.querySelector('[data-favorite-tab-id=two]').closest('.favorite-row').querySelector('.favorite-remove')).opacity"),'1','Minus is visible on keyboard focus');
    assert.deepEqual(await run("document.querySelector('[data-favorite-tab-id=two]').getBoundingClientRect().toJSON()"),removeBounds,'Remove action does not resize the row');
    await shot(`favorites-remove-${width}-${appearance}-focus`);
    await run("document.querySelector('[data-favorite-tab-id=two]').closest('.favorite-row').querySelector('.favorite-remove').click();undefined");
    await until("!document.querySelector('[data-favorite-tab-id=two]')");
    assert(await run("JSON.parse(localStorage.getItem('user_apps')).length===4&&JSON.parse(localStorage.getItem('user_apps')).find(t=>t.id==='two').sessionId==='studio'&&!!document.querySelector('#page-tab-two')"),'Minus removes only the shortcut, preserving the open tab');
    await run("document.querySelector('[data-favorite-key=\"group:reading\"] .favorite-remove').click();undefined");
    await until("!document.querySelector('.favorites-grid [data-favorite-key=\"group:reading\"]')");
    assert(await run("JSON.parse(localStorage.getItem('user_apps')).filter(t=>t.sessionId==='reading').length===2&&JSON.parse(localStorage.getItem('user_apps')).every(t=>!t.archived)&&!!document.querySelector('[data-favorite-tab-id=one]')"),'Minus removes the group shortcut without deleting the group or other favorites');
  }
  const both=tabs.map(tab=>tab.id==='three'?{...tab,tabFavorite:true}:tab);
  if(process.argv.includes('--favorite-reveal-only')){
    await run(`localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});localStorage.setItem('kudiumbrowser-active-space','default');localStorage.setItem('kudiumbrowser-favorites-layout','list');localStorage.setItem('kudiumbrowser-sidebar-width','440');undefined`);
    await run("window.electron.browser.preferences('update',{setupCompleted:true,hoverTabPreviews:false,tabDisplayMode:'horizontal',showSpaceSuggestions:false})");
    main.setSize(1160,800);main.show();main.focus();main.webContents.focus();
  }
  await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(both))});undefined`);main.reload();
  await until("!!document.querySelector('[data-favorite-tab-id=three]')");
  require('electron').app.focus({steal:true});main.focus();main.webContents.focus();await wait(150);
  const groupRevealPoint=await run("(()=>{const r=document.querySelector('[data-favorite-tab-id=three]').closest('.favorite-row').querySelector('.favorite-reveal').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()");
  main.webContents.sendInputEvent({type:'mouseMove',x:Math.round(groupRevealPoint.x),y:Math.round(groupRevealPoint.y)});await wait(150);
  await run("document.querySelector('[data-favorite-tab-id=three]').closest('.favorite-row').querySelector('.favorite-reveal').click();undefined");
  await until("document.activeElement?.matches('.favorites-grid [data-sidebar-group-id=reading]')&&!!document.querySelector('#page-tab-three[aria-selected=true]')");
  assert(await run("!!document.querySelector('[data-favorite-tab-id=three]')&&JSON.parse(localStorage.getItem('user_apps')).find(t=>t.id==='three').favorite"),'Reveal focuses the owning favorite group and preserves both shortcuts');
  await wait(300);
  await shot('favorites-reveal-favorite-group');
  const foreign=tabs.map(tab=>tab.id==='two'?{...tab,spaceId:'other',sessionId:'foreign',folderId:'collection',groupDisplay:'stack'}:tab);
  const foreignSpaces=[...spaces,{id:'other',name:'Other',color:'iris',selectedAppId:'two',folders:[{id:'collection',name:'Other collection'}]}];
  await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(foreign))});localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(foreignSpaces))});localStorage.setItem('kudiumbrowser-active-space','default');localStorage.setItem('kudiumbrowser-collapsed-folders','["collection"]');undefined`);main.reload();
  await until("!!document.querySelector('[data-favorite-tab-id=two]')");
  require('electron').app.focus({steal:true});main.focus();main.webContents.focus();await wait(150);
  const foreignRevealPoint=await run("(()=>{const r=document.querySelector('[data-favorite-tab-id=two]').closest('.favorite-row').querySelector('.favorite-reveal').getBoundingClientRect();return{x:r.left+r.width/2,y:r.top+r.height/2}})()");
  main.webContents.sendInputEvent({type:'mouseMove',x:Math.round(foreignRevealPoint.x),y:Math.round(foreignRevealPoint.y)});await wait(150);
  await run("document.querySelector('[data-favorite-tab-id=two]').closest('.favorite-row').querySelector('.favorite-reveal').click();undefined");
  await until("document.activeElement?.matches('.sidebar-group-tab-select[data-sidebar-tab-id=two]')&&document.querySelector('.space-search-trigger')?.getAttribute('aria-label')==='Search Other'");
  assert(await run("document.querySelector('.folder-heading')?.getAttribute('aria-expanded')==='true'&&!!document.querySelector('[data-favorite-tab-id=two]')"),'Reveal switches to the owning space and expands its collapsed collection');
  await wait(300);
  await shot('favorites-reveal-other-space');
  if(process.argv.includes('--favorite-reveal-only')){console.log('PASS Favorites reveal: focused favorite owning group and another space with collapsed collection. '+out);return;}
  await run(`localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});localStorage.setItem('kudiumbrowser-active-space','default');undefined`);
  const crowded=[...tabs,...Array.from({length:12},(_,i)=>({...tabs[0],id:'extra-'+i,sessionId:'extra-group-'+i,sessionName:'Reference '+(i+1),customName:'Saved reference '+(i+1)}))];
  await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(crowded))});localStorage.setItem('kudiumbrowser-sidebar-width','440');undefined`);
  main.reload();main.setSize(1160,480);
  await until("document.querySelectorAll('[data-favorite-tab-id]').length===14");
  await run("document.querySelector('.favorites-grid').scrollTop=120;undefined");
  assert(await run("document.querySelector('.favorites-grid').scrollTop>0&&document.querySelector('#space-group-list').scrollTop===0"),'Favorites scrolls independently');
  assert(await run("Math.abs(document.querySelector('.favorites-list-heading').getBoundingClientRect().top-document.querySelector('.favorites-column').getBoundingClientRect().top)<1"),'Favorites options remain visible while scrolling');
  await run("document.querySelector('#space-group-list').scrollTop=100;undefined");
  assert(await run("document.querySelector('#space-group-list').scrollTop>0&&document.querySelector('.favorites-grid').scrollTop===120"),'Current space scrolls independently');
  await shot('favorites-list-overflow');
  await run("document.querySelector('.favorites-grid').scrollTop=0;undefined");
  const api=require(path.join(runtimeDir,'electronBrowser.js'));
  await api.getGroupLocks().change('protect','studio');
  await until("document.querySelector('[data-favorite-tab-id=two]')?.getAttribute('aria-label')==='Locked group'");
  assert.equal(await run("document.querySelector('[data-favorite-tab-id=two] .favorite-tab-title').textContent"),'Locked group','List reveals no locked title');
  assert(await run("!document.querySelector('[data-favorite-tab-id=two]').draggable&&!document.querySelector('[data-favorite-tab-id=two]').closest('.favorite-row').querySelector('.favorite-remove,.favorite-reveal')"),'Locked favorites keep their protections');
  await shot('favorites-list-locked');
  await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs.map(tab=>({...tab,favorite:false,tabFavorite:false}))))});undefined`);
  main.reload();await until("!!document.querySelector('.favorites-list-heading')&&document.querySelector('.favorites-grid').hidden");
  await shot('favorites-list-empty');
  console.log('PASS Favorites list: lazy native menu, exact tab selection, group favorites, saved layout/keyboard divider, retained search input, responsive columns/stacking; production light/dark normal/hover/focus, four layouts. '+out);
};
