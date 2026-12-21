// Synthetic T3 RPC server and real Kudium main/preload/MCP. No user T3 threads or paid inference.
const { app, BrowserWindow, WebContentsView, dialog } = require('electron');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  net = require('node:net'),
  http = require('node:http'),
  assert = require('node:assert/strict');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-t3-chat-'));
app.setPath('userData', root);
const browserWide = process.argv.includes('--browser-wide');
const managedGroup = process.argv.includes('--managed-group');
const managed = browserWide || managedGroup || process.argv.includes('--unlinked-group');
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
  const requests = [],
    connections = new Map(),
    subscriptions = new Map(),
    runs = new Map(),
    selectedProviders = new Map();
  let projectOverrides = { fixtureSetting: true };
  const fakeProvider = path.join(root, 'fake-provider');
  fs.writeFileSync(fakeProvider, '#!/bin/sh\nprintf "%s\\n" "$@"\n', {
    mode: 0o700,
  });
  modelServer = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify(
        req.url === '/api/projects'
          ? {
              projects: [
                {
                  id: 'project',
                  workspaceRoot: path.join(root, 'linked-project'),
                },
              ],
            }
          : { ticket: 'synthetic' },
      ),
    );
  });
  await new Promise((r) => modelServer.listen(0, '127.0.0.1', r));
  const { WebSocketServer } = require('ws');
  const sockets = new WebSocketServer({ server: modelServer });
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } =
    await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const send = (ws, frame) => ws.send(JSON.stringify(frame));
  const publish = (threadId, type, payload) => {
    const sub = subscriptions.get(threadId);
    if (sub)
      send(sub.ws, {
        _tag: 'Chunk',
        requestId: sub.id,
        values: [{ kind: 'event', event: { threadId, type, payload } }],
      });
  };
  sockets.on('connection', (ws) =>
    ws.on('message', async (raw) => {
      const f = JSON.parse(raw.toString());
      if (f._tag === 'Ping') {
        send(ws, { _tag: 'Pong' });
        return;
      }
      if (f._tag !== 'Request') return;
      requests.push(f);
      const p = f.payload,
        c = p;
      const reply = (value) =>
        send(ws, {
          _tag: 'Exit',
          requestId: f.id,
          exit: { _tag: 'Success', value },
        });
      if (f.tag === 'projects.mutate') {
        assert(managed);
        assert.equal(p.type, 'project.create');
        assert(p.workspaceRoot.includes(path.join('Kudium Workspace',browserWide ? 'Browser' : 'Groups')));
        reply({});
        return;
      }
      if (f.tag === 'orchestration.launchThread' && managed)
        assert.equal(p.runtimeMode, 'full-access');
      if (f.tag === 'server.getConfig') {
        reply({
          settings: {
            providerInstances: {
              fixture: {
                driver: 'codex',
                environment: managed ? [{ name: 'OPENAI_API_KEY', value: 'synthetic-test-only' }] : [],
                config: { binaryPath: managed ? '/bin/echo' : fakeProvider },
              },
            },
          },
          providers: [
            {
              instanceId: 'fixture',
              driver: 'codex',
              enabled: true,
              installed: true,
              status: 'ready',
              models: [{ slug: 'model' }],
            },
          ],
        });
        return;
      }
      if (f.tag === 'server.getSettings') {
        reply({ projectSettingsOverrides: { project: projectOverrides } });
        return;
      }
      if (f.tag === 'server.updateSettings') {
        const mutation = p.providerInstanceMutation;
        if (mutation?.operation === 'upsert') {
          const argv = require('node:child_process')
            .execFileSync(mutation.instance.config.binaryPath, ['--fixture'], {
              encoding: 'utf8',
            })
            .trim().split(managed ? / -c | --fixture/ : '\n');
          if (managed) {
            assert.equal(mutation.instance.environment[0].name, 'OPENAI_API_KEY');
            assert(!argv.some(arg => arg.includes('model_providers.kudium=')));
            assert(!argv.join(' ').includes('synthetic-test-only'));
            assert(!argv.some(arg => arg.endsWith('sandbox_mode="read-only"')));
            assert(argv.some(arg => arg.includes('trust_level="trusted"')));
          }
          const url = JSON.parse(
            argv
              .find((x) => x.startsWith('mcp_servers.kudium-chat.url='))
              .split('=')
              .slice(1)
              .join('='),
          );
          const header = argv.find((x) =>
            x.startsWith('mcp_servers.kudium-chat.http_headers='),
          );
          const authorization = JSON.parse(
            header.match(/"Authorization"=("[^"\n]*")/)[1],
          );
          connections.set(mutation.instanceId, {
            transport: {
              url,
              headers: [{ name: 'Authorization', value: authorization }],
            },
          });
        } else if (mutation?.operation === 'remove')
          connections.delete(mutation.instanceId);
        if (p.patch.projectSettingsOverrides?.project)
          projectOverrides = p.patch.projectSettingsOverrides.project;
        reply({});
        return;
      }
      if (f.tag === 'orchestration.launchThread') {
        selectedProviders.set(p.threadId, p.modelSelection.instanceId);
        reply({ threadId: p.threadId });
        return;
      }
      if (f.tag === 'orchestration.subscribeThread') {
        subscriptions.set(p.threadId, { ws, id: f.id });
        send(ws, {
          _tag: 'Chunk',
          requestId: f.id,
          values: [
            {
              kind: 'snapshot',
              projection: {
                thread: { id: p.threadId },
                runs: [...(runs.get(p.threadId) ? [runs.get(p.threadId)] : [])],
                turnItems: [],
                runtimeRequests: [],
                providerSessions: [],
              },
            },
          ],
        });
        return;
      }
      if (f.tag === 'orchestration.getThreadProjection') {
        reply({
          thread: { id: p.threadId },
          runs: runs.get(p.threadId) ? [runs.get(p.threadId)] : [],
          turnItems: [],
          providerSessions: [],
        });
        return;
      }
      if (f.tag === 'orchestration.dispatchCommand') {
        if (c.type === 'thread.model-selection.set')
          selectedProviders.set(c.threadId, c.modelSelection.instanceId);
        if (c.type === 'message.dispatch') {
          const run = {
            id: require('node:crypto').randomUUID(),
            threadId: c.threadId,
            userMessageId: c.messageId,
            status: 'running',
          };
          runs.set(c.threadId, run);
          publish(c.threadId, 'run.created', run);
          reply({ sequence: 1 });
          const connection = connections.get(selectedProviders.get(c.threadId));
          assert(connection?.transport);
          const headers = Object.fromEntries(
            connection.transport.headers.map((h) => [h.name, h.value]),
          );
          const client = new Client({
            name: 'Synthetic T3 provider',
            version: '1',
          });
          try {
            await client.connect(
              new StreamableHTTPClientTransport(
                new URL(connection.transport.url),
                { requestInit: { headers } },
              ),
            );
            const tools = await client.listTools();
            assert(tools.tools.some((t) => t.name === 'list_tabs'));
            const tabs = await client.callTool({
              name: 'list_tabs',
              arguments: {},
            });
            assert(JSON.stringify(tabs).includes('fixture-tab'));
            if (managed) {
              const files = await client.callTool({
                name: 'project_files',
                arguments: {fileRequest:{workspace:'current',action:'list',path:''}},
              });
              assert(!files.isError, JSON.stringify(files));
              if (browserWide && !slow) {
                const groupRequest = {name:'project_files',arguments:{tabId:'fixture-tab',fileRequest:{workspace:'group',action:'list',path:''}}};
                main.changeWorkspaceOptions({groupAccess:'off'});
                const denied = await client.callTool(groupRequest);
                assert(denied.isError && JSON.stringify(denied).includes('group file access is off'),JSON.stringify(denied));
                main.changeWorkspaceOptions({groupAccess:'ask'});
                app.once('browser-window-created', (_, modal) => {
                  assert.equal(modal.getParentWindow(), host);
                  modal.webContents.once('did-finish-load', async () => {
                    const confirmed = await modal.webContents.executeJavaScript(`
                      (() => {
                        const button = document.querySelector('button[data-response="1"]');
                        if (!button || button.textContent.trim() !== 'Allow' || !document.body.innerText.includes('Read project folder')) return false;
                        button.click();
                        return true;
                      })()`);
                    assert(confirmed);
                    reviews++;
                  });
                });
                const approved = await client.callTool(groupRequest);
                assert(!approved.isError,JSON.stringify(approved));
              }
              const temp = await client.callTool({
                name:'project_files',
                arguments:{fileRequest:{workspace:'temporary',action:'list',path:''}},
              });
              assert(!temp.isError,JSON.stringify(temp));
              const outside = await client.callTool({
                name: 'project_files',
                arguments: {fileRequest:{workspace:'current',action:'list',path:'..'}},
              });
              assert(outside.isError);
            }
            const page = await client.callTool({
              name: 'read_page',
              arguments: { tabId: 'fixture-tab' },
            });
            assert(!page.isError, JSON.stringify(page));
            if (slow) {
              started?.();
              return;
            }
            publish(c.threadId, 'turn-item.created', {
              id: 'answer',
              messageId: 'answer',
              runId: run.id,
              type: 'assistant_message',
              text: 'Browser tabs verified.',
            });
            run.status = 'completed';
            publish(c.threadId, 'run.updated', run);
          } catch (e) {
            console.error(e);
            run.status = 'failed';
            publish(c.threadId, 'run.updated', run);
          } finally {
            await client.close();
          }
          return;
        }
        if (c.type === 'run.interrupt') {
          const run = runs.get(c.threadId);
          assert.equal(c.runId, run.id);
          run.status = 'interrupted';
          publish(c.threadId, 'run.updated', run);
        }
        reply({ sequence: 1 });
        return;
      }
      reply({});
    }),
  );
  const origin = `http://127.0.0.1:${modelServer.address().port}`;
  await require('esbuild').build({
    stdin: {
      contents:
        "export {changeWorkspaceOptions} from './src/main/kudiumWorkspace';export * from './src/main/ai';export {registerSiteDeveloperLibrary} from './src/main/siteDeveloperLibrary';export {linkProjectFolder} from './src/main/developerProject';",
      resolveDir: process.cwd(),
    },
    bundle: true,
    platform: 'node',
    external: ['electron'],
    outfile: path.join(root, 'ai.cjs'),
    plugins: [
      {
        name: 'isolated-t3-access',
        setup(build) {
          build.onLoad({ filter: /\/aiT3Transport\.ts$/ }, ({ path: p }) => ({
            contents:
              fs
                .readFileSync(p, 'utf8')
                .replace(
                  'export async function t3LocalAccess(',
                  'async function unusedLocalAccess(',
                )
                .replace(
                  'export async function t3Revoke(',
                  'async function unusedRevoke(',
                ) +
              `\nexport async function t3LocalAccess(){return {origin:${JSON.stringify(origin)},token:'synthetic-test-only',sessionId:'fixture',expiresAt:Date.now()+3600000,environmentId:'fixture'};}\nexport async function t3Revoke(){}`,
            loader: 'ts',
          }));
        },
      },
    ],
  });
  fs.writeFileSync(
    path.join(root, 'preload.cjs'),
    `const {contextBridge,ipcRenderer}=require('electron');const events=[];ipcRenderer.on('ai-event',(_e,event)=>events.push(event));contextBridge.exposeInMainWorld('test',{groups:p=>ipcRenderer.invoke('ai-groups',p),settings:p=>ipcRenderer.invoke('ai-settings',p),models:p=>ipcRenderer.invoke('ai-models',p),permissions:m=>ipcRenderer.invoke('ai-permissions',m),run:p=>ipcRenderer.invoke('ai-run',p),stop:()=>ipcRenderer.invoke('ai-stop'),status:()=>ipcRenderer.invoke('ai-task-status'),sessions:()=>ipcRenderer.invoke('ai-external-sessions'),events:()=>events});`,
  );
  host = new BrowserWindow({
    show: false,
    webPreferences: {
      preload: path.join(root, 'preload.cjs'),
      contextIsolation: true,
      sandbox: false,
    },
  });
  await host.loadURL('data:text/html,T3 chat fixture');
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
  if (managedGroup) {
    const invoke = require('electron').ipcMain._invokeHandlers.get('site-developer-project');
    const result = await invoke({sender:host.webContents,senderFrame:host.webContents.mainFrame},tab.id,'workspace');
    assert(result.managed && result.available);
    assert.equal(path.basename(result.path),'Files');
  }
  if (!managed) main.linkProjectFolder(JSON.stringify(['work', 'default']), linkedFolder, {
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
  if (!managed) {
    await evaluate('test.groups(null)');
    assert(!(await evaluate(`test.models({engine:'t3'})`)).includes('fixture/model'),
      'A script launcher should be hidden in the native sandbox');
  }
  await evaluate(
    `test.groups(${browserWide ? 'null' : JSON.stringify(JSON.stringify(['work', 'default']))})`,
  );
  assert(
    (await evaluate(`test.models({engine:'t3'})`)).includes('fixture/model'),
  );
  await evaluate(
    `test.settings({endpoint:'http://localhost:11434/v1',model:'synthetic-local',engine:'t3',t3Model:'fixture/model',groupContextPolicy:'always-allow'})`,
  );
  await evaluate(`test.permissions('full')`);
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
  if (managed) {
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
  assert.equal(
    reviews,
    browserWide ? 1 : 0,
    'Browser-wide access to group files requires explicit review even with full access',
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
  await evaluate('test.stop()');
  await wait(async () => !(await evaluate('test.status()')).busy);
  assert.equal((await evaluate('test.status()')).workingTabIds.length, 0);
  assert.equal((await evaluate('test.sessions()')).sessions.length, 0);
  console.log(
    'PASS T3 RPC + real Kudium main/preload: shared tools, Full access without dialogs, streamed response, no external duplicates, Stop and released ownership.',
  );
  assert(requests.some((r) => r.payload?.type === 'run.interrupt'));
  assert.equal(connections.size, 0, 'Temporary browser connection is removed');
  assert.deepEqual(
    projectOverrides,
    { fixtureSetting: true },
    'Existing T3 project settings restored',
  );
  sockets.clients.forEach((ws) => ws.terminate());
  await new Promise((r) => sockets.close(r));
  dispose();
  view.webContents.close();
  host.destroy();
  modelServer.closeAllConnections();
  await new Promise((r) => modelServer.close(r));
  fs.rmSync(root, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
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
