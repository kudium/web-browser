// Production styles and components, with disposable data and a native-menu stub.
const { app, BrowserWindow, Menu } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert/strict');
const { buildSync } = require('esbuild');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-diff-preview-'));
app.setPath('userData', path.join(directory, 'profile'));
const patch = `diff --git a/app.tsx b/app.tsx
--- a/app.tsx
+++ b/app.tsx
@@ -1,5 +1,5 @@
 import React from 'react';
 /* Shared page title
  * shown in the workspace */
-export const title = "Previous workspace title";
+export const title = "A focused workspace for reviewing code and sharing ideas with your team, with a deliberately long title to verify line wrapping";
 export const Page = () => <main>{title}</main>;
`;
buildSync({
  stdin: { loader: 'tsx', resolveDir: process.cwd(), contents: `
    import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {Theme} from '@radix-ui/themes';
    import DeveloperGitDiff from './src/components/UI/DeveloperGitDiff';
    import {DeveloperFileEditor} from './src/components/UI/DeveloperFileEditor';
    import {requestFocusedDeveloperFind} from './src/utils/developerFind';
    import {setAppearance} from './src/utils/appearance';
    import './src/renderer/index.css';
    window.menuCalls=[]; window.menuChoice=null;
    window.electron={browser:{nativeMenu:async items=>{window.menuCalls.push(items);return window.menuChoice;}}};
    const root=createRoot(document.getElementById('root'));
    window.renderDiff=(mode,appearance,text=${JSON.stringify(patch)})=>root.render(<Theme appearance={appearance}>
      <div style={{height:'100vh',display:'flex',padding:12,boxSizing:'border-box'}}>
        <DeveloperGitDiff text={text} mode={mode}/>
      </div></Theme>);
    window.requestFind=requestFocusedDeveloperFind;
    window.renderEditor=(appearance)=>{setAppearance(appearance);root.render(<Theme appearance={appearance}><div style={{height:'100vh',display:'flex',padding:12,boxSizing:'border-box'}}><DeveloperFileEditor name="app.tsx" value={'const title = "Workspace";\\nexport const Page = () => <main>{title}</main>;'} onChange={()=>{}} disabled={false} actions={[]} onError={()=>{}} wrap={false} toggleWrap={()=>{}}/></div></Theme>);};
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
const menu = async choice => {
  await run(`window.menuChoice=${JSON.stringify(choice)};document.querySelector('.developer-git-diff-code').dispatchEvent(new KeyboardEvent('keydown',{key:'F10',shiftKey:true,bubbles:true}))`);
  await wait(50);
};
const capture = async name => fs.writeFileSync(path.join(directory, `${name}.png`), (await window.capturePage()).toPNG());
(async () => {
  await app.whenReady();
  window = new BrowserWindow({ show: false, width: 900, height: 480, useContentSize: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  await window.loadFile(path.join(directory, 'index.html'));
  Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'Edit',submenu:[{id:'developer-find',label:'Find',accelerator:'CmdOrCtrl+F',click:()=>{void run('window.nativeFindCount=(window.nativeFindCount||0)+1;window.requestFind()');}}]}]));
  window.show(); window.focus(); window.webContents.focus();
  await until(`document.querySelector('.hljs-keyword')`);
  assert.equal(await run('window.menuCalls.length'), 0, 'Menus are lazy');
  for (const width of [900, 360]) {
    window.setContentSize(width, 480);
    for (const appearance of ['light', 'dark']) {
      for (const mode of ['split', 'unified']) {
        await run(`window.renderDiff(${JSON.stringify(mode)},${JSON.stringify(appearance)})`);
        await until(`document.querySelector('.developer-git-diff-shell').classList.contains(${JSON.stringify(mode)})`);
        await wait(80);
        if (await run(`!!document.querySelector('.nowrap-lines')`)) await menu('5');
        const wrapped = await run(`(()=>{const code=document.querySelector('.diff-code-insert');const viewport=document.querySelector('.developer-git-diff-code');return {height:code.clientHeight,whiteSpace:getComputedStyle(code).whiteSpace,overflow:viewport.scrollWidth-viewport.clientWidth,keyword:getComputedStyle(code.querySelector('.hljs-keyword')).color,text:getComputedStyle(code).color};})()`);
        assert.equal(wrapped.whiteSpace, 'pre-wrap');
        assert(wrapped.overflow <= 1, 'Wrapped code fits the viewport');
        assert.notEqual(wrapped.keyword, wrapped.text, 'Keywords have theme colors');
        assert(await run(`!!document.querySelector('.diff-code-edit')`), 'Word-level edits render');
        await capture(`${width}-${appearance}-${mode}-wrapped`);
        await menu('5');
        const unwrapped = await run(`(()=>{const code=document.querySelector('.diff-code-insert');const viewport=document.querySelector('.developer-git-diff-code');return {height:code.clientHeight,whiteSpace:getComputedStyle(code).whiteSpace,overflow:viewport.scrollWidth-viewport.clientWidth};})()`);
        assert.equal(unwrapped.whiteSpace, 'pre');
        assert(unwrapped.height < wrapped.height, 'Unwrapping restores a single code line');
        assert(unwrapped.overflow > 0, 'Unwrapped code scrolls horizontally');
        assert.equal(await run(`localStorage.getItem('kudiumbrowser-git-diff-wrap')`), 'false');
        await capture(`${width}-${appearance}-${mode}-unwrapped`);
        await menu('5');
        await run(`document.querySelector('.developer-git-diff-code').focus()`);
        window.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});
        window.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});
        window.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab',modifiers:['shift']});
        window.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab',modifiers:['shift']});
        await wait(50);
        await capture(`${width}-${appearance}-${mode}-focus`);
        if (mode === 'split') {
          const bounds = await run(`(()=>{const r=document.querySelector('.developer-git-before-after-divider').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+30)};})()`);
          window.webContents.sendInputEvent({type:'mouseMove', ...bounds});
          await wait(50);
          await capture(`${width}-${appearance}-${mode}-hover`);
        }
        await run(`document.querySelector('.developer-git-diff-code').focus();window.requestFind()`);
        await until(`document.querySelector('.developer-diff-search input')===document.activeElement`);
        await run(`(()=>{const input=document.querySelector('.developer-diff-search input');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(input,'EXPORT CONST');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
        await until(`document.querySelectorAll('.developer-diff-search-match').length>0`);
        assert(!(await run(`document.querySelector('.developer-diff-search').scrollWidth>document.querySelector('.developer-diff-search').clientWidth+1`)), 'Search toolbar fits narrow widths');
        await capture(`${width}-${appearance}-${mode}-search`);
        await run(`(()=>{const input=document.querySelector('.developer-diff-search input');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(input,'no matching source');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
        await until(`document.querySelector('.developer-diff-search').textContent.includes('No results')`);
        await capture(`${width}-${appearance}-${mode}-no-results`);
        await run(`document.querySelector('.developer-diff-search input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
        await until(`!document.querySelector('.developer-diff-search')`);
      }
    }
  }
  await menu('2');
  assert((await run('getSelection().toString()')).includes('export const title'));
  await menu(null);
  assert.equal(await run('window.menuCalls.at(-1)[1].enabled'), true);
  await run(`Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(new Error('Clipboard unavailable'))}})`);
  await menu('3');
  await until(`document.querySelector('[role=alert]')`);
  await capture('clipboard-error');
  await run(`window.renderDiff('unified','light','')`);
  await until(`!document.querySelector('.diff')`);
  await menu(null);
  assert.equal(await run('window.menuCalls.at(-1)[3].enabled'), false);
  await capture('empty');
  for (const width of [900,360]) {
    window.setContentSize(width,480);
    for (const appearance of ['light','dark']) {
      await run(`window.renderEditor(${JSON.stringify(appearance)})`);
      await until(`document.querySelector('.cm-content')`);
      await until(`document.querySelector('.radix-themes').classList.contains(${JSON.stringify(appearance)})`);
      await wait(100);
      await run(`document.querySelector('.cm-content').focus()`);
      window.webContents.sendInputEvent({type:'keyDown',keyCode:'f',modifiers:[process.platform==='darwin'?'meta':'control']});
      window.webContents.sendInputEvent({type:'keyUp',keyCode:'f',modifiers:[process.platform==='darwin'?'meta':'control']});
      await until(`document.querySelector('.cm-search input[name=search]')===document.activeElement`);
      Menu.getApplicationMenu().getMenuItemById('developer-find').click();
      await until(`window.nativeFindCount>0 && document.querySelector('.cm-search input[name=search]')===document.activeElement`);
      assert(await run(`window.requestFind()`), 'Native Find is handled by focused editor');
      await wait(80);
      assert(await run(`!!document.querySelector('.cm-search')`), 'Search stays open after appearance updates');
      await capture(`${width}-${appearance}-editor-search`);
      assert(!(await run(`document.querySelector('.cm-search').scrollWidth>document.querySelector('.cm-search').clientWidth+1`)), 'Editor search fits narrow widths');
      assert(await run(`(()=>{const close=document.querySelector('.cm-search button[name=close]').getBoundingClientRect();return [...document.querySelectorAll('.cm-search .cm-button,.cm-search .cm-textfield,.cm-search label')].every(node=>{const r=node.getBoundingClientRect();return r.right<=close.left||r.left>=close.right||r.bottom<=close.top||r.top>=close.bottom;});})()`), 'Close does not overlap editor search controls');
      await run(`document.querySelector('.cm-search button[name=close]').click()`);
      await until(`!document.querySelector('.cm-search')`);
    }
  }
  console.log('PASS: syntax and word-level colors, wrap/unwrap, diff search, Cmd/Ctrl+F DOM keys and native Find menu routing in the editor, horizontal scrolling, persisted preference, lazy keyboard menu, selection, empty state, hover and focus at 360/900px in light/dark. Evidence: ' + directory);
  window.destroy(); app.quit();
})().catch(error => { console.error(error); app.exit(1); });
