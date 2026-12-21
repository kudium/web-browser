// Exercise the actual composer. The IPC fixture records submissions without inference.
module.exports = async ({ win, run, pause, capture, assert }) => {
  const click = async (selector) => {
    const pos = await run(
      `(()=>{const el=document.querySelector('${selector}'); const r=el.getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)};})()`,
    );
    win.webContents.sendInputEvent({ type: 'mouseMove', ...pos });
    await pause(100);
    for (const type of ['mouseDown', 'mouseUp'])
      win.webContents.sendInputEvent({
        type,
        button: 'left',
        clickCount: 1,
        ...pos,
      });
    await pause(150);
  };
  const typePrompt = async (text) => {
    await run(
      `(()=>{const input=document.querySelector('.ai-composer textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,${JSON.stringify(text)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
    await pause(80);
  };
  win.webContents.focus();
  for (const engine of ['opencode', 't3']) {
    await click('[aria-label="AI model"]');
    await run(
      `(()=>{const el=document.querySelector('[aria-label="AI engine"]');el.value='${engine}';el.dispatchEvent(new Event('change',{bubbles:true}));})()`,
    );
    await pause(200);
    assert.equal(await run('window.configuration.engine'), engine);
    await click('[aria-label="AI model"]');
    await run(
      "window.electron.siteDeveloper.project=async()=>{throw Error('Metadata temporarily unavailable')};window.refreshWorkspace()",
    );
    await typePrompt('Hello ' + engine);
    assert.equal(
      await run("document.querySelector('.ai-send-button').disabled"),
      false,
    );
    await capture(engine + '-enabled');
    await click('.ai-send-button');
    assert.deepEqual(await run('window.sent.map(s=>s.prompt)'), [
      'Hello ' + engine,
    ]);
    await run(
      "window.emit({type:'done',text:''});window.sent=[];window.setProject(null)",
    );
    await pause(120);
  }
  await run(
    "window.folderCalls=[];window.electron.siteDeveloper.project=async(id,action)=>{if(action==='folder')window.folderCalls.push(id);return {name:'Atlas Studio',path:'/atlas',available:true}};undefined",
  );
  await run(`window.originalChat={...window.currentChat,engineProject:{groupId:'atlas',root:'/atlas',name:'Atlas Studio'}};
    window.setProject({name:'Atlas Studio',path:'/atlas',available:true});
    window.currentChat=window.originalChat;window.updateChat(window.currentChat);undefined`);
  await typePrompt('Private project draft');
  async function chooseScope(name) {
    await click('[aria-label="AI scope"]');
    await run(
      `[...document.querySelectorAll('[role=option]')].find(el=>el.textContent.includes('${name}')).click();undefined`,
    );
    await pause(350);
  }
  await chooseScope('All groups');
  assert.equal(await run('window.currentChat.selectedId'), 'browser');
  assert.equal(await run("document.querySelector('textarea').value"), '');
  await run("window.engineScopeChanges=[];window.setFixtureTab('atlas-tab');undefined");
  await pause(180);
  assert.deepEqual(await run('window.engineScopeChanges'), []);
  assert(await run(`document.querySelector('[aria-label="AI scope"]').textContent.includes('All groups')`));
  await typePrompt('Browser-wide message');
  assert(
    await run(
      "!document.querySelector('.ai-send-button').disabled && !document.querySelector('.ai-workspace-notice') && document.querySelector('.ai-project-breadcrumb').textContent.includes('Kudium Workspace')",
    ),
  );
  await capture('browser-scope');
  assert.equal(await run("document.querySelector('.ai-project-breadcrumb button').title"),'/profile/Kudium Workspace');
  await click('.ai-project-breadcrumb button');
  assert.equal(await run('window.workspaceOpens'),1);
  assert(!await run("!!document.querySelector('.ai-engine-project')"));
  await click('.ai-send-button');
  assert.equal(await run('window.sent[0]?.conversationId'), 'browser');
  await run("window.emit({type:'done',text:''});window.sent=[];undefined");
  await pause(120);
  await chooseScope('Atlas Studio');
  assert.equal(await run('window.currentChat.selectedId'), 'first');
  assert(
    await run(
      "document.querySelector('textarea').value==='Private project draft' && !document.querySelector('.ai-send-button').disabled && window.sent.length===0",
    ),
  );
  await capture('project-scope');
  const folder = '.ai-project-breadcrumb button';
  // Background windows do not reliably receive native hover events.
  const debuggerApi = win.webContents.debugger;
  debuggerApi.attach('1.3');
  try {
    await debuggerApi.sendCommand('DOM.enable');
    await debuggerApi.sendCommand('CSS.enable');
    const {root} = await debuggerApi.sendCommand('DOM.getDocument');
    const {nodeId} = await debuggerApi.sendCommand('DOM.querySelector',{nodeId:root.nodeId,selector:folder});
    const color = () => run(`getComputedStyle(document.querySelector('${folder}')).color`);
    const initial = await color();
    await debuggerApi.sendCommand('CSS.forcePseudoState',{nodeId,forcedPseudoClasses:['hover']});
    await pause(150);
    assert.notEqual(await color(),initial);
    assert.equal(await run(`document.querySelector('${folder}').title`),'/atlas');
    await capture('folder-hover');
  } finally { debuggerApi.detach(); }
  await click(folder);
  assert.deepEqual(await run('window.folderCalls'),['atlas-tab']);
  assert(!await run("!!document.querySelector('.ai-engine-project')"));
  win.webContents.sendInputEvent({type:'mouseMove',x:1,y:1});
  win.webContents.focus();
  await run("document.querySelector('.ai-project-breadcrumb button').focus()");
  for(const type of ['keyDown','keyUp']) win.webContents.sendInputEvent({type,keyCode:'ArrowLeft'});
  await pause(100);
  assert(await run(`document.querySelector('${folder}').matches(':focus-visible')`));
  await capture('folder-focus');
};
