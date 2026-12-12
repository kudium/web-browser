// Exercise the real shared dialog with disposable clients and no relay/network access.
const { app, BrowserWindow, nativeTheme } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const project = path.resolve(__dirname, '../..');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-relay-approval-'));
const output = process.env.KUDIUM_RELAY_APPROVAL_EVIDENCE || path.join(temporary, 'evidence');
fs.mkdirSync(output, { recursive: true });
app.setPath('userData', path.join(temporary, 'profile'));
app.on('window-all-closed', () => {});
require('esbuild').buildSync({
  entryPoints: [path.join(project, 'src/main/mcpRelayApproval.ts')],
  bundle: true, platform: 'node', external: ['electron'],
  outfile: path.join(temporary, 'approval.cjs'),
});
const { approveMCPRelayConsent } = require(path.join(temporary, 'approval.cjs'));
const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
async function modalFor(owner) {
  for (let i = 0; i < 100; i++) {
    const modal = owner.getChildWindows().find(child => child.isVisible() && child.getOpacity() === 1);
    if (modal) return modal;
    await pause(30);
  }
  throw Error('Timed out waiting for connection approval');
}
app.whenReady().then(async () => {
  const owner = new BrowserWindow({ show: true, width: 700, height: 700 });
  await owner.loadURL('data:text/html,<title>Disposable relay approval fixture</title>');
  const reports = [];
  for (const theme of ['light', 'dark']) for (const width of [440, 320]) {
    nativeTheme.themeSource = theme;
    for (const response of [1, 2, 3, 0, 'escape']) {
      const result = approveMCPRelayConsent(owner, {
        name: width === 320 ? 'Muse Research & Development Assistant' : 'Muse',
        redirectHost: 'agent.meta.ai', scope: 'mcp',
      });
      const modal = await modalFor(owner);
      if (width === 320) modal.setContentSize(320, modal.getContentBounds().height);
      await pause(80);
      const initial = await modal.webContents.executeJavaScript(`({value:document.getElementById('scope').value,buttons:[...document.querySelectorAll('footer button')].map(button=>button.textContent),focused:document.activeElement.id})`);
      assert.equal(initial.value, '3');
      assert.deepEqual(initial.buttons, ['Cancel', 'Connect']);
      assert.equal(initial.focused, 'scope');
      if (response > 0) await modal.webContents.executeJavaScript(`const select=document.getElementById('scope');select.value='${response}';select.dispatchEvent(new Event('change'));`);
      const layout = await modal.webContents.executeJavaScript(`(()=>{
        const select=document.getElementById('scope'),footer=document.querySelector('footer').getBoundingClientRect();
        const descriptions=[...document.querySelectorAll('[data-scope-description]')];
        const active=descriptions.filter(note=>getComputedStyle(note).visibility==='visible');
        return {overflow:document.body.scrollWidth>innerWidth||document.querySelector('.content').scrollWidth>document.querySelector('.content').clientWidth+1,footerFits:footer.bottom<=innerHeight&&footer.top>=0,footerHeight:footer.height,active:active.map(note=>note.dataset.scopeDescription),value:select.value,descriptionsHidden:descriptions.filter(note=>note.dataset.scopeDescription!==select.value).every(note=>note.getAttribute('aria-hidden')==='true'),selectInset:getComputedStyle(select).paddingRight};
      })()`);
      assert(!layout.overflow && layout.footerFits, JSON.stringify(layout));
      assert(layout.footerHeight < 45, JSON.stringify(layout));
      assert.deepEqual(layout.active, [layout.value]);
      assert(layout.descriptionsHidden);
      assert.equal(layout.selectInset, '36px');
      reports.push({ theme, width, response, ...layout });
      if (response === 3) {
        fs.writeFileSync(path.join(output, `${width}-${theme}.png`), (await modal.webContents.capturePage()).toPNG());
        await modal.webContents.executeJavaScript(`document.querySelector('details').open=true`);
        fs.writeFileSync(path.join(output, `${width}-${theme}-details.png`), (await modal.webContents.capturePage()).toPNG());
      }
      if (response === 'escape') {
        modal.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
        modal.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
      } else await modal.webContents.executeJavaScript(`document.getElementById('${response === 0 ? 'cancel' : 'confirm'}').click()`);
      assert.deepEqual(await result, response > 0 ? { approved: true, name: width === 320 ? 'Muse Research & Development Assistant' : 'Muse', ceiling: ['ask', 'standard', 'full'][response - 1] } : { approved: false });
    }
  }
  fs.writeFileSync(path.join(output, 'checks.json'), JSON.stringify(reports, null, 2));
  console.log(`PASS ${reports.length} approval cases: 4 layouts, Full access default, all mode selections, stable footer, disclosure, Cancel and Escape`);
  owner.destroy();
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
app.on('will-quit', () => fs.rmSync(temporary, { recursive: true, force: true }));
