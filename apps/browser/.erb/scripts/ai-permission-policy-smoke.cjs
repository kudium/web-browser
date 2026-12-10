// Real main-process policy and official MCP clients, synthetic pages/files only.
const {
  app,
  BrowserWindow,
  WebContentsView,
  dialog,
  session,
} = require('electron');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const {
  StreamableHTTPClientTransport,
} = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  net = require('net'),
  assert = require('assert');
const root = fs.mkdtempSync(
  path.join(os.tmpdir(), 'kudium-permission-policy-'),
);
app.setPath('userData', root);
const build = require('esbuild').build({
  entryPoints: ['src/main/ai.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron'],
  outfile: path.join(root, 'ai.cjs'),
  plugins: [
    {
      name: 'review-response',
      setup(build) {
        build.onLoad({ filter: /\/dialogs\.ts$/ }, () => ({
          contents:
            "export async function showBrowserDialog(host,options){return require('electron').dialog.showMessageBox(host,options);} export function websitePermissionDialog(){throw new Error('Unexpected website permission');}",
          loader: 'ts',
        }));
      },
    },
  ],
});
fs.writeFileSync(
  path.join(root, 'preload.cjs'),
  `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('test',{mcp:(a,p)=>ipcRenderer.invoke('ai-mcp',a,p),permissions:m=>ipcRenderer.invoke('ai-permissions',m),sessions:()=>ipcRenderer.invoke('ai-external-sessions')});`,
);
let host, view, dispose;
const clients = [];
(async () => {
  await build;
  await app.whenReady();
  const socket = net.createServer();
  await new Promise((resolve) => socket.listen(0, '127.0.0.1', resolve));
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const limitedToken = 'f'.repeat(64);
  fs.writeFileSync(
    path.join(root, 'mcp-settings.json'),
    JSON.stringify({
      enabled: true,
      port,
      privateDataDisclosed: true,
      clients: [
        {
          id: 'limited',
          name: 'Limited Muse',
          token: limitedToken,
          ceiling: 'standard',
          createdAt: Date.now(),
        },
      ],
    }),
  );
  await session.defaultSession.protocol.handle(
    'https',
    () =>
      new Response(
        '<title>Permission fixture</title><button onclick="this.dataset.clicked=String(Number(this.dataset.clicked||0)+1)">Continue</button><input type="text" aria-label="Name"><input type="file" aria-label="DNS zone file">',
        { headers: { 'Content-Type': 'text/html' } },
      ),
  );
  const url = 'https://permission.fixture.test/';
  host = new BrowserWindow({
    show: false,
    webPreferences: { preload: path.join(root, 'preload.cjs') },
  });
  await host.loadURL('data:text/html,Permission policy fixture');
  view = new WebContentsView({
    webPreferences: { sandbox: true, contextIsolation: true },
  });
  await view.webContents.loadURL(url);
  const main = require(path.join(root, 'ai.cjs'));
  await main.initializeLocalStorage();
  const tab = {
    id: 'page',
    name: 'Permission fixture',
    sessionId: 'work',
    sessionName: 'Work',
    sessionSlug: 'work',
    url,
    icon: '',
  };
  dispose = main.registerAI(host, {
    tabs: () => [tab],
    focused: () => tab.id,
    contents: (id) => (id === tab.id ? view.webContents : undefined),
  });
  const reviews = [];
  dialog.showMessageBox = async (_host, options) => {
    reviews.push(options);
    return { response: 1, checkboxChecked: false };
  };
  const evaluate = (code) => host.webContents.executeJavaScript(code);
  await evaluate("test.permissions('full')");
  const configuration = (await evaluate("test.mcp('connection')")).mcpServers
    .kudiumbrowser;
  const connect = async (headers) => {
    const client = new Client({ name: 'Muse', version: '1' });
    clients.push(client);
    await client.connect(
      new StreamableHTTPClientTransport(new URL(configuration.url), {
        requestInit: { headers },
      }),
    );
    return client;
  };
  const full = await connect(configuration.headers);
  const call = async (client, name, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    assert(!result.isError, JSON.stringify(result));
    return JSON.parse(result.content.find((item) => item.type === 'text').text);
  };
  const click = async (client) => {
    const page = await call(client, 'read_page', { tabId: 'page' });
    const control = page.elements.find((item) => item.label === 'Continue');
    assert(control, 'Fixture button is visible');
    return call(client, 'click', {
      tabId: 'page',
      elementId: control.id,
      snapshotId: page.snapshotId,
    });
  };
  for (let i = 0; i < 3; i++) await click(full);
  assert.equal(
    reviews.length,
    0,
    'Full access does not prompt after a persisted private-context marker',
  );
  const interactionPage = await call(full, 'read_page', { tabId: 'page' });
  const interactionButton = interactionPage.elements.find(
    (item) => item.label === 'Continue',
  );
  await call(full, 'act', {
    intent: 'Create URL rewrite rule',
    steps: [
      {
        tool: 'click',
        args: {
          tabId: 'page',
          elementId: interactionButton.id,
          snapshotId: interactionPage.snapshotId,
        },
      },
      { tool: 'read_page', args: { tabId: 'page' } },
    ],
  });
  assert.equal(
    reviews.length,
    0,
    'Full interaction runs add no Allow run or Allow action prompt',
  );
  await call(full, 'request_access', {
    mode: 'full',
    reason: 'Continue the authorized task',
  });
  assert.equal(
    reviews.length,
    0,
    'Requesting the already effective mode is a no-op',
  );
  await call(full, 'navigate', {
    tabId: 'page',
    url: 'https://second.permission.fixture.test/',
  });
  assert.equal(
    reviews.length,
    0,
    'Full navigation does not inherit private-context action reviews',
  );
  tab.url = 'https://second.permission.fixture.test/';
  const anotherFull = await connect(configuration.headers);
  await click(anotherFull);
  assert.equal(
    reviews.length,
    0,
    'A new Full-access connection adds no click approval',
  );
  const limited = await connect({ Authorization: `Bearer ${limitedToken}` });
  await click(limited);
  assert.equal(
    reviews.length,
    1,
    'An explicitly capped client still uses Standard',
  );
  const status = (await evaluate('test.sessions()')).sessions.find(
    (item) => item.name === 'Limited Muse',
  );
  assert.equal(status.accessMode, 'standard');
  assert.equal(status.accessLimit, 'Client permission ceiling');
  const blocked = await limited.callTool({
    name: 'request_access',
    arguments: { mode: 'full', reason: 'Continue the task' },
  });
  assert(blocked.isError);
  assert.equal(
    reviews.length,
    1,
    'A request above the client ceiling adds no futile permission dialog',
  );
  const file = path.join(root, 'dns-zone.txt');
  fs.writeFileSync(file, 'example.test. 300 IN A 192.0.2.1');
  const page = await call(full, 'read_page', { tabId: 'page' });
  const input = page.elements.find((item) => item.label === 'DNS zone file');
  assert(input);
  const steps = [
    {
      tool: 'upload_files',
      args: {
        tabId: 'page',
        elementId: input.id,
        snapshotId: page.snapshotId,
        paths: [file],
      },
    },
    { tool: 'read_page', args: { tabId: 'page' } },
  ];
  await call(full, 'act', { intent: 'Import the DNS zone file', steps });
  assert.equal(
    reviews.length,
    1,
    'Full upload runs add neither generic nor action approval',
  );
  await call(limited, 'act', { intent: 'Import the DNS zone file', steps });
  assert(
    !reviews.some((item) => item.title === 'Allow AI run'),
    'Standard upload-only runs keep concrete upload review without a generic run prompt',
  );
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(root, 'ai-composer.json'), 'utf8'))
      .accessMode,
    'full',
    'The shared mode writer persists the setting',
  );
  console.log(
    'PASS shared permission policy: Full private-context clicks/navigation/uploads, no-op access requests, capped-client display and escalation denial, concrete-only Standard upload review, persisted mode.',
  );
  await Promise.all(clients.map((client) => client.close()));
  dispose();
  view.webContents.close();
  host.destroy();
  fs.rmSync(root, { recursive: true, force: true });
  app.exit(0);
})().catch(async (error) => {
  console.error(error);
  await Promise.allSettled(clients.map((client) => client.close()));
  dispose?.();
  view?.webContents.close();
  host?.destroy();
  app.exit(1);
});
