// Exercise native multiline editing with the real Today component and stylesheet.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const temporary = fs.mkdtempSync(
  path.join(os.tmpdir(), 'kudium-todo-multiline-'),
);
const evidence = path.resolve('release', `local-todo-multiline-${Date.now()}`);
app.setPath('userData', path.join(temporary, 'profile'));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app
  .whenReady()
  .then(async () => {
    await require('esbuild').build({
      stdin: {
        resolveDir: process.cwd(),
        loader: 'tsx',
        contents: `
import React from 'react';import {createRoot} from 'react-dom/client';import {Theme} from '@radix-ui/themes';import {TodayTodos} from './src/components/UI/TodoList';import './src/renderer/index.css';
window.requests=[];window.electron={passwordManager:async request=>{window.requests.push(request);if(window.failSave)throw Error('Could not save task');if(window.pending)await new Promise(resolve=>window.finish=resolve);return [];}};
createRoot(document.getElementById('root')).render(<Theme appearance={window.appearance}><div style={{padding:12,width:window.width,boxSizing:'border-box'}}><TodayTodos all={false}/></div></Theme>);
`,
      },
      bundle: true,
      outfile: path.join(temporary, 'renderer.js'),
      jsx: 'automatic',
      define: { 'process.env.NODE_ENV': '"production"' },
      loader: { '.png': 'dataurl', '.svg': 'dataurl' },
      plugins: [
        {
          name: 'fixture',
          setup(build) {
            build.onLoad(
              { filter: /components\/UI\/useTodoEntries\.ts$/ },
              () => ({
                loader: 'js',
                contents: `import {localDay} from '../../browser/todos';export const useTodoEntries=()=>({entries:[{id:'one',title:'First task',noteId:'list',noteTitle:'Tasks',today:localDay()}],error:''});`,
              }),
            );
            build.onLoad({ filter: /browser\/client\.ts$/ }, () => ({
              loader: 'js',
              contents:
                'export const browser={nativeMenu:async()=>undefined,confirm:async()=>true};',
            }));
          },
        },
      ],
    });
    fs.mkdirSync(evidence, { recursive: true });
    const win = new BrowserWindow({
      show: false,
      webPreferences: { sandbox: true, backgroundThrottling: false },
    });
    win.webContents.debugger.attach('1.3');
    const run = (source) => win.webContents.executeJavaScript(source);
    const until = async (source) => {
      for (let n = 0; n < 100; n++) {
        if (await run(source)) return;
        await pause(20);
      }
      throw Error('Timed out: ' + source);
    };
    const key = async (key, modifiers = 0) => {
      for (const type of ['keyDown', 'keyUp'])
        await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', {
          type,
          key,
          code: key,
          windowsVirtualKeyCode: key === 'Enter' ? 13 : 9,
          modifiers,
          ...(type === 'keyDown' && key === 'Enter'
            ? { text: '\r', unmodifiedText: '\r' }
            : {}),
        });
      await pause(40);
    };
    const text = async (text) => {
      await win.webContents.debugger.sendCommand('Input.insertText', { text });
      await pause(40);
    };
    const capture = async (name) => {
      await pause(80);
      fs.writeFileSync(
        path.join(evidence, name + '.png'),
        (await win.webContents.capturePage()).toPNG(),
      );
    };
    const fits = () =>
      run(
        `(()=>{const controls=[...document.querySelectorAll('textarea,button')];return document.documentElement.scrollWidth<=innerWidth&&controls.every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;});})()`,
      );
    try {
      for (const width of [360, 240])
        for (const appearance of ['light', 'dark']) {
          win.setContentSize(width, 500);
          fs.writeFileSync(
            path.join(temporary, 'index.html'),
            `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="renderer.css"><div id="root"></div><script>window.width=${width};window.appearance=${JSON.stringify(appearance)}</script><script src="renderer.js"></script>`,
          );
          await win.loadFile(path.join(temporary, 'index.html'));
          await until('!!document.querySelector(".todo-add textarea")');
          await capture(`${width}-${appearance}-empty`);
          await run(
            'document.querySelector(".todo-add textarea").focus();undefined',
          );
          const initial = await run(
            'document.querySelector(".todo-add textarea").getBoundingClientRect().height',
          );
          await text('Review the launch checklist');
          await key('Enter', 8);
          await text('Confirm the remaining details');
          assert.equal(
            await run('document.querySelector(".todo-add textarea").value'),
            'Review the launch checklist\nConfirm the remaining details',
          );
          assert.equal(await run('window.requests.length'), 0);
          assert(
            await run(
              `document.querySelector('.todo-add textarea').getBoundingClientRect().height>${initial}`,
            ),
          );
          assert(await fits());
          await capture(`${width}-${appearance}-add-multiline`);
          await key('Enter');
          await until(
            'window.requests.length===1&&!document.querySelector(".todo-add textarea").value',
          );
          assert.deepEqual(
            await run('window.requests.map(r=>[r.action,r.title,r.today])'),
            [
              [
                'todoAdd',
                'Review the launch checklist\nConfirm the remaining details',
                true,
              ],
            ],
          );
          await run(
            'const e=document.querySelector(".todo-title");e.focus();e.setSelectionRange(e.value.length,e.value.length);undefined',
          );
          const height = await run(
            'document.querySelector(".todo-title").getBoundingClientRect().height',
          );
          await key('Enter', 8);
          await text('Second line');
          assert.equal(
            await run('document.querySelector(".todo-title").value'),
            'First task\nSecond line',
          );
          assert.equal(await run('window.requests.length'), 1);
          assert(
            await run(
              `document.querySelector('.todo-title').getBoundingClientRect().height>${height}`,
            ),
          );
          assert(await fits());
          await capture(`${width}-${appearance}-edit-multiline`);
          await key('Enter');
          await until('window.requests.length===2');
          assert.equal(
            await run('window.requests[1].title'),
            'First task\nSecond line',
          );
          assert.equal(await run('window.requests[1].change'), 'rename');
          assert.equal(
            await run('!!document.querySelector(".notes-rich-editor")'),
            false,
          );
          await run(
            'document.querySelector(".todo-add textarea").focus();window.pending=true;undefined',
          );
          await text('Pending task');
          await key('Enter');
          await until('document.querySelector(".todo-add textarea").disabled');
          await capture(`${width}-${appearance}-pending`);
          await run('window.finish();window.pending=false;undefined');
          await until('!document.querySelector(".todo-add textarea").disabled');
          await run(
            'window.failSave=true;document.querySelector(".todo-add textarea").focus();undefined',
          );
          await text('Keep this draft');
          await key('Enter', 8);
          await text('After failure');
          await key('Enter');
          await until('!!document.querySelector("[role=alert]")');
          assert.equal(
            await run('document.querySelector(".todo-add textarea").value'),
            'Keep this draft\nAfter failure',
          );
          assert(await fits());
          await capture(`${width}-${appearance}-error`);
        }
      console.log(
        'PASS native Shift+Enter in Today creation/editing, Enter submission/save, growing fields, retained failed drafts and pending state at 360/240px in light/dark. Evidence: ' +
          evidence,
      );
    } finally {
      win.destroy();
      app.quit();
    }
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
app.once('will-quit', () =>
  fs.rmSync(temporary, { recursive: true, force: true }),
);
