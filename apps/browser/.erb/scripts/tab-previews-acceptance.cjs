const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {webContents}=require('electron');
module.exports=async({main,evaluate,out,url,create})=>{
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const until=async(expression,owner=main)=>{for(let i=0;i<120;i++){if(await evaluate(owner,expression))return;await wait(50);}console.error('Preview fixture state',await evaluate(owner,`({url:location.href,text:document.body.innerText.slice(0,1800),tabs:[...document.querySelectorAll('[role="tab"]')].map(tab=>tab.textContent)})`));fs.writeFileSync(path.join(out,'preview-tabs-failure.png'),(await owner.capturePage()).toPNG());throw new Error('Tab previews timed out: '+expression);};
  const tabs=[
    {id:'preview-a',name:'Atlas reference',url:url+'/favorite-theme?color=568fe0'},
    {id:'preview-b',name:'Pinned preview',url:url+'/favorite-theme?color=b77952',tabPinned:true},
    {id:'preview-sleeping',name:'Unopened website',url:url+'/favorite-theme?color=697da8'},
    {id:'preview-emoji',name:'Custom emoji',url:url+'/favorite-theme?color=789456',customIconEmoji:'🌿'},
    {id:'preview-image',name:'Custom favicon',url:url+'/favorite-theme?color=987654',tabPinned:true,customIconImage:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='},
  ].map(tab=>({...tab,sessionId:'preview-group',sessionName:'Atlas Studio',icon:'',spaceId:'default'}));
  await evaluate(main,`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','preview-a');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify([{id:'default',name:'Personal',color:'iris',folders:[],selectedAppId:'preview-a'}]))});undefined`);
  await main.reload();await until(`!!document.getElementById('page-tab-preview-a')`);
  const nativeFor=id=>webContents.getAllWebContents().find(contents=>!contents.isDestroyed()&&contents.getURL()===tabs.find(tab=>tab.id===id).url);
  await until(`document.getElementById('page-tab-preview-a').getAttribute('aria-selected')==='true'`);
  for(let i=0;i<120&&!nativeFor('preview-a');i++)await wait(50);
  const first=nativeFor('preview-a');assert(first,'Native source page loads');
  const captures=[];
  const instrument=contents=>{
    const original=contents.capturePage.bind(contents);
    contents.capturePage=(rect,options)=>{captures.push({id:contents.id,rect,options,started:Date.now()});return original(rect,options);};
  };
  instrument(first);await wait(900);
  assert(!await evaluate(main,`!!document.querySelector('.browser-chrome[data-tab-previews]')`),'Horizontal previews default off while the shared recent-tab cache remains available');
  fs.writeFileSync(path.join(out,'preview-tabs-standard.png'),(await main.capturePage()).toPNG());
  const settings=await create('settings',940,800);
  await until(`!![...document.querySelectorAll('[role="tab"]')].find(tab=>tab.textContent.trim().startsWith('Appearance'))`,settings);
  await evaluate(settings,`[...document.querySelectorAll('[role="tab"]')].find(tab=>tab.textContent.trim().startsWith('Appearance')).dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}));undefined`);
  await until(`!!document.querySelector('[role="switch"][aria-label="Preview tabs"]:not([disabled])')`,settings);
  assert.equal(await evaluate(settings,`document.querySelector('[aria-label="Preview tabs"][role="switch"]').getAttribute('aria-checked')`),'false');
  await evaluate(settings,`document.querySelector('[aria-label="Preview tabs"][role="switch"]').click();undefined`);
  await until(`!!document.querySelector('.browser-chrome[data-tab-previews]')`);
  await until(`!!document.getElementById('page-tab-preview-a').querySelector('[data-captured="true"] img')`);
  fs.writeFileSync(path.join(out,'preview-tabs-preference.png'),(await settings.capturePage()).toPNG());
  settings.hide();main.show();main.focus();
  const firstImage=await evaluate(main,`document.getElementById('page-tab-preview-a').querySelector('.horizontal-tab-preview img').src`);
  assert(firstImage.startsWith('data:image/jpeg;base64,'));assert(firstImage.length<=65536);
  assert.equal(nativeFor('preview-sleeping'),undefined,'Preview mode never loads unopened tabs');
  await until(`!!document.getElementById('page-tab-preview-image').querySelector('.horizontal-tab-preview-placeholder img')`);
  const placeholders=await evaluate(main,`['preview-sleeping','preview-emoji','preview-image'].map(id=>{const root=document.getElementById('page-tab-'+id),placeholder=root.querySelector('.horizontal-tab-preview-placeholder'),icon=placeholder.querySelector('.app-icon'),p=placeholder.getBoundingClientRect(),i=icon.getBoundingClientRect(),mark=icon.querySelector('.app-icon-fallback-mark,img');return {id,width:i.width,height:i.height,centerX:Math.abs(i.left+i.width/2-p.left-p.width/2),centerY:Math.abs(i.top+i.height/2-p.top-p.height/2),mark:mark?{width:mark.getBoundingClientRect().width,height:mark.getBoundingClientRect().height}:null}})`);
  assert(placeholders.every(icon=>icon.width===40&&icon.height===40&&icon.centerX<1&&icon.centerY<1&&(!icon.mark||(icon.mark.width===32&&icon.mark.height===32))),'Fallback, emoji and pinned favicon placeholders remain square and centered: '+JSON.stringify(placeholders));
  await first.executeJavaScript(`document.body.innerHTML='<h1 style="background:#eb4b4b;padding:50px">Last visible state</h1>';undefined`);
  await wait(5100);
  const switched=Date.now();
  await evaluate(main,`document.getElementById('page-tab-preview-b').click();undefined`);
  await until(`document.getElementById('page-tab-preview-b').getAttribute('aria-selected')==='true'`);
  const switchMs=Date.now()-switched;
  for(let i=0;i<120&&!nativeFor('preview-b');i++)await wait(50);
  const second=nativeFor('preview-b');assert(second);instrument(second);
  await until(`!!document.getElementById('page-tab-preview-b').querySelector('[data-captured="true"] img')`);
  await until(`document.getElementById('page-tab-preview-a').querySelector('.horizontal-tab-preview img')?.src!==${JSON.stringify(firstImage)}`);
  await evaluate(main,`document.getElementById('page-tab-preview-a').click();undefined`);
  await evaluate(main,`window.electron.browser.command({id:'preview-b',action:'unload-tab'});undefined`);
  await until(`document.getElementById('page-tab-preview-b').title.includes('Sleeping tab')`);
  assert(second.isDestroyed(),'Unloading destroys the native page');
  assert(await evaluate(main,`!!document.getElementById('page-tab-preview-b').querySelector('[data-captured="true"] img')`),'Sleeping tabs keep their last preview');
  const count=captures.length;await wait(700);assert.equal(captures.length,count,'Sleeping pages are not recaptured');
  for(const [width,placement,overflowMode] of [[1160,'sidebar','dropdown'],[640,'sidebar','dropdown'],[640,'header','dropdown'],[1160,'header','dropdown'],[1160,'sidebar','scroll'],[640,'sidebar','scroll']]) {
    main.setContentSize(width,800);await wait(300);
    await evaluate(main,`window.electron.browser.preferences('update',{tabOverflowMode:${JSON.stringify(overflowMode)},addressBarPlacement:${JSON.stringify(placement)}});undefined`);await wait(150);
    const metrics=await evaluate(main,`(()=>{const chrome=document.querySelector('.browser-chrome'),c=chrome.getBoundingClientRect(),cards=[...document.querySelectorAll('.horizontal-tab')],tools=document.querySelector('[role="group"][aria-label="Browser tools"]'),address=document.querySelector('.browser-address-header')?.getBoundingClientRect(),strip=document.querySelector('.pane-tab-strips').getBoundingClientRect(),toggle=document.querySelector('.sidebar-header-control').getBoundingClientRect(),drag=document.querySelector('.browser-window-drag-handle').getBoundingClientRect();return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth+1,chrome:{top:c.top,bottom:c.bottom,height:c.height},strip:{width:strip.width,top:strip.top,bottom:strip.bottom},chromeWidth:c.width,address:address?{top:address.top,bottom:address.bottom}:null,addressInputWidth:document.querySelector('.browser-address-header .location-label')?.getBoundingClientRect().width,extraAddressRow:!!document.querySelector('.browser-chrome + .browser-address-header'),toggleTop:toggle.top,dragWidth:drag.width,tools:tools?{top:tools.getBoundingClientRect().top,bottom:tools.getBoundingClientRect().bottom}:null,cards:cards.map(card=>({height:card.getBoundingClientRect().height,width:card.getBoundingClientRect().width,label:card.querySelector('.horizontal-tab-title')?.getBoundingClientRect().height,close:getComputedStyle(card.querySelector('.horizontal-tab-close')).display})),headerImageWidth:document.querySelector('.horizontal-tab-preview img')?.naturalWidth}})()`);
    assert(!metrics.overflow,'Preview layout stays within the window: '+JSON.stringify(metrics));
    assert(metrics.cards.every(card=>card.height>=90&&card.height<=104&&card.width>=140&&card.label<=20&&card.close!=='none'),'Pinned and regular previews retain readable labels/actions: '+JSON.stringify(metrics));
    assert(Math.abs(metrics.strip.width-metrics.chromeWidth)<1,'Previews use the full header width: '+JSON.stringify(metrics));
    assert(metrics.toggleTop>=metrics.strip.bottom&&(!metrics.tools||metrics.tools.top>=metrics.strip.bottom),'Toolbar controls occupy their own row below the previews: '+JSON.stringify(metrics));
    if(placement==='header'){assert(metrics.addressInputWidth>=60,'Address text retains usable space: '+JSON.stringify(metrics));assert(!metrics.extraAddressRow&&metrics.address&&metrics.address.top>=metrics.strip.bottom&&metrics.address.bottom<=metrics.chrome.bottom+1,'Address bar shares the second row: '+JSON.stringify(metrics));}
    assert(metrics.dragWidth>=16,'The window retains a drag target');
    assert(!metrics.tools||metrics.tools.bottom<=metrics.chrome.bottom+1,'Browser tools stay inside the header: '+JSON.stringify(metrics));
    assert(metrics.headerImageWidth<=320,'Stored previews have bounded resolution');
    fs.writeFileSync(path.join(out,'preview-tabs-'+width+'-'+placement+'-'+overflowMode+'.png'),(await main.capturePage()).toPNG());
  }
  main.setContentSize(1160,800);
  await evaluate(main,`document.querySelector('.sidebar-header-toggle').click();undefined`);
  await until(`document.querySelector('.workspace').classList.contains('hidden-sidebar')`);
  for(const placement of ['header','sidebar']) {
    await evaluate(main,`window.electron.browser.preferences('update',{addressBarPlacement:${JSON.stringify(placement)}});undefined`);await wait(150);
    const hidden=await evaluate(main,`(()=>{const chrome=document.querySelector('.browser-chrome'),c=chrome.getBoundingClientRect(),toggle=document.querySelector('.sidebar-header-control').getBoundingClientRect(),strip=document.querySelector('.session-tab-strip').getBoundingClientRect();return {padding:parseFloat(getComputedStyle(chrome).paddingLeft),toggleInset:toggle.left-c.left,previewInset:strip.left-c.left,extraAddressRow:!!document.querySelector('.browser-chrome + .browser-address-header')}})()`);
    assert(hidden.padding===0&&hidden.toggleInset<12&&!hidden.extraAddressRow,'Hidden sidebar keeps the toolbar aligned with the webpage: '+JSON.stringify(hidden));
    if(process.platform==='darwin')assert(hidden.previewInset>=82,'Preview cards leave room for macOS window controls');
    fs.writeFileSync(path.join(out,'preview-tabs-hidden-'+placement+'.png'),(await main.capturePage()).toPNG());
  }
  await evaluate(main,`document.querySelector('.sidebar-header-toggle').click();undefined`);
  await until(`!document.querySelector('.workspace').classList.contains('hidden-sidebar')`);
  await evaluate(main,`window.electron.browser.preferences('update',{horizontalTabPreviews:false,tabOverflowMode:'scroll',addressBarPlacement:'sidebar'});undefined`);
  await until(`!document.querySelector('.horizontal-tab-preview')`);
  await wait(800);
  assert.equal(nativeFor('preview-sleeping'),undefined,'Turning horizontal previews off never wakes an unopened page for the shared cache');
  await main.reload();await until(`!!document.getElementById('page-tab-preview-a')`);
  assert(!await evaluate(main,`!!document.querySelector('.browser-chrome[data-tab-previews]')`),'Preference remains off after reload');
  assert(captures.every(c=>c.options?.stayHidden===true&&c.options?.stayAwake===false&&c.rect.width<=2048&&c.rect.height<=1152));
  fs.writeFileSync(path.join(out,'preview-tabs-results.json'),JSON.stringify({electron:process.versions.electron,switchMs,captures:captures.length,placeholders,checks:['actual Appearance switch','horizontal preference off with shared cache available','cached page content','refresh on leave','sleeping retention without wake','pinned controls','square centered globe, emoji and pinned favicon placeholders','desktop and narrow bounds','disable and preference persistence']},null,2));
  console.log('PASS Preview tabs: actual Preferences toggle, bounded cached capture, last state, sleeping tabs, pinned cards, responsive header, disabling and reload. Switch fixture: '+switchMs+' ms. Evidence: '+out);
};
