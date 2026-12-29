// Production-component Chromium check for full-width labels and overlay controls.
const { app, BrowserWindow, WebContentsView } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-working-pages-'));
app.setPath('userData', temporary);
const evidence = process.env.KUDIUM_WORKING_PAGES_EVIDENCE;
const focusOnly = process.argv.includes('--focus-only');
const bundle = require('esbuild').buildSync({
  stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {Theme} from '@radix-ui/themes';
    import {AIWorkingTabsBadge} from './src/components/UI/AIWorkingTabsBadge';
    const c=window.fixtureConfig;
    window.selected=0; window.stopped=0; window.logsOpened=0;
    function Fixture(){
      const [active,setActive]=React.useState(true);
      const [version,setVersion]=React.useState(0);
      window.finishActivity=()=>setActive(false);
      window.updateActivity=()=>setVersion(v=>v+1);
      return <Theme appearance={c.appearance}>
      <AIWorkingTabsBadge activeTabId="one" onSelect={()=>window.selected++}
        onViewActivityLog={()=>window.logsOpened++}
        onStop={()=>{window.stopped++; return new Promise(resolve=>window.finishStop=resolve);}}
        tabs={active?[{id:'one',name:'Bitwarden Password Manager - Chrome Web Store'+(version?' updated':''),
          agentName:'Workspace Agent with a long descriptive name',agentIds:['external-one'],active:true,
          tab:{id:'one',name:'Bitwarden',url:'https://example.test/',icon:''}}]:[]}/>
    </Theme>;
    }
    createRoot(document.querySelector('#root')).render(<Fixture/>);
  ` }, bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
}).outputFiles[0].text;
fs.writeFileSync(path.join(temporary, 'fixture.js'), bundle);
const css = fs.readFileSync(require.resolve('@radix-ui/themes/styles.css'), 'utf8') + '\n' +
  fs.readFileSync('src/renderer/index.css', 'utf8').replace(/^@import[^;]+;/, '');
fs.writeFileSync(path.join(temporary, 'fixture.css'), css);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  const window = new BrowserWindow({ show: true, webPreferences: { backgroundThrottling: false } });
  window.webContents.on('console-message', (event) => { if (event.level === 'error') console.error(event.message); });
  window.webContents.debugger.attach('1.3');
  const evaluate = source => window.webContents.executeJavaScript(source);
  try {
    if (evidence) fs.mkdirSync(evidence, { recursive: true });
    for (const width of [760, 360]) for (const appearance of ['light', 'dark']) {
      window.setContentSize(width, 420);
      fs.writeFileSync(path.join(temporary, 'index.html'), `<meta charset="utf-8"><link rel="stylesheet" href="fixture.css"><style>body{margin:0}.loading-spinner,.rt-PopoverContent{animation:none!important}</style><div id="root"></div><script>window.fixtureConfig=${JSON.stringify({appearance})}</script><script src="fixture.js"></script>`);
      await window.loadFile(path.join(temporary, 'index.html'));
      app.focus({ steal: true });
      window.focus();
      window.webContents.focus();
      await wait(100);
      await evaluate(`document.querySelector('.ai-working-tabs-banner').click()`);
      await wait(120);
      if (!focusOnly) {
      await evaluate(`document.activeElement.blur();document.documentElement.dataset.inputModality='pointer'`);
      await window.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', x: width - 2, y: 418 });
      await wait(150);
      const metrics = () => evaluate(`(() => {
        const row=document.querySelector('.ai-working-tab-row'), open=row.querySelector('.ai-working-tab-open'), details=row.querySelector('.ai-working-tab-details'), stop=row.querySelector('.ai-working-tab-stop');
        const r=row.getBoundingClientRect(), o=open.getBoundingClientRect(), d=details.getBoundingClientRect(), s=stop.getBoundingClientRect();
        return { rowRight:r.right, openRight:o.right, detailsWidth:d.width, stopRight:s.right, stopWidth:s.width,
          stopOpacity:getComputedStyle(stop).opacity, stopCSSWidth:parseFloat(getComputedStyle(stop).width), background:getComputedStyle(open).backgroundColor,
          overflow:document.documentElement.scrollWidth>innerWidth, disabled:stop.disabled };
      })()`);
      const before = await metrics();
      assert.equal(before.stopOpacity, '0', 'Stop stays hidden until hover/focus');
      assert.equal(before.background, 'rgba(0, 0, 0, 0)', 'Primary button has no separate surface');
      assert.equal(before.overflow, false);
      assert(Math.abs(before.openRight - (before.rowRight - 8)) < 1, 'Primary action uses the complete row width');
      assert.equal(before.stopCSSWidth, 26, 'Uses the collection action size');
      const capture = async state => {
        if (evidence) {
          window.webContents.invalidate();
          await wait(80);
          fs.writeFileSync(path.join(evidence, `${width}-${appearance}-${state}.png`), (await window.webContents.capturePage()).toPNG());
        }
      };
      await capture('default');
      const point = await evaluate(`(() => {const r=document.querySelector('.ai-working-tab-row').getBoundingClientRect();return{x:Math.round(r.x+10),y:Math.round(r.y+10)}})()`);
      await window.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point });
      // Chromium may begin the production opacity transition on a later frame.
      // Wait for its final state with a deadline rather than sampling mid-transition.
      const hoverDeadline = Date.now() + 2000;
      while ((await metrics()).stopOpacity !== '1' && Date.now() < hoverDeadline) {
        await wait(20);
      }
      const hover = await metrics();
      assert.equal(hover.stopOpacity, '1');
      assert.equal(hover.detailsWidth, before.detailsWidth, 'Hover never shortens or reflows the label');
      await capture('hover');
      await evaluate(`document.querySelector('.ai-working-tab-open').focus()`);
      assert.equal((await metrics()).background, 'rgba(0, 0, 0, 0)', 'Global pointer focus cannot paint an inner card');
      await capture('pointer-focus');
      await evaluate(`document.documentElement.dataset.inputModality='keyboard'`);
      await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await window.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
      await wait(30);
      assert(await evaluate(`document.activeElement.matches('.ai-working-tab-stop:focus-visible')`), `Stop is reachable by keyboard with visible focus: ${await evaluate('document.activeElement.outerHTML')}`);
      assert(await evaluate(`getComputedStyle(document.activeElement).boxShadow!=='none'`), 'Keyboard focus retains the shared control highlight');
      assert.equal((await metrics()).stopOpacity, '1');
      await capture('keyboard-focus');
      await evaluate(`document.querySelector('.ai-working-tab-open').focus()`);
      assert.equal((await metrics()).background, 'rgba(0, 0, 0, 0)', 'Keyboard focus also keeps the primary button transparent');
      assert.equal(await evaluate(`getComputedStyle(document.activeElement).boxShadow`), 'none', 'Keyboard focus cannot paint a nested highlight');
      await capture('keyboard-row');
      await evaluate(`document.querySelector('.ai-working-tab-stop').focus()`);
      await evaluate(`document.querySelector('.ai-working-tab-stop').click()`);
      await wait(30);
      assert.equal((await metrics()).disabled, true);
      assert.equal(await evaluate('window.selected'), 0, 'Stop does not open the tab');
      assert.equal(await evaluate('window.stopped'), 1);
      await capture('stopping');
      await evaluate('window.finishStop();undefined');
      await wait(30);
      assert.equal((await metrics()).disabled, false);
      await evaluate(`document.querySelector('.ai-working-tabs-log').click()`);
      await wait(30);
      assert.equal(await evaluate('window.logsOpened'), 1, 'Activity log action uses the supplied shared callback');
      assert.equal(await evaluate('window.selected'), 0, 'Opening logs never selects a working tab');
      assert(await evaluate(`!document.querySelector('.ai-working-tabs-popover[data-state="open"]')`), 'Opening logs closes the popup');
      await evaluate(
        `document.querySelector('.ai-working-tabs-banner').click()`,
      );
      await wait(80);
      }
      const page = new WebContentsView({
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
      window.contentView.addChildView(page);
      page.setBounds({ x: 0, y: 250, width, height: 170 });
      await page.webContents.loadURL(
        'data:text/html,<input id="form" autofocus placeholder="Your form">',
      );
      window.focus();
      page.webContents.focus();
      await page.webContents.executeJavaScript(
        `document.querySelector('input').focus()`,
      );
      await wait(100);
      assert(
        await page.webContents.executeJavaScript('document.hasFocus()'),
        'Leaving Active AI keeps native form focus',
      );
      await evaluate('window.updateActivity();undefined');
      await wait(50);
      assert(
        await page.webContents.executeJavaScript('document.hasFocus()'),
        'Background activity updates preserve native form focus',
      );
      await evaluate('window.finishActivity();undefined');
      await wait(50);
      assert(
        await page.webContents.executeJavaScript('document.hasFocus()'),
        'Finishing activity preserves native form focus',
      );
      await page.webContents.insertText('still typing');
      assert.equal(await evaluate('document.hasFocus()'), false, 'Activity never reclaims chrome document focus');
      assert.equal(
        await page.webContents.executeJavaScript(
          `document.querySelector('input').value`,
        ),
        'still typing',
      );
      window.contentView.removeChildView(page);
      page.webContents.close();
    }
    console.log(focusOnly ? 'PASS native form focus at 760/360px, light/dark: leaving activity, background updates, completion and continued typing.' : 'PASS working-page rows at 760/360px, light/dark: full-width labels, transparent pointer focus, hover/keyboard actions, stopping state and native form focus during background activity/finish.');
  } finally {
    window.destroy();
    app.quit();
  }
}).catch(error => { console.error(error); app.exit(1); });
app.on('will-quit', () => fs.rmSync(temporary, { recursive: true, force: true }));
