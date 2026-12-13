// Production web routes/styles with disposable local fixture authentication.
// Start apps/web/scripts/hook-repository-test-server.ts before running this.
const {app, BrowserWindow} = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const base = new URL(process.argv[2] || 'http://localhost:4317');
if (!['localhost','127.0.0.1'].includes(base.hostname) || base.protocol !== 'http:')
  throw new Error('Use the isolated localhost fixture, never a production account.');
const root = fs.mkdtempSync(path.join(os.tmpdir(),'kudium-hook-authoring-'));
app.setPath('userData',path.join(root,'profile'));
app.on('window-all-closed',()=>{});
let owner;
app.whenReady().then(async()=>{
  owner = new BrowserWindow({width:1280,height:800,show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  const read = code => owner.webContents.executeJavaScript(code);
  const wait = async code => {
    for(let n=0;n<400;n++) { if(await read(code)) return; await new Promise(resolve=>setTimeout(resolve,50)); }
    throw new Error(`Timed out: ${code}`);
  };
  const capture = async name => {
    await read("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
    fs.writeFileSync(path.join(root,`${name}.png`),(await owner.webContents.capturePage()).toPNG());
  };
  await owner.loadURL(new URL('/hooks/new',base).href);
  await wait("!!document.querySelector('.cm-editor')");
  assert(await read("(()=>{const sections=[...document.querySelectorAll('#hook-publish-form > fieldset')];return sections[0].querySelector('legend').textContent==='Details' && sections[1].querySelector('legend').textContent==='Where it runs' && Math.abs(sections[0].getBoundingClientRect().top-sections[1].getBoundingClientRect().top)<2 && !!document.querySelector('input[name=name]') && document.documentElement.scrollWidth<=innerWidth;})()"));
  await capture('publish-desktop');
  owner.setContentSize(390,844);
  await read("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
  assert(await read("document.documentElement.scrollWidth<=innerWidth"));
  await capture('publish-mobile');
  assert(await read("(()=>{const input=document.querySelector('[data-import-hook]');input.focus();return document.activeElement===input && getComputedStyle(input.closest('label')).outlineStyle==='solid';})()"));
  await read(`(()=>{const input=document.querySelector('[data-import-hook]'),transfer=new DataTransfer();
    transfer.items.add(new File([JSON.stringify({manifestVersion:1,version:1,author:{name:'Imported author',username:'different'},hook:{schemaVersion:2,name:'Imported hook',description:'Example',license:'MIT',applicability:'general',sites:[],path:'/*',minimumBrowserVersion:'1.0.0',lifecycle:{before:'',after:'',css:''},actions:[{id:'example',name:'Example action',contexts:['page'],source:'api.showResult("Example");'}]}})],'manifest.json',{type:'application/json'}));
    input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await wait("document.querySelector('[data-hook-feedback]').textContent.includes('Manifest loaded')");
  assert(await read("document.querySelector('[data-hook-actions]').open && document.querySelector('[data-action-list]').children.length===1 && document.querySelector('input[name=name]').value==='Imported hook' && document.querySelector('input[name=username]').value==='kudium'"));
  owner.setContentSize(1280,800);
  await owner.loadURL(new URL('/hooks/repository',base).href);
  await read("document.querySelector('[data-repository-preview]').click()");
  await wait("document.querySelector('[data-hook-feedback]').textContent.includes('Everything is up to date')");
  assert(await read("document.querySelector('[data-repository-sync]').disabled && document.querySelector('[data-repository-confirm]').hidden && document.querySelector('[data-repository-counts]').textContent.includes('31 unchanged') && !document.querySelector('[data-repository-unchanged]').open"));
  await capture('repository-up-to-date');
  // Stub only API responses for review, pinning, error recovery and input edits.
  // Actual immutable GitHub fetch/comparison was exercised above; never publish a real hook here.
  await read(`window.__calls=[]; window.__mode='changes'; window.__reviewed='a'.repeat(40);
    window.fetch=async(url,init)=>{const body=JSON.parse(init.body);window.__calls.push(body);
      if(window.__mode==='error')return new Response(JSON.stringify({error:'Version conflict: reconcile the web edit before retrying.'}),{status:409});
      return new Response(JSON.stringify({commit:window.__reviewed,changes:[{slug:'new-hook',status:'created',version:1},{slug:'updated-hook',status:'updated',version:2},{slug:'same-hook',status:'unchanged',version:3}]}));};
    document.querySelector('[data-repository-preview]').click();`);
  await wait("!document.querySelector('[data-repository-sync]').disabled");
  assert(await read("!('commit' in window.__calls[0]) && !document.querySelector('[data-repository-sync]').hasAttribute('data-disabled') && document.querySelector('[data-repository-sync]').textContent==='Publish 2 hooks' && document.querySelector('[data-repository-changes]').children.length===2 && document.querySelector('[data-repository-unchanged-list]').children.length===1"));
  await capture('repository-changes-desktop');
  owner.setContentSize(390,844);
  await read("new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
  assert(await read("document.documentElement.scrollWidth<=innerWidth"));
  await capture('repository-changes-mobile');
  await read("window.__reviewed='b'.repeat(40);document.querySelector('[data-repository-sync]').click()");
  await wait("document.querySelector('[data-hook-feedback]').textContent.includes('Published successfully')");
  assert(await read("window.__calls[1].commit==='a'.repeat(40) && window.__calls[1].dryRun===false"));
  await read("document.querySelector('[data-repository-preview]').click()");
  await wait("!document.querySelector('[data-repository-sync]').disabled");
  await read("const input=document.querySelector('input[name=commit]');input.value='c'.repeat(40);input.dispatchEvent(new Event('input',{bubbles:true}));");
  assert(await read("document.querySelector('[data-repository-sync]').disabled && document.querySelector('[data-repository-confirm]').hidden && document.querySelector('[data-repository-changes]').children.length===0"));
  await read("window.__mode='error';document.querySelector('[data-repository-preview]').click()");
  await wait("document.querySelector('[data-hook-feedback]').textContent.includes('Version conflict')");
  assert(await read("!document.querySelector('[data-repository-preview]').disabled && document.querySelector('[data-repository-sync]').disabled"));
  await read("window.__mode='changes';document.querySelector('[data-repository-preview]').click()");
  await wait("!document.querySelector('[data-repository-sync]').disabled");
  assert(await read("window.__calls.at(-1).commit==='c'.repeat(40) && document.documentElement.scrollWidth<=innerWidth"));
  console.log(`PASS production authoring layout at 1280/390px, real latest GitHub lookup, unchanged state, review counts, pinned confirmation, edited-version invalidation and conflict recovery. Screenshots: ${root}`);
  owner.destroy(); owner=undefined;
}).then(()=>app.quit()).catch(error=>{console.error(error);owner?.destroy();app.exit(1);});
