// Real shared dialogs and production Personal Data UI, using disposable records.
const { app, BrowserWindow, nativeTheme } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const { buildSync } = require('esbuild');
const project = path.resolve(__dirname, '../..'), root = fs.mkdtempSync(path.join(os.tmpdir(), 'duplicate-review-ui-'));
const evidence = process.env.KUDIUM_DUPLICATE_REVIEW_EVIDENCE || path.join(root, 'evidence');
fs.mkdirSync(evidence, { recursive: true }); app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
buildSync({ stdin: { contents: `export { showBrowserDialog } from './src/main/dialogs'; export { duplicateReviewOptions } from './src/main/passwordManager/duplicates';`, resolveDir: project, loader: 'ts' }, bundle: true, platform: 'node', external: ['electron'], outfile: path.join(root, 'dialogs.cjs') });
const { showBrowserDialog, duplicateReviewOptions } = require(path.join(root, 'dialogs.cjs'));
fs.writeFileSync(path.join(root, 'manager.tsx'), `
import React from 'react'; import {createRoot} from 'react-dom/client'; import {Theme} from '@radix-ui/themes';
import '${project}/node_modules/@radix-ui/themes/styles.css'; import '${project}/src/renderer/index.css';
import {PersonalData} from '${project}/src/components/View/Settings/PasswordManager';
const group={id:'work',sessionId:'work',sessionName:'Work',name:'Work',url:'https://example.test',icon:''};
const status={initialized:true,locked:false,authentication:'os',enabled:true,autofill:true,ai:false,items:[]};
window.calls=[];window.electron={passwordManager:async r=>{window.calls.push(r);return r.action==='pages'?[]:status;},onPasswordManagerLock:()=>()=>{},browser:{preferences:async()=>({personalDataAutofillOnFocus:true}),onPreferences:()=>()=>{}}};
createRoot(document.getElementById('root')).render(<Theme appearance={new URLSearchParams(location.search).get('theme')}><div style={{padding:16}}><PersonalData group={group} tabs={[group]}/></div></Theme>);
`);
buildSync({ entryPoints: [path.join(root, 'manager.tsx')], bundle: true, platform: 'browser', jsx: 'automatic', nodePaths: [path.join(project, 'node_modules')], outfile: path.join(root, 'manager.js'), loader: {'.png':'dataurl','.svg':'dataurl','.woff2':'dataurl'} });
fs.writeFileSync(path.join(root, 'manager.html'), '<html><head><link rel="stylesheet" href="manager.css"></head><body><div id="root"></div><script src="manager.js"></script></body></html>');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function modalFor(owner) { for (let i=0;i<80;i++) { const modal=owner.getChildWindows().find(child=>child.isVisible()&&child.getOpacity()===1); if(modal)return modal;await pause(30); }throw Error('No duplicate review dialog'); }
(async()=>{
 await app.whenReady(); const owner = new BrowserWindow({show:true,width:700,height:650,webPreferences:{contextIsolation:false,nodeIntegration:false}});
 const left={id:'one',title:'Work login',origin:'https://example.test',username:'demo@example.test'},right={...left,id:'two',title:'Imported work login'};
 for(const theme of ['light','dark'])for(const width of [620,360]){
  nativeTheme.themeSource=theme;owner.setContentSize(width,650);await owner.loadFile(path.join(root,'manager.html'),{query:{theme}});await pause(180);
  const layout=await owner.webContents.executeJavaScript(`(()=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Review duplicates'));return {button:!!button,enabled:!button?.disabled,overflow:document.documentElement.scrollWidth>innerWidth+1};})()`);
  assert(layout.button&&layout.enabled&&!layout.overflow,JSON.stringify(layout));
  await owner.webContents.executeJavaScript(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Review duplicates')).click()`);await pause(30);
  assert(await owner.webContents.executeJavaScript(`window.calls.some(r=>r.action==='reviewDuplicates'&&r.scope==='group:work')`));
  fs.writeFileSync(path.join(evidence,`${theme}-${width}-manager.png`),(await owner.webContents.capturePage()).toPNG());
  for(const fieldsOnly of [false,true]){
   const result=showBrowserDialog(owner,duplicateReviewOptions(left,right,{left:'one',right:'two',conflicts:['Password'],additions:1,fieldsOnly}));
   const modal=await modalFor(owner);if(width===360)modal.setContentSize(360,modal.getContentBounds().height);await pause(80);
   const bounds=await modal.webContents.executeJavaScript(`(()=>{const footer=document.querySelector('footer').getBoundingClientRect();return {overflow:document.body.scrollWidth>innerWidth+1,visible:footer.bottom<=innerHeight+1,buttons:[...document.querySelectorAll('button[data-response]')].map(b=>b.textContent)};})()`);
   assert(!bounds.overflow&&bounds.visible,JSON.stringify(bounds));assert.deepEqual(bounds.buttons,['Finish review']);assert.equal(await modal.webContents.executeJavaScript(`document.getElementById('scope').value`),fieldsOnly?'2':'3');
   fs.writeFileSync(path.join(evidence,`${theme}-${width}-${fieldsOnly?'fields':'records'}.png`),(await modal.webContents.capturePage()).toPNG());
   await modal.webContents.executeJavaScript(`setTimeout(()=>document.getElementById('confirm').click(),50)`);
   assert.equal((await result).response,fieldsOnly?2:3);
   const selected=showBrowserDialog(owner,duplicateReviewOptions(left,right,{left:'one',right:'two',conflicts:['Password'],additions:1,fieldsOnly}));
   const selectedModal=await modalFor(owner);await pause(50);
   await selectedModal.webContents.executeJavaScript(`const selector=document.getElementById('scope');selector.value='1';selector.dispatchEvent(new Event('change'));setTimeout(()=>document.getElementById('confirm').click(),50)`);
   assert.equal((await selected).response,1);
  }
 }
 owner.destroy();console.log('PASS production Review duplicates control and native record/field choices at 620/360px in light/dark. No personal data or OS authentication exercised.');app.exit(0);
})().catch(error=>{console.error(error);app.exit(1);});
app.on('will-quit',()=>fs.rmSync(root,{recursive:true,force:true}));
