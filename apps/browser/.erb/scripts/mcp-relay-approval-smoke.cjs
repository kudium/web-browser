// Real connection approval, shared dialog stylesheet, disposable profile only.
const { app, BrowserWindow, nativeTheme } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-relay-approval-'));
app.setPath('userData', root);
app.on('window-all-closed', () => {});
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function wait(read) { for (let i=0; i<100; i++) { if (await read()) return; await pause(30); } throw Error('Approval dialog did not become ready'); }
let owner;
(async () => {
  await require('esbuild').build({ entryPoints:['src/main/mcpRelayApproval.ts'], bundle:true, platform:'node', external:['electron'], outfile:path.join(root,'approval.cjs') });
  await app.whenReady();
  const { approveMCPRelayConsent } = require(path.join(root,'approval.cjs'));
  owner = new BrowserWindow({ show:true, width:720, height:700 });
  await owner.loadURL('data:text/html,Disposable relay approval fixture');
  for (const theme of ['light','dark']) for (const width of [440,320]) {
    nativeTheme.themeSource=theme;
    const pending=approveMCPRelayConsent(owner,{name:'Muse',redirectHost:'assistant.test',scope:'mcp'});
    let win;
    await wait(() => { win=owner.getChildWindows().find(w=>w.isVisible()&&w.getOpacity()===1); return !!win; });
    if (width===320) win.setContentSize(width,Math.min(520,win.getContentBounds().height));
    win.focus(); win.webContents.focus(); await pause(120);
    const check=await win.webContents.executeJavaScript(`(()=>{const buttons=[...document.querySelectorAll('footer button')],f=document.querySelector('footer').getBoundingClientRect();return {labels:buttons.map(b=>b.textContent),focused:document.activeElement.textContent,overflow:document.body.scrollWidth>innerWidth,buttonsFit:buttons.every(b=>{const r=b.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth}),footerFits:f.bottom<=innerHeight}})()`);
    assert.deepEqual(check.labels,['Cancel','Allow (Ask first)','Allow (Standard)','Allow (Full access)']);
    assert.equal(check.focused,'Allow (Full access)'); assert(!check.overflow&&check.buttonsFit&&check.footerFits,JSON.stringify(check));
    const out=process.env.KUDIUM_RELAY_APPROVAL_EVIDENCE;
    if(out){fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,`${width}-${theme}.png`),(await win.webContents.capturePage()).toPNG());}
    win.webContents.sendInputEvent({type:'keyDown',keyCode:'Enter'});win.webContents.sendInputEvent({type:'char',keyCode:'\r'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Enter'});
    assert.deepEqual(await Promise.race([pending,pause(3000).then(()=>{throw Error('Enter did not approve the default');})]),{approved:true,name:'Muse',ceiling:'full'});
    const cancelled=approveMCPRelayConsent(owner,{name:'Muse',redirectHost:'assistant.test',scope:'mcp'});
    await wait(() => { win=owner.getChildWindows().find(w=>w.isVisible()&&w.getOpacity()===1); return !!win; });
    win.focus();win.webContents.focus();win.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});
    assert.deepEqual(await Promise.race([cancelled,pause(3000).then(()=>{throw Error('Escape did not cancel');})]),{approved:false});
    console.log(`PASS relay approval ${width}px ${theme}: three modes, Full default, keyboard approval, Escape cancellation, compact bounds.`);
  }
})().then(()=>cleanup(0),error=>{console.error(error);cleanup(1)});
function cleanup(code){owner?.destroy();fs.rmSync(root,{recursive:true,force:true});app.exit(code);}
