/* Run with Electron, with ELECTRON_RUN_AS_NODE unset. All profiles are disposable. */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const {app,session,WebContentsView} = require('electron');
const root = path.resolve(__dirname,'../..');
const ts = require(path.join(root,'node_modules/typescript'));
require.extensions['.ts'] = (module,file) => module._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,file);
const profile = fs.mkdtempSync(path.join(os.tmpdir(),'kudium-tab-session-transfer-'));
app.setPath('userData',profile);
app.on('window-all-closed',()=>{});
process.on('uncaughtException',error=>{console.error(error);app.exit(1);});
process.on('unhandledRejection',error=>{console.error(error);app.exit(1);});
const timer=setTimeout(()=>{console.error('Tab session regression timed out');app.exit(1);},30000);
const views=new Set();
const probe=async (target,script,origin='https://app.example.com')=>{
  const view=new WebContentsView({webPreferences:{session:target,sandbox:true,contextIsolation:true,nodeIntegration:false}});
  views.add(view);
  const contents=view.webContents;
  try {
    await contents.loadURL('data:text/html,<meta http-equiv="Content-Security-Policy" content="default-src \'none\'">',{baseURLForDataURL:origin+'/'});
    return await contents.executeJavaScript(script);
  } finally {if(!contents.isDestroyed()) contents.close();views.delete(view);}
};
app.whenReady().then(async()=>{
  const {copyTabSiteSession}=require(path.join(root,'src/main/tabSessionTransfer.ts'));
  const fresh=()=>session.fromPartition('transfer-test-'+crypto.randomUUID());
  const source=fresh(),destination=fresh();
  let requests=0;
  for(const target of [source,destination]) target.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_details,callback)=>{requests++;callback({cancel:true});});
  await source.cookies.set({url:'https://example.com/account',domain:'.example.com',path:'/account',name:'login',value:'fictional-source',secure:true,httpOnly:true,sameSite:'strict'});
  await source.cookies.set({url:'https://unrelated.test/',name:'private',value:'unrelated'});
  await probe(source,`(async()=>{
    localStorage.setItem('login','fictional-local');
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('login-db',2);r.onupgradeneeded=()=>{const s=r.result.createObjectStore('accounts',{keyPath:'id',autoIncrement:true});s.createIndex('email','email',{unique:true});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    await new Promise((resolve,reject)=>{const tx=db.transaction('accounts','readwrite');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.objectStore('accounts').put({id:7,email:'fictional@example.test',date:new Date('2026-01-01'),bytes:new Uint8Array([1,2,3]),blob:new Blob(['fictional-blob'],{type:'text/plain'}),file:new File(['fictional-file'],'fixture.txt',{type:'text/plain',lastModified:123}),negativeZero:-0,map:new Map([['key',9]])});});
    db.close();return true;
  })()`);
  const started=performance.now();
  assert.equal(await copyTabSiteSession(source,destination,'https://app.example.com/account/home'),'copied');
  console.log('Native site transfer duration: '+Math.round(performance.now()-started)+' ms');
  const cookies=await destination.cookies.get({});
  assert.equal(cookies.length,1);assert.equal(cookies[0].value,'fictional-source');
  assert.equal(cookies[0].domain,'.example.com');assert.equal(cookies[0].path,'/account');assert.equal(cookies[0].httpOnly,true);assert.equal(cookies[0].sameSite,'strict');
  const state=await probe(destination,`(async()=>{
    const db=await new Promise(resolve=>{const r=indexedDB.open('login-db');r.onsuccess=()=>resolve(r.result);});
    const store=db.transaction('accounts').objectStore('accounts');
    const index=store.index('email');const schema={version:db.version,keyPath:store.keyPath,autoIncrement:store.autoIncrement,indexUnique:index.unique};
    const value=await new Promise(resolve=>{const r=store.get(7);r.onsuccess=()=>resolve(r.result);});db.close();
    return JSON.stringify({local:localStorage.getItem('login'),schema,date:value.date.toISOString(),bytes:[...value.bytes],blob:await value.blob.text(),file:[value.file.name,value.file.type,value.file.lastModified,await value.file.text()],negativeZero:Object.is(value.negativeZero,-0),map:value.map.get('key')});
  })()`);
  assert.deepEqual(JSON.parse(state),{local:'fictional-local',schema:{version:2,keyPath:'id',autoIncrement:true,indexUnique:true},date:'2026-01-01T00:00:00.000Z',bytes:[1,2,3],blob:'fictional-blob',file:['fixture.txt','text/plain',123,'fictional-file'],negativeZero:true,map:9});
  assert.equal((await source.cookies.get({})).length,2);
  assert.equal(await probe(destination,'localStorage.length','https://unrelated.test'),0);
  assert.equal(requests,0);
  console.log('PASS native cookies, local storage and IndexedDB transfer: security attributes, schema, structured values, origin isolation and zero website requests');
  for(const kind of ['cookie','local','indexedDB']) {
    const existing=fresh();
    if(kind==='cookie') await existing.cookies.set({url:'https://example.com/',domain:'.example.com',name:'existing',value:'fictional-destination'});
    if(kind==='local') await probe(existing,`localStorage.setItem('existing','fictional-destination')`);
    if(kind==='indexedDB') await probe(existing,`new Promise(resolve=>{const r=indexedDB.open('existing-db');r.onsuccess=()=>{r.result.close();resolve(true);};})`);
    assert.equal(await copyTabSiteSession(source,existing,'https://app.example.com/account/home'),'existing');
    assert.equal((await existing.cookies.get({})).some(c=>c.name==='login'),false);
    assert.equal(await probe(existing,`localStorage.getItem('login')`),null);
  }
  console.log('PASS existing cookie, local-storage and IndexedDB sessions are preserved');
  const replace=(from,to,current=()=>true)=>copyTabSiteSession(from,to,'https://app.example.com/account/home',current,undefined,true);
  const signedIn=async()=>{
    const target=fresh();
    await target.cookies.set({url:'https://example.com/',domain:'.example.com',name:'old',value:'fictional-old',secure:true,httpOnly:true});
    await target.cookies.set({url:'https://unrelated.test/',name:'keep',value:'fictional-keep'});
    await probe(target,`new Promise(resolve=>{localStorage.setItem('old','fictional-old');const r=indexedDB.open('old-db',3);r.onupgradeneeded=()=>r.result.createObjectStore('s').put('fictional-old','k');r.onsuccess=()=>{r.result.close();resolve(true);};})`);
    await probe(target,`localStorage.setItem('keep','fictional-keep')`,'https://unrelated.test');
    return target;
  };
  const inspect=async target=>({
    cookies:(await target.cookies.get({})).map(c=>c.name).sort(),
    local:await probe(target,`JSON.stringify(Object.keys(localStorage))`),
    databases:await probe(target,`indexedDB.databases().then(d=>d.map(x=>x.name+':'+x.version).sort().join())`),
    unrelated:await probe(target,`localStorage.getItem('keep')`,'https://unrelated.test'),
  });
  const original={cookies:['keep','old'],local:'["old"]',databases:'old-db:3',unrelated:'fictional-keep'};
  const replaced={cookies:['keep','login'],local:'["login"]',databases:'login-db:2',unrelated:'fictional-keep'};
  const overwritten=await signedIn();
  assert.deepEqual(await inspect(overwritten),original);
  assert.equal(await replace(source,overwritten),'copied');
  assert.deepEqual(await inspect(overwritten),replaced);
  assert.equal((await source.cookies.get({})).length,2);
  console.log('PASS explicit replacement swaps only this site and leaves the source and other sites alone');
  for(const broken of ['write','stale','clear']) {
    const target=await signedIn();
    const set=target.cookies.set.bind(target.cookies),clear=target.clearStorageData.bind(target);
    let checks=0;
    if(broken==='write') target.cookies.set=details=>details.name==='login'?Promise.reject(new Error('fictional-secret-value')):set(details);
    if(broken==='clear') {let failed=false;target.clearStorageData=options=>{if(failed)return clear(options);failed=true;return clear(options).then(()=>{throw new Error('fictional-secret-value');});};}
    let removed=false;const remove=target.cookies.remove.bind(target.cookies);
    if(broken==='stale') target.cookies.remove=(...args)=>{removed=true;return remove(...args);};
    await assert.rejects(replace(source,target,()=>!removed),error=>!error.message.includes('fictional-secret'));
    target.cookies.set=set;target.clearStorageData=clear;target.cookies.remove=remove;
    assert.deepEqual(await inspect(target),original,broken);
    assert.equal(await probe(target,`new Promise(resolve=>{const r=indexedDB.open('old-db');r.onsuccess=()=>{const g=r.result.transaction('s').objectStore('s').get('k');g.onsuccess=()=>{r.result.close();resolve(g.result);};};})`),'fictional-old');
  }
  console.log('PASS failed replacements restore the previous cookies, local storage and databases');
  const busy=await signedIn();
  busy.protocol.handle('https',()=>new Response('<title>Open destination tab</title>'));
  const openTab=new WebContentsView({webPreferences:{session:busy,sandbox:true,contextIsolation:true,nodeIntegration:false}});
  views.add(openTab);
  await openTab.webContents.loadURL('https://app.example.com/open');
  await openTab.webContents.executeJavaScript(`(()=>{const hold=()=>{const r=indexedDB.open('old-db',3);r.onupgradeneeded=()=>r.result.createObjectStore('s');r.onsuccess=()=>{window.db=r.result;r.result.onclose=()=>setTimeout(hold,100);};};hold();setInterval(()=>localStorage.setItem('old','again'),20);})();new Promise(r=>setTimeout(r,200))`);
  assert.equal(await replace(source,busy),'copied');
  assert.ok((await inspect(busy)).databases.includes('login-db:2'));
  assert.equal(await probe(busy,`localStorage.getItem('login')`),'fictional-local');
  const {reloadSitePages}=require(path.join(root,'src/main/tabSessionTransfer.ts'));
  const popup=new WebContentsView({webPreferences:{session:busy,sandbox:true,contextIsolation:true,nodeIntegration:false}});
  views.add(popup);
  await popup.webContents.loadURL('https://other.example.com/popup');
  let otherReloads=0;popup.webContents.on('did-start-loading',()=>otherReloads++);
  const refreshed=new Promise(resolve=>openTab.webContents.once('did-finish-load',resolve));
  reloadSitePages(busy,'https://app.example.com/account');
  await refreshed;
  assert.equal(otherReloads,0);
  popup.webContents.close();views.delete(popup);
  openTab.webContents.close();views.delete(openTab);
  console.log('PASS an open destination tab holding its database cannot block replacement');
  const simultaneous=fresh();
  assert.deepEqual(await Promise.all([copyTabSiteSession(source,simultaneous,'https://app.example.com/account/home'),copyTabSiteSession(source,simultaneous,'https://app.example.com/account/home')]),['copied','existing']);
  const cancelled=fresh();
  await assert.rejects(copyTabSiteSession(source,cancelled,'https://app.example.com/',()=>false),/changed/);
  assert.equal((await cancelled.cookies.get({})).length,0);
  assert.equal(await copyTabSiteSession(source,source,'https://app.example.com/'),'shared');
  assert.equal(await copyTabSiteSession(source,fresh(),'about:blank'),'empty');
  console.log('PASS serialized transfers, stale-request cancellation, shared profiles and internal pages');
  const failureSource=fresh(),failureTarget=fresh();
  await failureSource.cookies.set({url:'https://app.example.com/',name:'first',value:'fictional-one'});
  await failureSource.cookies.set({url:'https://app.example.com/',name:'second',value:'fictional-two'});
  const originalSet=failureTarget.cookies.set.bind(failureTarget.cookies);
  let writes=0;
  failureTarget.cookies.set=details=>++writes===2?Promise.reject(new Error('Fixture write failure')):originalSet(details);
  await assert.rejects(copyTabSiteSession(failureSource,failureTarget,'https://app.example.com/'),/sign-in cookies could not be saved/);
  failureTarget.cookies.set=originalSet;
  assert.equal((await failureTarget.cookies.get({})).length,0);
  assert.equal(await copyTabSiteSession(failureSource,failureTarget,'https://app.example.com/'),'copied');
  console.log('PASS failed cookie writes roll back and allow retry');
  for(const phase of ['source','destination']) {
    const brokenSource=fresh(),brokenTarget=fresh();
    const cookies=(phase==='source'?brokenSource:brokenTarget).cookies;
    const get=cookies.get.bind(cookies);
    cookies.get=()=>Promise.reject(new Error('Native failure with fictional-secret-value'));
    await assert.rejects(copyTabSiteSession(brokenSource,brokenTarget,'https://app.example.com/'),error=>
      error.message=== (phase==='source' ? 'The website’s sign-in cookies could not be read.' : 'The destination group’s sign-in cookies could not be checked.') && !error.message.includes('fictional-secret-value'));
    cookies.get=get;
    assert.equal((await brokenTarget.cookies.get({})).length,0);
  }
  console.log('PASS native failures identify the failing step without revealing cookie values');
  const unsupported=fresh(),untouched=fresh();
  await probe(unsupported,`(async()=>{
    const key=await crypto.subtle.generateKey({name:'AES-GCM',length:128},false,['encrypt']);
    const db=await new Promise(resolve=>{const r=indexedDB.open('protected-key');r.onupgradeneeded=()=>r.result.createObjectStore('keys');r.onsuccess=()=>resolve(r.result);});
    await new Promise(resolve=>{const tx=db.transaction('keys','readwrite');tx.objectStore('keys').put(key,'key');tx.oncomplete=resolve;});db.close();
  })()`);
  await assert.rejects(copyTabSiteSession(unsupported,untouched,'https://app.example.com/'),/cannot be transferred safely/);
  assert.equal(await probe(untouched,'indexedDB.databases().then(d=>d.length)'),0);
  const guarded=await signedIn();
  await assert.rejects(replace(unsupported,guarded),/cannot be transferred safely/);
  assert.deepEqual(await inspect(guarded),original);
  const oversized=fresh(),sizeTarget=fresh();
  await probe(oversized,`(async()=>{
    const db=await new Promise(resolve=>{const r=indexedDB.open('oversized');r.onupgradeneeded=()=>r.result.createObjectStore('records');r.onsuccess=()=>resolve(r.result);});
    await new Promise(resolve=>{const tx=db.transaction('records','readwrite');tx.objectStore('records').put(new Blob([new Uint8Array(9*1024*1024)]),'large');tx.oncomplete=resolve;});db.close();
  })()`);
  await assert.rejects(copyTabSiteSession(oversized,sizeTarget,'https://app.example.com/'),/too much storage/);
  assert.equal(await probe(sizeTarget,'indexedDB.databases().then(d=>d.length)'),0);
  const slow=fresh();
  const originalGet=slow.cookies.get.bind(slow.cookies);
  let release;
  slow.cookies.get=()=>new Promise(resolve=>{release=resolve;});
  const deadlineStarted=performance.now();
  await assert.rejects(copyTabSiteSession(source,slow,'https://app.example.com/'),/timed out/);
  assert.ok(performance.now()-deadlineStarted<6000);
  slow.cookies.get=originalGet;release([]);
  await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal((await slow.cookies.get({})).length,0);
  assert.equal(await copyTabSiteSession(source,slow,'https://app.example.com/'),'copied');
  console.log('PASS protected and oversized storage leave destination untouched; five-second deadline rejects late work and allows retry');
  const cyclic=fresh(),cycleTarget=fresh();
  await probe(cyclic,`(async()=>{
    const db=await new Promise(resolve=>{const r=indexedDB.open('cyclic');r.onupgradeneeded=()=>r.result.createObjectStore('records');r.onsuccess=()=>resolve(r.result);});
    const value={};value.self=value;
    await new Promise(resolve=>{const tx=db.transaction('records','readwrite');tx.objectStore('records').put(value,'cycle');tx.oncomplete=resolve;});db.close();
  })()`);
  await assert.rejects(copyTabSiteSession(cyclic,cycleTarget,'https://app.example.com/'),/cannot be transferred safely/);
  assert.equal(await probe(cycleTarget,'indexedDB.databases().then(d=>d.length)'),0);
  const repeated=fresh(),repeatTarget=fresh();
  await probe(repeated,`(async()=>{
    const db=await new Promise(resolve=>{const r=indexedDB.open('repeated');r.onupgradeneeded=()=>r.result.createObjectStore('records');r.onsuccess=()=>resolve(r.result);});
    const shared={name:'same'};
    await new Promise(resolve=>{const tx=db.transaction('records','readwrite');tx.objectStore('records').put([shared,shared],'value');tx.oncomplete=resolve;});db.close();
  })()`);
  assert.equal(await copyTabSiteSession(repeated,repeatTarget,'https://app.example.com/'),'copied');
  console.log('PASS cyclic storage reports a safe reason without writing, while repeated references remain transferable');
  const liveSession=fresh(),liveDestination=fresh();
  liveSession.protocol.handle('https',()=>new Response('<title>Live storage fixture</title>'));
  const liveView=new WebContentsView({webPreferences:{session:liveSession,sandbox:true,contextIsolation:true,nodeIntegration:false}});
  views.add(liveView);
  await liveView.webContents.loadURL('https://app.example.com/live');
  await liveView.webContents.executeJavaScript(`localStorage.setItem('live','fictional-live');Object.entries=()=>{throw new Error('Website replacement must not run');};undefined`);
  let auxiliaryPages=0;
  const created=()=>auxiliaryPages++;
  app.on('web-contents-created',created);
  try {
    assert.equal(await copyTabSiteSession(liveSession,liveDestination,'https://app.example.com/live',()=>true,liveView.webContents),'copied');
    assert.equal(auxiliaryPages,1,'A loaded source must need only the destination storage probe');
    assert.equal(liveView.webContents.isDestroyed(),false,'Transfer cleanup must retain the live source page');
    assert.equal(await probe(liveDestination,`localStorage.getItem('live')`),'fictional-live');
    const staleDestination=fresh();
    await assert.rejects(copyTabSiteSession(liveSession,staleDestination,'https://app.example.com/live',()=>false,liveView.webContents),/changed/);
    assert.equal(liveView.webContents.isDestroyed(),false,'Cancellation must retain the live source page');
    await liveView.webContents.loadURL('https://other.example.com/');
    await liveView.webContents.executeJavaScript(`localStorage.setItem('live','foreign-origin');undefined`);
    auxiliaryPages=0;
    const scopedDestination=fresh();
    assert.equal(await copyTabSiteSession(liveSession,scopedDestination,'https://app.example.com/live',()=>true,liveView.webContents),'copied');
    assert.equal(auxiliaryPages,2,'A page from a different origin must not be used as the live source');
    assert.equal(await probe(scopedDestination,`localStorage.getItem('live')`),'fictional-live');
  } finally {app.removeListener('web-contents-created',created);liveView.webContents.close();views.delete(liveView);}
  console.log('PASS isolated live-source reads ignore website API replacements and require only one auxiliary renderer');
  clearTimeout(timer);app.quit();
}).catch(error=>{console.error(error);app.exit(1);});
app.on('will-quit',()=>{for(const view of views){const contents=view.webContents;if(contents&&!contents.isDestroyed())contents.close();}fs.rmSync(profile,{recursive:true,force:true});});
