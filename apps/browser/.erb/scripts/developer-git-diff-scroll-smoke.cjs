// Disposable Electron check of full-context diffs with the production stylesheet.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert/strict');
const { buildSync } = require('esbuild');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-diff-scroll-'));
app.setPath('userData', path.join(directory, 'profile'));
const lines = Array.from({ length: 120 }, (_, i) => ` context line ${i + 1}`);
lines.splice(79, 1, '-old second change', '+new second change');
lines.splice(39, 1, '-old first change', '+new first change');
const patch = `diff --git a/context.txt b/context.txt\n--- a/context.txt\n+++ b/context.txt\n@@ -1,120 +1,120 @@\n${lines.join('\n')}\n`;
buildSync({
  stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {Theme} from '@radix-ui/themes';
    import DeveloperGitDiff from './src/components/UI/DeveloperGitDiff';
    import './src/renderer/index.css';
    const root=createRoot(document.getElementById('root'));
    window.renderDiff=(mode,appearance)=>root.render(<Theme appearance={appearance}>
      <div style={{height:'100vh',display:'flex',padding:12,boxSizing:'border-box'}}>
        <DeveloperGitDiff text={${JSON.stringify(patch)}} mode={mode} />
      </div></Theme>);
    window.renderDiff('split','dark');
  ` },
  bundle: true, platform: 'browser', outfile: path.join(directory, 'fixture.js'),
  loader: { '.woff2': 'dataurl', '.svg': 'dataurl', '.png': 'dataurl' },
});
fs.writeFileSync(path.join(directory, 'index.html'), '<link rel="stylesheet" href="fixture.css"><div id="root"></div><script src="fixture.js"></script>');
let window;
const run = code => window.webContents.executeJavaScript(code);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async code => {
  for (let i = 0; i < 50; i++) {
    if (await run(`Boolean(${code})`)) return;
    await wait(40);
  }
  throw new Error('Timeout: ' + code);
};
const visible = text => run(`(()=>{
  const viewport=document.querySelector('.developer-git-diff-code').getBoundingClientRect();
  return [...document.querySelectorAll('.diff-code')].some(node=>{
    const bounds=node.getBoundingClientRect();
    return node.textContent.includes(${JSON.stringify(text)}) && bounds.top>=viewport.top && bounds.bottom<=viewport.bottom;
  });
})()`);
(async () => {
  await app.whenReady();
  window = new BrowserWindow({ show: false, width: 900, height: 480, useContentSize: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  await window.loadFile(path.join(directory, 'index.html'));
  window.show();
  window.focus();
  window.webContents.focus();
  for (const width of [900, 360]) {
    window.setContentSize(width, 480);
    for (const appearance of ['light', 'dark']) {
      for (const mode of ['split', 'unified']) {
        await run(`window.renderDiff(${JSON.stringify(mode)},${JSON.stringify(appearance)})`);
        await until(`document.querySelector('.developer-git-diff-shell').classList.contains(${JSON.stringify(mode)})`);
        await wait(80);
        await run(`document.querySelector('.developer-git-diff-code').scrollTop=0;window.renderDiff(${JSON.stringify(mode === 'split' ? 'unified' : 'split')},${JSON.stringify(appearance)})`);
        await until(`!document.querySelector('.developer-git-diff-shell').classList.contains(${JSON.stringify(mode)})`);
        await run(`window.renderDiff(${JSON.stringify(mode)},${JSON.stringify(appearance)})`);
        await until(`document.querySelector('.developer-git-diff-shell').classList.contains(${JSON.stringify(mode)})`);
        assert(await visible('new first change'), 'Opening focuses the first change');
        assert(await run(`document.querySelector('.developer-git-diff-code').scrollTop>0`));
        fs.writeFileSync(path.join(directory, `${width}-${appearance}-${mode}-changes.png`), (await window.capturePage()).toPNG());
        await run(`document.querySelector('.developer-git-diff-code').scrollTop=0`);
        assert(await visible('context line 1'), 'Beginning of file is scrollable');
        await run(`(()=>{const viewport=document.querySelector('.developer-git-diff-code');viewport.scrollTop=viewport.scrollHeight;viewport.focus();})()`);
        assert(await visible('context line 120'), 'End of file is scrollable');
        assert(await run(`document.activeElement.getAttribute('aria-label')==='File diff'`), 'Keyboard focus reaches the scroll region');
        const bottom = await run(`document.querySelector('.developer-git-diff-code').scrollTop`);
        window.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'PageUp' });
        window.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'PageUp' });
        await until(`document.querySelector('.developer-git-diff-code').scrollTop<${bottom}`);
        fs.writeFileSync(path.join(directory, `${width}-${appearance}-${mode}.png`), (await window.capturePage()).toPNG());
      }
    }
  }
  console.log('PASS: first-change focus, full-file scrolling and keyboard navigation in both layouts at 360/900px in light/dark. Evidence: ' + directory);
  window.destroy();
  app.quit();
})().catch(error => { console.error(error); app.exit(1); });
