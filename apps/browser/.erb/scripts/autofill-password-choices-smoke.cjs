// Real Chromium field events and the isolated autofill UI, with redacted fixture IPC data.
const {app,BrowserWindow,ipcMain,nativeTheme}=require('electron');
const {buildSync}=require('esbuild');
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const directory=process.env.KUDIUM_AUTOFILL_SMOKE_DIRECTORY || fs.mkdtempSync(path.join(os.tmpdir(),'kudium-autofill-choices-'));
app.setPath('userData',path.join(directory,'profile'));
const preload=path.join(directory,'preload.js');
buildSync({entryPoints:['src/main/passwordManager/saveToast.ts'],bundle:true,platform:'node',external:['electron'],outfile:path.join(directory,'save-toast.cjs'),logLevel:'error'});
const {notifyAutofillSaved}=require(path.join(directory,'save-toast.cjs'));
buildSync({stdin:{contents:`
const {ipcRenderer}=require('electron');
import {installPersonalDataAutofill} from './src/browser/personalDataAutofill';
import {personalDataMatching} from './src/browser/personalDataMatching';
let shadow;let submissions=0;document.addEventListener('submit',()=>submissions++,true);const events=[];document.addEventListener("focusin",e=>events.push(["focus",e.target.id]),true);document.addEventListener("click",e=>events.push(["click",e.target.id,e.isTrusted]),true);const attach=HTMLElement.prototype.attachShadow;
HTMLElement.prototype.attachShadow=function(init){shadow=attach.call(this,init);return shadow;};
ipcRenderer.on('fixture-query',(_event,id,expression)=>{try{ipcRenderer.send('fixture-result',id,eval(expression));}catch(error){ipcRenderer.send('fixture-result',id,{error:error.message});}});
installPersonalDataAutofill({invoke:(...args)=>ipcRenderer.invoke(...args),on:(...args)=>ipcRenderer.on(...args)},personalDataMatching.score);
`,loader:'ts',resolveDir:path.resolve(__dirname,'../..')},bundle:true,platform:'node',external:['electron'],outfile:preload,logLevel:'error'});
buildSync({stdin:{contents:"export {autofillIdentity} from './src/main/passwordManager/autofillIdentity';export {deduplicateAutofill,compareAutofillPriority} from './src/browser/autofillPriority';",loader:'ts',resolveDir:path.resolve(__dirname,'../..')},bundle:true,platform:'node',outfile:path.join(directory,'dedup.cjs'),logLevel:'error'});
const {autofillIdentity,deduplicateAutofill,compareAutofillPriority}=require(path.join(directory,'dedup.cjs'));
let window, passwordRequests=0;let suggestions=[];let ambiguousSave=false;
for(const suffix of ['enabled','focus','popup-position','position','records','browse-passwords','password','save-field']) ipcMain.handle(`personal-data-autofill-${suffix}`,async(_event,request)=>{
 if(['enabled','focus'].includes(suffix))return true;
 if(suffix==='records')return suggestions;
 if(suffix==='browse-passwords')return[{id:'saved',title:'Personal',username:'saved@example.com',origin:'https://other.example.com',sourceLabel:'Browser data',fields:[{name:'Password'}]}];
 if(suffix==='password'){passwordRequests++;assert.equal(request.id,'saved');return 'disposable-secret';}
 if(suffix==='save-field'){if(ambiguousSave&&!request.username)return{saved:false,needsAccount:true,accounts:['first@example.test','second@example.test']};const result={saved:true};notifyAutofillSaved(_event.sender,result,'field');return result;}return null;
});
ipcMain.handle('personal-data-login-identity',()=>true);
ipcMain.handle('personal-data-autofill-secret',(_event,r)=>{assert.equal(r.fieldIndex,1);return 'disposable-form-secret';});
ipcMain.handle('personal-data-login-pending',()=>false);
const requests=new Map();let serial=0;
ipcMain.on('fixture-result',(_event,id,result)=>{requests.get(id)?.(result);requests.delete(id);});
const query=expression=>new Promise((resolve,reject)=>{const id=++serial,timer=setTimeout(()=>{requests.delete(id);reject(new Error('Fixture response timed out'));},3000);requests.set(id,result=>{clearTimeout(timer);result?.error?reject(new Error(result.error)):resolve(result);});window.webContents.send('fixture-query',id,expression);});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

const until=async expression=>{const end=Date.now()+4000;do{if(await query(expression))return;await wait(20);}while(Date.now()<end);console.error("Autofill fixture state",await query(`({events,active:document.activeElement?.id,focused:document.hasFocus(),shadow:shadow?.innerHTML})`));throw new Error(`Autofill state timed out: ${expression}`);};
const click=async expression=>{app.focus({steal:true});window.focus();window.webContents.focus();await until('document.hasFocus()');await until(`Boolean(${expression})`);const point=await query(`(()=>{const r=(${expression}).getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);window.webContents.sendInputEvent({type:'mouseMove',...point});await wait(120);window.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});window.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});await wait(40);};
(async()=>{
 await app.whenReady();window=new BrowserWindow({show:true,width:700,height:560,webPreferences:{preload,sandbox:true,contextIsolation:true,nodeIntegration:false}});
 await window.loadURL('data:text/html,'+encodeURIComponent('<style>body{margin:50px;background:#202225;color:#ddd;font:15px system-ui}form{width:360px}label{display:block;margin:16px 0 8px}input{box-sizing:border-box;width:100%;padding:12px;border:1px solid #555;border-radius:8px;background:#303236;color:white}</style><form><label>Email</label><input type="email" value="original@example.com"><label>Password</label><input id="password" type="password" autocomplete="new-password"><label>Confirm password</label><input id="confirmation" type="password"></form><script>document.querySelector("#password").addEventListener("focusin",event=>event.stopPropagation());</script>'));
 app.focus({steal:true});window.focus();window.webContents.focus();await until("document.hasFocus()");await click('document.querySelector("#password")');await until('!!shadow?.querySelector(".panel")');
 await window.webContents.insertText('existing-value');await until('!shadow.querySelector(".panel")');
 await click('document.querySelector("#password")');await until('shadow.querySelector(".panel")?.textContent.includes("Browse passwords")');
 await click('Array.from(shadow.querySelectorAll("button")).find(button=>button.textContent==="Browse passwords")');
 await until('shadow.querySelector(".panel")?.textContent.includes("https://other.example.com")');assert.equal(passwordRequests,0);assert.ok(!(await query('shadow.textContent')).includes('disposable-secret'));
 fs.writeFileSync('/tmp/kudium-autofill-password-browser.png',(await window.webContents.capturePage()).toPNG());
 await click('Array.from(shadow.querySelectorAll("button")).find(button=>button.textContent?.startsWith("saved@example.com"))');
 await until('document.querySelector("#password").value==="disposable-secret"');assert.equal(await query('document.querySelector("#confirmation").value'),'');assert.equal(await query('document.querySelector("input[type=email]").value'),'original@example.com');
 await click('document.querySelector("#password")');await until('!!shadow?.querySelector(".panel")');
 await click('shadow.querySelector("[aria-label=\\"Save input for this website\\"]")');await until('!shadow.host.isConnected');
 await until('document.activeElement.id==="password"');
 const savedToast=window.getChildWindows()[0];assert(savedToast,'Save uses native countdown toast');
 for(let turn=0;turn<100;turn++){if(await savedToast.webContents.executeJavaScript('!!document.body.classList.contains("counting")'))break;await wait(20);}
 assert.equal(await savedToast.webContents.executeJavaScript('document.getElementById("message").textContent'),'Input saved for this website.');
 assert.equal(await savedToast.webContents.executeJavaScript('getComputedStyle(document.querySelector(".remaining")).animationDuration'),'5s');
 assert.ok(!(await savedToast.webContents.executeJavaScript('document.body.textContent')).includes('disposable-secret'));
 await wait(5200);assert(savedToast.isDestroyed(),'Save confirmation expires without Done');
 for(const [kind,updated,message] of [['login',false,'Login saved for this website.'],['login',true,'Website login updated.'],['form',false,'Form values saved for this website.'],['password',false,'Password saved.']]){
  notifyAutofillSaved(window.webContents,{saved:true,updated},kind);
  let toast;
  for(let turn=0;turn<100;turn++){toast=window.getChildWindows()[0];if(toast&&await toast.webContents.executeJavaScript('document.body.classList.contains("counting")'))break;await wait(20);}
  assert(toast,'Confirmed '+kind+' save shows toast');
  assert.equal(await toast.webContents.executeJavaScript('document.getElementById("message").textContent'),message);
  assert.equal(await toast.webContents.executeJavaScript('getComputedStyle(document.querySelector(".remaining")).animationDuration'),'5s');
  assert.equal(await query('document.activeElement.id'),'password','Toast leaves input focus in page');
  toast.destroy();
 }
 notifyAutofillSaved(window.webContents,{saved:false},'field');
 assert.equal(window.getChildWindows().length,0,'Pending approval does not show success toast');


 const evidence=process.env.KUDIUM_AUTOFILL_SUGGESTIONS_EVIDENCE;if(evidence)fs.mkdirSync(evidence,{recursive:true});
 suggestions=['Delivery','Sales','Personal'].map((name,index)=>({id:name,title:'kuditrust.com',kind:'knowledge',hasPassword:true,website:true,currentGroup:index===0,sourceGroup:{name,slug:name.toLowerCase()},fields:[{name:'Email',value:`${name.toLowerCase()}@example.test`,secret:false,fieldIndex:0},{name:'Password',value:'',secret:true,fieldIndex:1}]}));
 suggestions.push({id:'profile',title:'Personal Profile',kind:'profile',browserData:true,fields:[{name:'Email',value:'profile@example.test',secret:false,fieldIndex:0}]});
 // Include identical group copies before the shared main-process display policy.
 const raw=suggestions.map(item=>({...item,origin:item.website?'https://kuditrust.com':'',username:'',password:'',fields:item.fields.map(field=>({...field,value:field.secret?'disposable-form-secret':field.value}))}));
 raw.unshift({...raw[0],id:'duplicate',currentGroup:false,sourceGroup:{name:'Duplicate group',slug:'duplicate'}});
 suggestions=deduplicateAutofill(raw.sort(compareAutofillPriority),item=>autofillIdentity(item,Buffer.alloc(32,7))).map(item=>({...item,fields:item.fields.map(field=>({...field,value:field.secret?'':field.value}))}));
 assert.equal(suggestions.length,4);assert.equal(suggestions[0].id,'Delivery');

 for(const theme of ['light','dark'])for(const width of [700,360]){
  nativeTheme.themeSource=theme;window.setContentSize(width,560);
  await window.loadURL('data:text/html,'+encodeURIComponent('<style>body{margin:24px;background:'+ (theme==='dark'?'#202225':'#fafafa')+';color:'+ (theme==='dark'?'#eee':'#202124')+';font:15px system-ui}form{width:min(320px,100%)}input{box-sizing:border-box;width:100%;padding:10px;margin:12px 0}</style><form><label>Email<input id="email" type="email" autocomplete="email"></label><label>Password<input id="password" type="password" autocomplete="current-password"></label><button type="submit">Sign in</button></form><script>window.submits=0;document.querySelector("form").onsubmit=()=>{window.submits++;return false;};</script>'));
  app.focus({steal:true});window.focus();window.webContents.focus();await click('document.querySelector("#email")');await until('shadow?.querySelectorAll(".suggestion-card").length===4');
  assert.ok((await query('Array.from(shadow.querySelectorAll(".suggestion-card")).map(card=>card.querySelector(".account-source")?.textContent).join(";")')).includes('Sales · @sales'));assert.ok(!(await query('shadow.textContent')).includes('disposable-form-secret'));assert.ok(!(await query('shadow.textContent')).includes('Duplicate group'));
  const capture=async name=>{await wait(150);if(evidence)fs.writeFileSync(path.join(evidence,`${theme}-${width}-${name}.png`),(await window.webContents.capturePage()).toPNG());};
  assert.equal(await query('shadow.querySelector(".fill-form")'),null,'Login suggestions fill directly without a second button');
  assert.equal(await query('shadow.querySelector(".copy-value").getAttribute("aria-label")'),'Copy value');
  assert.equal(await query('!!shadow.querySelector(".copy-value svg")'),true);
  assert.ok(!(await query('shadow.textContent')).includes('Personal Profile'));
  assert.deepEqual(await query('Array.from(shadow.querySelectorAll(".suggestion-card > [data-icon]"),e=>e.dataset.icon)'),['key','key','key','mail']);
  await capture('normal');const geometry=await query('(()=>{const r=shadow.querySelector(".suggestion-value-row>button:first-child").getBoundingClientRect();return {x:r.x,width:r.width};})()');
  const point=await query('(()=>{const r=shadow.querySelector(".suggestion-card").getBoundingClientRect();return {x:Math.round(r.x+12),y:Math.round(r.y+12)};})()');window.webContents.sendInputEvent({type:'mouseMove',...point});await capture('hover');
  assert.deepEqual(await query('(()=>{const r=shadow.querySelector(".suggestion-value-row>button:first-child").getBoundingClientRect();return {x:r.x,width:r.width};})()'),geometry);
  await query('shadow.querySelector(".copy-value").focus()');await capture('focus');assert.equal(await query('getComputedStyle(shadow.querySelector(".copy-value")).opacity'),'1');
  const bounds=await query('(()=>{const e=shadow.querySelector(".panel"),r=e.getBoundingClientRect();return {left:r.left,right:r.right,viewport:innerWidth,overflow:e.scrollWidth>e.clientWidth};})()');assert.ok(bounds.left>=0&&bounds.right<=bounds.viewport);assert.equal(bounds.overflow,false);
  await query('document.querySelector("#password").focus()');
  await until('shadow?.querySelectorAll(".suggestion-card").length===3');
  assert.equal(await query('shadow.querySelector(".saved-value").textContent'),'delivery@example.test');
  assert.ok(!(await query('shadow.textContent')).includes('disposable-form-secret'));
  await capture('password');
  await click('document.querySelector("#email")');
  await until('shadow?.querySelectorAll(".suggestion-card").length===4');
  await click('Array.from(shadow.querySelectorAll(".suggestion-card")).find(card=>card.querySelector(".account-source")?.textContent.includes("Sales · @sales")).querySelector(".saved-value")');await until('document.querySelector("#email").value==="sales@example.test"');assert.equal(await query('document.querySelector("#password").value'),'disposable-form-secret');assert.equal(await query('submissions'),0);
 }
 ambiguousSave=true;suggestions=[];
 for(const theme of ['light','dark'])for(const width of [700,360]){
  nativeTheme.themeSource=theme;window.setSize(width,560);
  await window.loadURL('data:text/html,'+encodeURIComponent('<style>body{margin:24px;background:'+ (theme==='dark'?'#202225':'#fafafa')+';color:'+ (theme==='dark'?'#eee':'#202124')+';font:15px system-ui}input{box-sizing:border-box;width:100%;padding:12px;margin:12px 0}</style><form><label>Password<input id="password" type="password" value="disposable-new-secret" autocomplete="current-password"></label></form>'));
  await click('document.querySelector("#password")');await until('!!shadow?.querySelector(".panel")');
  await click('shadow.querySelector("[aria-label=\\\"Save input for this website\\\"]")');
  await until('shadow.textContent.includes("Save password for which account?")');
  assert.equal(await query('!!shadow.querySelector(".loading")'),false);
  assert.ok(!(await query('shadow.textContent')).includes('disposable-new-secret'));
  const account='Array.from(shadow.querySelectorAll("button")).find(button=>button.textContent==="second@example.test")';
  window.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});window.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});await wait(100);await query(account+'.focus()');await wait(150);assert.equal(await query('shadow.activeElement.textContent'),'second@example.test');
  if(evidence)fs.writeFileSync(path.join(evidence,`${theme}-${width}-save-account-focus.png`),(await window.webContents.capturePage()).toPNG());
  const bounds=await query('(()=>{const e=shadow.querySelector(".panel"),r=e.getBoundingClientRect();return {left:r.left,right:r.right,viewport:innerWidth,overflow:e.scrollWidth>e.clientWidth};})()');
  assert.ok(bounds.left>=0&&bounds.right<=bounds.viewport);assert.equal(bounds.overflow,false);
  const hoverPoint=await query('(()=>{const r=('+account+').getBoundingClientRect();return{x:Math.round(r.x+20),y:Math.round(r.y+r.height/2)}})()');window.webContents.sendInputEvent({type:'mouseMove',...hoverPoint});await wait(150);
  if(evidence)fs.writeFileSync(path.join(evidence,`${theme}-${width}-save-account-hover.png`),(await window.webContents.capturePage()).toPNG());
  await click('document.querySelector("#password")');await window.webContents.insertText('typed');await until('!shadow.querySelector(".panel")');
  assert.ok((await query('document.querySelector("#password").value')).includes('typed'));
  await click('document.querySelector("#password")');await until('!!shadow.querySelector(".panel")');
  await click('shadow.querySelector("[aria-label=\\\"Save input for this website\\\"]")');await until('shadow.textContent.includes("Save password for which account?")');
  await click(account);await until('!shadow.host.isConnected');assert.equal(await query('document.activeElement.id'),'password');
  for(const toast of window.getChildWindows())toast.destroy();
 }
 console.log(JSON.stringify({passed:true,checks:['capture-phase password focus','reopen focused input after typing','lazy redacted password browsing','selected field only','save popup closes immediately', 'shared five-second toast countdown', 'confirmation expires automatically'],screenshot:'/tmp/kudium-autofill-password-browser.png'}));
})().then(()=>finish(0)).catch(error=>{console.error(error);finish(window&&!window.isDestroyed()&&!window.isFocused()?75:1);});
function finish(code){if(window&&!window.isDestroyed())window.destroy();app.exit(code);}
