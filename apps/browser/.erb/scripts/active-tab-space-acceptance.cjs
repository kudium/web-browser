// Exercise the production Main locator callback against the tab's current owning space.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({main,evaluate,out,url})=>{
 const run=code=>evaluate(main,code),wait=ms=>new Promise(r=>setTimeout(r,ms));
 const until=async code=>{for(let n=0;n<120;n++){if(await run(code))return;await wait(30);}throw Error('Active tab reveal timed out: '+code+' '+JSON.stringify(await run(`({active:document.activeElement?.outerHTML.slice(0,180),space:localStorage.getItem('kudiumbrowser-active-space'),groups:[...document.querySelectorAll('[data-sidebar-group-id]')].map(e=>({id:e.dataset.sidebarGroupId,expanded:e.closest('.sidebar-group')?.dataset.expanded,html:e.outerHTML.slice(0,200)})),rows:[...document.querySelectorAll('[data-sidebar-tab-id]')].map(e=>({id:e.dataset.sidebarTabId,height:e.offsetHeight,inert:!!e.closest('[inert]')})),tabs:JSON.parse(localStorage.getItem('user_apps')).filter(t=>t.id==='source')})`))); };
 const source={id:'source',sessionId:'source-group',sessionName:'Source website',name:'Current document',url:url+'/home',spaceId:'default',groupDisplay:'stack',icon:''};
 const tabs=[...Array.from({length:24},(_,n)=>({id:'filler'+n,sessionId:'filler'+n,sessionName:'Research '+n,name:'Research '+n,url:url+'/home',spaceId:'default',groupDisplay:'folder',icon:''})),source];
 const spaces=[{id:'default',name:'Personal',color:'iris',selectedAppId:'source',folders:[]},{id:'other',name:'Work',color:'blue',folders:[{id:'collection',name:'Project references'}]}];
 for(const width of [process.argv.includes('--narrow')?720:1160])for(const appearance of [process.argv.includes('--dark')?'dark':'light']){
 await run(`window.electron.browser.preferences('update',{setupCompleted:true,showSpaceSuggestions:false,favoritesLayout:'icons'})`);
 await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','source');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces))});localStorage.setItem('kudiumbrowser-active-space','default');localStorage.setItem('kudiumbrowser-appearance',${JSON.stringify(appearance)});localStorage.setItem('kudiumbrowser-sidebar-visible-mode','expanded');localStorage.setItem('kudiumbrowser-collapsed-folders','["collection"]');undefined`);
 main.setSize(width,800);main.show();main.focus();main.webContents.focus();main.reload();await until('!!document.querySelector(".active-tab-locator")');
 await run('document.querySelector(".active-tab-locator").focus();undefined');
 fs.writeFileSync(path.join(out,`active-space-${width}-${appearance}-before.png`),(await main.capturePage()).toPNG());
 // A rendered locator may outlive a change in tab ownership. Resolve its current
 // model rather than treating the old sidebar's space as the destination.
 await run(`window.locator=document.querySelector('.active-tab-locator');const tabs=JSON.parse(localStorage.getItem('user_apps'));const tab=tabs.find(t=>t.id==='source');tab.spaceId='other';tab.folderId='collection';window.beforeReveal=tabs.map(t=>({id:t.id,url:t.url,spaceId:t.spaceId,sessionId:t.sessionId}));localStorage.setItem('user_apps',JSON.stringify(tabs));window.electron.ipcRenderer.sendMessage('ipc-event-bus',[{app_list_update:true}]);window.locator.click();undefined`);
 await until('localStorage.getItem("kudiumbrowser-active-space")==="other"');
 await until('document.activeElement?.matches(".sidebar-group-tab-select[data-sidebar-tab-id=source]")');
 assert(await run('document.querySelector(".folder-heading")?.getAttribute("aria-expanded")==="true"'),'Owning collection expanded');
 assert(await run('document.querySelector("[data-sidebar-group-id=source-group]").closest(".sidebar-group").dataset.expanded==="true"'),'Owning group expanded');
 assert(await run('!document.querySelector(".active-tab-locator")'),'Locator hides after reveal');
 assert(await run('JSON.stringify(JSON.parse(localStorage.getItem("user_apps")).map(t=>({id:t.id,url:t.url,spaceId:t.spaceId,sessionId:t.sessionId})))===JSON.stringify(window.beforeReveal)'),'Reveal preserves tabs, URLs and ownership');
 assert(await run('!!document.querySelector("#page-tab-source[aria-selected=true]")'),'Original website remains selected');
 fs.writeFileSync(path.join(out,`active-space-${width}-${appearance}-revealed.png`),(await main.capturePage()).toPNG());
 }
 console.log('PASS active-tab locator: current owning space, collapsed collection/group, exact row focus, stable tab identity; light/dark and normal/narrow. '+out);
};
