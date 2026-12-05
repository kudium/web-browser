// Real Chromium field events and the isolated autofill UI, with redacted fixture IPC data.
const {app,BrowserWindow,ipcMain}=require('electron');
const {buildSync}=require('esbuild');
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const directory=process.env.KUDIUM_AUTOFILL_SMOKE_DIRECTORY || fs.mkdtempSync(path.join(os.tmpdir(),'kudium-autofill-choices-'));
app.setPath('userData',path.join(directory,'profile'));
const preload=path.join(directory,'preload.js');
buildSync({stdin:{contents:`
const {ipcRenderer}=require('electron');
import {installPersonalDataAutofill} from './src/browser/personalDataAutofill';
import {personalDataMatching} from './src/browser/personalDataMatching';
let shadow;const events=[];document.addEventListener("focusin",e=>events.push(["focus",e.target.id]),true);document.addEventListener("click",e=>events.push(["click",e.target.id,e.isTrusted]),true);const attach=HTMLElement.prototype.attachShadow;
HTMLElement.prototype.attachShadow=function(init){shadow=attach.call(this,init);return shadow;};
ipcRenderer.on('fixture-query',(_event,id,expression)=>{try{ipcRenderer.send('fixture-result',id,eval(expression));}catch(error){ipcRenderer.send('fixture-result',id,{error:error.message});}});
installPersonalDataAutofill({invoke:(...args)=>ipcRenderer.invoke(...args),on:(...args)=>ipcRenderer.on(...args)},personalDataMatching.score);
`,loader:'ts',resolveDir:path.resolve(__dirname,'../..')},bundle:true,platform:'node',external:['electron'],outfile:preload,logLevel:'error'});
let window, passwordRequests=0;
for(const suffix of ['enabled','focus','popup-position','position','records','browse-passwords','password','save-field']) ipcMain.handle(`personal-data-autofill-${suffix}`,async(_event,request)=>{
 if(['enabled','focus'].includes(suffix))return true;
 if(suffix==='records')return [];
 if(suffix==='browse-passwords')return[{id:'saved',title:'Personal',username:'saved@example.com',origin:'https://other.example.com',sourceLabel:'Browser data',fields:[{name:'Password'}]}];
 if(suffix==='password'){passwordRequests++;assert.equal(request.id,'saved');return 'disposable-secret';}
 if(suffix==='save-field')return {saved:true};return null;
});
ipcMain.handle('personal-data-login-pending',()=>false);
const requests=new Map();let serial=0;
ipcMain.on('fixture-result',(_event,id,result)=>{requests.get(id)?.(result);requests.delete(id);});
const query=expression=>new Promise((resolve,reject)=>{const id=++serial,timer=setTimeout(()=>{requests.delete(id);reject(new Error('Fixture response timed out'));},3000);requests.set(id,result=>{clearTimeout(timer);result?.error?reject(new Error(result.error)):resolve(result);});window.webContents.send('fixture-query',id,expression);});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const until=async expression=>{const end=Date.now()+4000;do{if(await query(expression))return;await wait(20);}while(Date.now()<end);console.error("Autofill fixture state",await query(`({events,active:document.activeElement?.id,focused:document.hasFocus(),shadow:shadow?.innerHTML})`));throw new Error(`Autofill state timed out: ${expression}`);};
const click=async expression=>{const point=await query(`(()=>{const r=(${expression}).getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()`);window.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});window.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});await wait(40);};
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
 await click('shadow.querySelector("[aria-label=\\"Save input for this website\\"]")');await until('shadow.querySelector(".save-feedback")?.textContent.includes("Done")');assert.ok(!(await query('shadow.querySelector(".save-feedback").textContent')).includes('Back'));
 await click('Array.from(shadow.querySelectorAll("button")).find(button=>button.textContent==="Done")');await until('!shadow.host.isConnected');
 console.log(JSON.stringify({passed:true,checks:['capture-phase password focus','reopen focused input after typing','lazy redacted password browsing','selected field only','save Done without Back'],screenshot:'/tmp/kudium-autofill-password-browser.png'}));
})().then(()=>finish(0)).catch(error=>{console.error(error);finish(1);});
function finish(code){if(window&&!window.isDestroyed())window.destroy();app.exit(code);}
