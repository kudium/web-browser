// Installed OpenCode, real Kudium main/preload and a synthetic local model. No paid inference.
const { app, BrowserWindow, WebContentsView, dialog } = require('electron');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  net = require('node:net'),
  http = require('node:http'),
  assert = require('node:assert/strict');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-opencode-chat-'));
app.setPath('userData', root);
const browserWide = process.argv.includes('--browser-wide');
const unlinked = browserWide || process.argv.includes('--unlinked-group');
let host, view, dispose, modelServer;
(async () => {
  await app.whenReady();
  const socket = net.createServer();
  await new Promise((r) => socket.listen(0, '127.0.0.1', r));
  const port = socket.address().port;
  await new Promise((r) => socket.close(r));
  fs.writeFileSync(
    path.join(root, 'mcp-settings.json'),
    JSON.stringify({ enabled: true, port, privateDataDisclosed: true }),
  );
  let slow = false,
    started;
  const requests = [];
  modelServer = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    assert(req.headers.authorization === 'Bearer synthetic-test-only', 'Expected configured model authorization');
    const body = JSON.parse(raw || '{}');
    requests.push(body);
    if (slow) {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.flushHeaders();
      started?.();
      return;
    }
    const name = body.tools?.find((t) =>
      t.function?.name.endsWith('_list_tabs'),
    )?.function.name;
    const hasTool = body.messages?.some((m) => m.role === 'tool');
    assert(name || hasTool, 'Browser tool must be discoverable');
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const send = (delta, finish_reason = null) =>
      res.write(
        `data: ${JSON.stringify({ id: 'chatcmpl-fixture', object: 'chat.completion.chunk', created: 1, model: 'fixture', choices: [{ index: 0, delta, finish_reason }] })}\n\n`,
      );
    if (hasTool) {
      send({ role: 'assistant', content: 'Browser tabs verified.' });
      send({}, 'stop');
    } else {
      send({
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: 'call_tabs',
            type: 'function',
            function: { name, arguments: '{}' },
          },
        ],
      });
      send({}, 'tool_calls');
    }
    res.end('data: [DONE]\n\n');
  });
  await new Promise((r) => modelServer.listen(0, '127.0.0.1', r));
  process.env.XDG_DATA_HOME = fs.realpathSync(root);
  const account = path.join(process.env.XDG_DATA_HOME, 'opencode', 'auth.json');
  fs.mkdirSync(path.dirname(account), { recursive: true });
  const fixture = JSON.stringify({ 'kudium-fixture': {type:'api',key:'synthetic-test-only'} });
  fs.writeFileSync(account, fixture, {mode:0o600});
  process.env.OPENCODE_CONFIG_CONTENT = JSON.stringify({
    provider: {
      'kudium-fixture': {
        npm: '@ai-sdk/openai-compatible',
        name: 'Fixture',
        options: {
          baseURL: `http://127.0.0.1:${modelServer.address().port}/v1`,
        },
        models: {
          fixture: {
            name: 'Fixture',
            tool_call: true,
            limit: { context: 32768, output: 4096 },
          },
        },
      },
    },
  });
  await require('esbuild').build({
    stdin: {
      contents:
        "export * from './src/main/ai';export {registerSiteDeveloperLibrary} from './src/main/siteDeveloperLibrary';export {linkProjectFolder} from './src/main/developerProject';",
      resolveDir: process.cwd(),
    },
    bundle: true,
    platform: 'node',
    external: ['electron'],
    outfile: path.join(root, 'ai.cjs'),
  });
  fs.writeFileSync(
    path.join(root, 'preload.cjs'),
    `const {contextBridge,ipcRenderer}=require('electron');const events=[];ipcRenderer.on('ai-event',(_e,event)=>events.push(event));contextBridge.exposeInMainWorld('test',{chats:p=>ipcRenderer.invoke('ai-conversations',p),groups:p=>ipcRenderer.invoke('ai-groups',p),settings:p=>ipcRenderer.invoke('ai-settings',p),models:p=>ipcRenderer.invoke('ai-models',p),permissions:m=>ipcRenderer.invoke('ai-permissions',m),run:p=>ipcRenderer.invoke('ai-run',p),stop:()=>ipcRenderer.invoke('ai-stop'),status:()=>ipcRenderer.invoke('ai-task-status'),sessions:()=>ipcRenderer.invoke('ai-external-sessions'),events:()=>events});`,
  );
  host = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(root, 'preload.cjs'),
      contextIsolation: true,
      sandbox: false,
    },
  });
  await host.loadURL('data:text/html,OpenCode chat fixture');
  view = new WebContentsView();
  await view.webContents.loadURL(
    'data:text/html,<title>Local fixture</title><button>Continue</button>',
  );
  const main = require(path.join(root, 'ai.cjs'));
  await main.initializeLocalStorage();
  const tab = {
    id: 'fixture-tab',
    name: 'Local fixture',
    sessionId: 'work',
    sessionName: 'Work',
    url: 'https://fixture.test/',
  };
  const linkedFolder = path.join(root, 'linked-project');
  fs.mkdirSync(linkedFolder);
  const disposeProject = main.registerSiteDeveloperLibrary(
    host,
    () => [tab],
    (id) => (id === tab.id ? view.webContents : undefined),
  );
  if (!unlinked) main.linkProjectFolder(JSON.stringify(['work', 'default']), linkedFolder, {
    name: 'Work',
    slug: 'work',
  });
  const disposeAI = main.registerAI(host, {
    tabs: () => [tab],
    focused: () => tab.id,
    contents: (id) => (id === tab.id ? view.webContents : undefined),
  });
  dispose = () => {
    disposeAI();
    disposeProject();
  };
  let reviews = 0;
  dialog.showMessageBox = async () => {
    reviews++;
    return { response: 1, checkboxChecked: false };
  };
  const evaluate = (code) => host.webContents.executeJavaScript(code);
  assert(
    (await evaluate(`test.models({engine:'opencode'})`)).includes(
      'kudium-fixture/fixture',
    ),
  );
  await evaluate(
    `test.settings({endpoint:'http://localhost:11434/v1',model:'synthetic-local',engine:'opencode',openCodeModel:'kudium-fixture/fixture',groupContextPolicy:'always-allow'})`,
  );
  await evaluate(`test.permissions('full')`);
  await evaluate(
    `test.groups(${browserWide ? 'null' : JSON.stringify(JSON.stringify(['work', 'default']))})`,
  );
  const processes = require('node:child_process');
  const originalSpawn = processes.spawn;
  let launches = 0;
  processes.spawn = function(command, args, ...rest) {
    if (args.includes('serve')) {
      assert.notEqual(command, '/usr/bin/sandbox-exec', 'Full access should use the installed provider directly');
      launches++;
    }
    return originalSpawn.call(this,command,args,...rest);
  };
  await evaluate(
    `test.run('List browser tabs using list_tabs, then say Browser tabs verified.')`,
  );
  const wait = async (predicate) => {
    for (let i = 0; i < 200; i++) {
      const value = await predicate();
      if (value) return value;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('Chat did not settle');
  };
  await wait(async () => {
    const e = await evaluate('test.events()');
    if (e.some((e) => e.type === 'error'))
      throw new Error(JSON.stringify(e.filter((e) => e.type === 'error')));
    return e.some((e) => e.type === 'done');
  });
  if (unlinked) {
    const base = path.join(root,'Kudium Workspace',browserWide ? 'Browser' : 'Groups');
    const scope = browserWide ? base : path.join(base,fs.readdirSync(base)[0]);
    assert.equal(fs.readdirSync(path.join(scope,'Chats')).length,1);
  }
  const events = await evaluate('test.events()');
  assert(
    events.some(
      (e) => e.type === 'message' && e.text === 'Browser tabs verified.',
    ),
  );
  assert(
    requests.some((r) =>
      r.messages?.some(
        (m) => m.role === 'tool' && JSON.stringify(m).includes('fixture-tab'),
      ),
    ),
  );
  assert.equal(
    reviews,
    0,
    'Full access must use the shared policy without extra prompts',
  );
  assert.equal(
    (await evaluate('test.sessions()')).sessions.length,
    0,
    'Managed chat must not create external AI sessions',
  );
  slow = true;
  const ready = new Promise((r) => {
    started = r;
  });
  await evaluate(`test.run('Keep working until I stop.')`);
  await ready;
  processes.spawn = originalSpawn;
  assert.equal(launches,1,'Both turns should use the same signed-in server');
  await evaluate('test.stop()');
  await wait(async () => !(await evaluate('test.status()')).busy);
  assert.equal((await evaluate('test.status()')).workingTabIds.length, 0);
  assert.equal((await evaluate('test.sessions()')).sessions.length, 0);
  if (!unlinked) {
    const original = await evaluate("test.chats({action:'list'})");
    const switchTo = async (id,groupId,draft) => {
      await evaluate(`test.groups(${JSON.stringify(groupId)})`);
      return evaluate(`test.chats(${JSON.stringify({action:'workspace',id,groupId,draft})})`);
    };
    const wide = await switchTo(original.selectedId,null,'Private project draft');
    assert.notEqual(wide.selectedId,original.selectedId);
    assert.equal(wide.draft,'');
    assert.equal(wide.history.length,0);
    slow=false;
    await evaluate("test.run('List browser tabs using list_tabs, then say Browser tabs verified.')");
    await wait(async()=> (await evaluate('test.events()')).filter(e=>e.type==='message' && e.text==='Browser tabs verified.').length===2);
    await wait(async()=> !(await evaluate('test.status()')).busy);
    const browserChat=await evaluate("test.chats({action:'list'})");
    assert.equal(browserChat.engineProject.groupId,'kudium:browser');
    assert(browserChat.engineProject.root.includes('/Kudium Workspace/Browser/Chats/'));
    const back=await switchTo(wide.selectedId,original.engineProject.groupId,'Browser draft');
    assert.equal(back.selectedId,original.selectedId);
    assert.equal(back.draft,'Private project draft');
    assert.deepEqual(back.engineProject,original.engineProject);
    assert.equal((await switchTo(back.selectedId,null,back.draft)).draft,'Browser draft');
  }
  console.log(
    'PASS real OpenCode chat: shared tools, Full access without dialogs, streamed response, no external duplicates, Stop and released ownership.',
  );
  dispose();
  view.webContents.close();
  host.destroy();
  assert.equal(fs.readFileSync(account,'utf8'), fixture);
  modelServer.closeAllConnections();
  await new Promise((r) => modelServer.close(r));
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 100 });
  app.exit(0);
})().catch((error) => {
  console.error(error);
  dispose?.();
  view?.webContents.close();
  host?.destroy();
  modelServer?.closeAllConnections();
  modelServer?.close();
  app.exit(1);
});
