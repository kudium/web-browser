// Full production workspace, including the extension column and shared Panels host.
const { WebContentsView } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async ({ main, evaluate, runtimeDir, out, url }) => {
  const run = code => evaluate(main, code);
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async code => {
    for (let i = 0; i < 100; i++) {
      if (await run(code)) return;
      await wait(50);
    }
    throw new Error('Recent panel timeout: ' + code);
  };
  await run(`window.electron.browser.preferences('update',{setupCompleted:true,writeBrowserInstructions:false})`);
  const tabs = ['one', 'two', 'three'].map(id => ({
    id: 'recent-' + id, sessionId: 'recent-group-' + id, sessionName: 'Atlas ' + id,
    spaceId: 'default', name: 'Atlas ' + id, customName: 'Atlas ' + id,
    url: url + '/theme-fixture', icon: '',
  }));
  await run(`localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','recent-one');undefined`);
  await main.reload();
  await until(`!!document.querySelector('[aria-label="Toggle Developer sidebar"]')`);
  await run(`[...document.querySelectorAll('button')].find(n=>n.textContent.trim()==='Skip tour')?.click();undefined`);
  for (const id of ['two', 'three']) {
    await run(`window.electron.browser.command({id:'',action:'open-reference',url:'kudium://tab/recent-${id}?group=recent-group-${id}&space=default'});undefined`);
    await until(`localStorage.getItem('user_last_app_id')==='recent-${id}'`);
  }
  const api = require(path.join(runtimeDir, 'electronBrowser.js'));
  const host = api.sidebarPanelsFor(main);
  let view;
  host.register({
    info: { id: 'recent-fixture-extension', title: 'Atlas extension', kind: 'extension' },
    contentKey: 'recent-fixture-v1',
    createView: () => {
      view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true } });
      void view.webContents.loadURL('data:text/html,<input value="Retained extension draft">');
      return view;
    },
  });
  await host.activate('recent-fixture-extension');
  const native = `document.querySelector('.sidebar-page-column[data-sidebar-page^="native-"]:not([hidden])')`;
  await until(`!!${native}?.querySelector('[aria-label="Sidebar panel"]')`);
  await run(`${native}.querySelector('[aria-label="Sidebar panel"]').click();undefined`);
  await until(`!!document.querySelector('.group-picker-option-row [aria-label="Pin Recent tabs"]')`);
  fs.writeFileSync(path.join(out, 'recent-native-picker.png'), (await main.capturePage()).toPNG());
  await run(`document.querySelector('.group-picker-option-row [aria-label="Pin Recent tabs"]').click();undefined`);
  await until(`!!${native}?.querySelector('.pinned-panel-tab-select')`);
  await run(`[...document.querySelectorAll('.group-picker-option-row [role="option"]')].find(n=>n.textContent.includes('Recent tabs')).click();undefined`);
  const recent = `document.querySelector('[data-sidebar-page="panels"] .recent-tabs-panel')`;
  await until(`!!${recent} && !${recent}.hidden`);
  assert.equal(await view.webContents.executeJavaScript(`document.querySelector('input').value`), 'Retained extension draft');
  for (const width of [1160, 760]) for (const appearance of ['light', 'dark']) {
    main.setSize(width, 700);
    await run(`localStorage.setItem('kudiumbrowser-appearance',${JSON.stringify(appearance)});window.dispatchEvent(new Event('kudiumbrowser-appearance-change'));undefined`);
    await wait(200);
    const shared = `document.querySelector('[data-sidebar-page="panels"]')`;
    await run(`${shared}.querySelector('[aria-label="Sidebar panel"]').click();undefined`);
    await until(`!!document.querySelector('.group-picker-option-row [role="option"]')`);
    await run(`[...document.querySelectorAll('.group-picker-option-row [role="option"]')].find(n=>n.textContent.includes('Autofill')).click();undefined`);
    await until(`!!${shared}.querySelector('.autofill-panel') && ${recent}.hidden`);
    await run(`[...${native}.querySelectorAll('.pinned-panel-tab-select')].find(n=>n.textContent==='Recent tabs').click();undefined`);
    await until(`!${recent}.hidden`);
    await wait(250);
    assert(await run(`!${recent}.hidden && ${recent}.getBoundingClientRect().height > 0 && !${recent}.closest('[hidden]')`), 'Recent remains visibly selected after the next paint');
    assert(await run(`[...${native}.querySelectorAll('.pinned-panel-tab-select')].some(n=>n.textContent==='Recent tabs')`));
    assert.equal(view.webContents.isDestroyed(), false);
    fs.writeFileSync(path.join(out, `recent-native-${width}-${appearance}.png`), (await main.capturePage()).toPNG());
    await until(`${recent}.querySelectorAll('.recent-tabs-row').length===3`);
    const order = () => run(`[...${recent}.querySelectorAll('.recent-tabs-copy > span')].map(n=>n.textContent)`);
    const before = await order();
    const target = before[before.length - 1];
    const point = await run(`(()=>{const row=[...${recent}.querySelectorAll('.recent-tabs-row')].find(n=>n.querySelector('.recent-tabs-copy > span').textContent===${JSON.stringify(target)}),r=row.getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};})()`);
    main.focus(); main.webContents.focus();
    main.webContents.sendInputEvent({type:'mouseMove',...point}); await wait(100);
    assert(await run(`${recent}.matches(':hover')`), 'The native pointer is inside Recent tabs before clicking');
    await run(`window.recentInteractionEvents=[];for(const type of ['mouseenter','mouseleave','focusin','focusout'])${recent}.addEventListener(type,event=>window.recentInteractionEvents.push({type,related:event.relatedTarget?.className}));undefined`);
    main.webContents.sendInputEvent({type:'mouseDown',button:'left',clickCount:1,...point});
    main.webContents.sendInputEvent({type:'mouseUp',button:'left',clickCount:1,...point});
    const targetId = tabs.find(tab=>tab.customName===target).id;
    await until(`localStorage.getItem('user_last_app_id')===${JSON.stringify(targetId)}`);
    await wait(200);
    const after = await order();
    if (JSON.stringify(after)!==JSON.stringify(before)) console.log({width,appearance,point,events:await run('window.recentInteractionEvents'),hover:await run(`${recent}.matches(':hover')`),active:await run('document.activeElement.outerHTML.slice(0,200)')});
    assert.deepEqual(after, before, 'Native row click preserves the list under the pointer');
    fs.writeFileSync(path.join(out, `recent-stable-${width}-${appearance}.png`), (await main.capturePage()).toPNG());
    main.webContents.sendInputEvent({type:'mouseMove',x:20,y:120});
    await run(`document.querySelector('[aria-label="Toggle sidebar panels"]').focus();undefined`);
    await until(`${recent}.querySelector('.recent-tabs-copy > span').textContent===${JSON.stringify(target)}`);
  }
  console.log('PASS: Recent tabs is available and pinnable in extension columns, opens the shared host, restores after Autofill, and retains the native extension. Artifacts: ' + out);
};
