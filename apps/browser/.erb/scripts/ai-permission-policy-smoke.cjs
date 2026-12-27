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
  `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('test',{mcp:(a,p)=>ipcRenderer.invoke('ai-mcp',a,p),permissions:m=>ipcRenderer.invoke('ai-permissions',m),sessions:r=>ipcRenderer.invoke('ai-external-sessions',r)});`,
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
        '<title>Permission fixture</title><button onclick="this.dataset.clicked=String(Number(this.dataset.clicked||0)+1)">Continue</button><input type="text" aria-label="Name server 1"><input type="file" aria-label="DNS zone file">',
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
  host.contentView.addChildView(view);
  view.setBounds({ x: 0, y: 0, width: 780, height: 540 });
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
  let trustConnection = false;
  let rememberAction = false;
  let holdActionReview = false;
  dialog.showMessageBox = async (_host, options) => {
    reviews.push(options);
    if (rememberAction && options.buttons?.includes('Always allow this action'))
      return { response: options.buttons.indexOf('Always allow this action'), checkboxChecked: false };
    if (trustConnection && options.buttons?.[2] === 'Always allow for this connection (Full access)')
      return { response: 2, checkboxChecked: false };
    if (holdActionReview && options.message.startsWith('Allow Limited Muse to type')) {
      return new Promise((resolve,reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), {once:true});
      });
    }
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
    const value=JSON.parse(result.content.find((item) => item.type === 'text').text);
    if(value.operationId && value.pending) {
      for(let i=0;i<100;i++) {
        const response=await client.callTool({name:'get_operation',arguments:{operationId:value.operationId}});
        assert(!response.isError,JSON.stringify(response));
        const operation=JSON.parse(response.content.find(item=>item.type==='text').text);
        if(!operation.pending) { assert.equal(operation.status,'completed',JSON.stringify(operation)); return operation.result; }
        await new Promise(resolve=>setTimeout(resolve,20));
      }
      throw new Error('Operation did not settle');
    }
    return value;
  };
  const click = async (client, label = 'Continue') => {
    const page = await call(client, 'read_page', { tabId: 'page' });
    const control = page.elements.find((item) => item.label === label);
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
  reviews.length = 0;
  const standardStage = await call(limited, 'read_page', {tabId:'page'});
  const standardButton = standardStage.elements.find(item => item.label === 'Continue');
  await call(limited, 'act', {intent:'Select Bootstrapped funding stage',steps:[{tool:'click',args:{tabId:'page',elementId:standardButton.id,snapshotId:standardStage.snapshotId}}]});
  assert.equal(reviews.length,0,'Standard interaction runs reuse the existing website/session action approval');
  assert(!reviews.some(item => item.title === 'Allow AI run'),'No generic run dialog');
  reviews.length = 0;
  for (let i = 0; i < 3; i++) await click(limited);
  assert.equal(reviews.length,0,'Standard separate tool calls reuse approved clicks even with private context');
  const separateLimited = await connect({ Authorization: `Bearer ${limitedToken}` });
  await click(separateLimited);
  assert.equal(reviews.length,1,'A separate AI session cannot inherit another session approval');
  reviews.length = 0;
  await evaluate("test.mcp('client-ceiling',{id:'limited',ceiling:'ask'})");
  await evaluate("test.mcp('client-ceiling',{id:'limited',ceiling:'standard'})");
  await click(limited);
  assert.equal(reviews.length,1,'Changing a client permission invalidates its session grant even before another action');
  reviews.length = 0;
  // A continuing connection must leave an old Standard review behind when
  // the user raises its limit. No new connection or session grant is required.
  const inputPage = await call(limited, 'read_page', {tabId:'page'});
  const nameServer = inputPage.elements.find(item => item.label === 'Name server 1');
  assert(nameServer);
  const nameserverRun = { intent:'Set kuditrust.com nameservers to viddy and wanda Cloudflare', steps:[{tool:'type',args:{tabId:'page',elementId:nameServer.id,snapshotId:inputPage.snapshotId,text:'viddy.ns.cloudflare.com'}}] };
  holdActionReview = true;
  const pendingRun = limited.callTool({name:'act',arguments:nameserverRun});
  const reviewDeadline = Date.now()+5000;
  while (!reviews.some(item => item.message.startsWith('Allow Limited Muse to type'))) {
    if(Date.now()>reviewDeadline)throw Error('Expected pending Standard run review');
    await new Promise(resolve => setTimeout(resolve,10));
  }
  const typing = reviews.find(item => item.message.startsWith('Allow Limited Muse to type'));
  assert(typing.detail.includes('Task: ' + nameserverRun.intent));
  assert(typing.detail.includes('Tab: '));
  await evaluate("test.mcp('client-ceiling',{id:'limited',ceiling:'full'})");
  const cancelledRun = await Promise.race([pendingRun, new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Stale run review did not cancel')),5000);timer.unref();})]);
  const cancelledReceipt=JSON.parse(cancelledRun.content.find(item=>item.type==='text').text);
  let settled;
  for(let i=0;i<100;i++) {
    settled=JSON.parse((await limited.callTool({name:'get_operation',arguments:{operationId:cancelledReceipt.operationId}})).content.find(item=>item.type==='text').text);
    if(!settled.pending) break;
    await new Promise(resolve=>setTimeout(resolve,20));
  }
  assert(['cancelled','failed'].includes(settled.status),'Changing permissions cancels the stale review');
  holdActionReview = false;
  reviews.length = 0;
  const freshPage = await call(limited,'read_page',{tabId:'page'});
  const freshNameServer = freshPage.elements.find(item=>item.label==='Name server 1');
  nameserverRun.steps[0].args.elementId=freshNameServer.id;
  nameserverRun.steps[0].args.snapshotId=freshPage.snapshotId;
  await call(limited,'act',nameserverRun);
  await click(limited);
  const stagePage = await call(limited,'read_page',{tabId:'page'});
  const stageButton = stagePage.elements.find(item=>item.label==='Continue');
  await call(limited,'act',{intent:'Select Bootstrapped funding stage',steps:[{tool:'click',args:{tabId:'page',elementId:stageButton.id,snapshotId:stagePage.snapshotId}}]});
  const stageAccess = await call(limited,'get_access');
  assert.equal(stageAccess.effectiveMode,'full');
  assert.equal(stageAccess.groupContextPolicy,'always-allow');
  assert.equal(reviews.length,0,'Full access on a continuing connection adds no typing, click or run prompts');
  assert.equal(await view.webContents.executeJavaScript('document.querySelector(\'input[type="text"]\').value'),'viddy.ns.cloudflare.com');
  await evaluate("test.permissions('standard')");
  // A relay can send independent tools/call requests without initializing MCP.
  const scriptReview = async (id, source = 'return 42;', intent = 'Read fixture') => {
    const client = {
      callTool: async params => {
        const response = await fetch(configuration.url, {
          method: 'POST',
          headers: {
            ...configuration.headers,
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
            'x-kudium-relay-connector': JSON.stringify({ id, name: 'Connector', ceiling: 'standard' }),
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params }),
        });
        const result = await response.json();
        assert(result.result && !result.result.isError, JSON.stringify(result));
        return result.result;
      },
    };
    const result = await call(client,'evaluate',{tabId:'page',source,intent});
    assert.equal(result.ok,true,JSON.stringify(result));
  };
  rememberAction = true;
  await scriptReview('alpha');
  rememberAction = false;
  assert.deepEqual(reviews.at(-1).buttons, ['Cancel','Run script','Always allow this action']);
  const count = reviews.length;
  await scriptReview('alpha','return 42;', 'Check fixture again');
  assert.equal(reviews.length,count);
  await scriptReview('alpha','return 43;');
  await scriptReview('beta');
  assert.equal(reviews.length,count+2);
  reviews.length = 0;
  // HTTPS is served entirely by this fixture's protocol handler.
  tab.url = 'https://x.com/compose/post';
  await view.webContents.loadURL(tab.url);
  const first = await connect(configuration.headers);
  const second = await connect(configuration.headers);
  await view.webContents.executeJavaScript(`document.body.insertAdjacentHTML('beforeend',
    '<div role="dialog"><h2>Reply</h2><article><span data-testid="tweetText">Payment information</span></article><div role="textbox" aria-label="Post your reply" contenteditable="true">Subscribe to read about payment</div><button>Reply</button></div>')`);
  trustConnection = true;
  await click(first, 'Post your reply');
  trustConnection = false;
  assert(reviews.at(-1).detail.includes('Access ends on disconnect'));
  reviews.length = 0;
  await click(first, 'Post your reply');
  await click(first, 'Reply');
  assert.equal(reviews.length, 0, 'Repeating a post on the trusted connection does not ask again');
  await view.webContents.executeJavaScript("document.querySelector('h2').textContent='Confirm payment'");
  await click(first, 'Post your reply');
  assert.deepEqual(reviews.at(-1).buttons, ['Cancel', 'Allow once', 'Always allow this action'], 'A payment still requires review');
  await view.webContents.executeJavaScript("document.querySelector('[role=dialog]').remove()");
  assert.equal((await call(first,'get_access')).effectiveMode, 'full');
  assert.equal((await call(second,'get_access')).effectiveMode, 'standard');
  assert.equal((await evaluate('test.permissions()')).mode, 'standard');
  const granted = (await evaluate('test.sessions()')).sessions.filter(s=>s.sessionFullAccess);
  assert.equal(granted.length,1);
  const changeTrust = enabled => evaluate(`test.sessions(${JSON.stringify({action:'full-access',id:granted[0].id,enabled})})`);
  reviews.length = 0;
  await click(first);
  assert.equal(reviews.length,0);
  await changeTrust(false);
  await click(first);
  assert.equal(reviews.length,1,'Revoking connection access brings reviews back');
  await changeTrust(true);
  assert.equal((await call(first,'get_access')).effectiveMode,'full');
  assert.equal((await call(second,'get_access')).effectiveMode,'standard');
  // Use the local protocol fixture for Facebook, including Muse's offset click.
  tab.url = 'https://www.facebook.com/';
  await view.webContents.loadURL(tab.url);
  const compose = (heading, extra = '') => view.webContents.executeJavaScript(`
    document.body.innerHTML = '<div role="dialog"><h2>${heading}</h2><div contenteditable="true"><span>Buy tickets and pay here</span></div>${extra}<div role="button" tabindex="0" style="width:90px;height:40px">Next</div></div>';undefined`);
  const next = async client => {
    const page = await call(client, 'read_page', {tabId:'page'});
    const target = page.elements.find(item=>item.label==='Next');
    assert(target);
    await call(client, 'click_at', {tabId:'page', snapshotId:page.snapshotId, elementId:target.id,
      x:16.6875, y:10, intent:'Continue to Kudi page post settings'});
  };
  await compose('Create post');
  reviews.length = 0;
  await next(first);
  assert.equal(reviews.length, 0, 'Full access ignores payment words in draft text on Next');
  await compose('Create post', '<button type="button">Sell something</button>');
  await next(first);
  assert.deepEqual(reviews.at(-1).buttons, ['Cancel','Allow once','Always allow this action']);
  rememberAction = true;
  await next(first);
  rememberAction = false;
  assert.equal(reviews.length, 2, 'Allow once does not grant lasting approval');
  await next(first);
  await click(first, 'Next');
  assert.equal(reviews.length, 2, 'The same connection can reuse scoped approval across click methods');
  await next(second);
  assert.equal(reviews.length, 3, 'A different connection needs its own approval');
  await compose('Post settings', '<button type="button">Sell something</button><input autocomplete="cc-number">');
  await next(first);
  assert.deepEqual(reviews.at(-1).buttons, ['Cancel','Allow once','Always allow this action'], 'Card controls still require confirmation');
  await compose('Checkout');
  await next(first);
  assert.equal(reviews.length, 5);
  assert.deepEqual(reviews.at(-1).buttons, ['Cancel','Allow once','Always allow this action']);
  await compose('Create post', '<button type="button">Sell something</button>');
  await changeTrust(false);
  await next(first);
  assert.equal(reviews.length, 6, 'Revoking trust clears the exception');
  // An unrelated label, domain and transaction also support an explicit grant.
  const otherSite = async host => {
    tab.url = 'https://' + host + '/cart';
    await view.webContents.loadURL(tab.url);
    await view.webContents.executeJavaScript(`document.body.innerHTML =
      '<form><h2>Checkout</h2><button type="button">Weiter</button></form>';undefined`);
  };
  await otherSite('orders.fixture.test');
  rememberAction = true;
  await click(first, 'Weiter');
  rememberAction = false;
  assert.match(reviews.at(-1).detail, /Always allow this action/);
  await click(first, 'Weiter');
  assert.equal(reviews.length, 7, 'Unrecognized labels can be remembered in Standard');
  await otherSite('other.fixture.test');
  await click(first, 'Weiter');
  assert.equal(reviews.length, 8, 'Matching controls on another site still ask');
  await evaluate("test.permissions('ask')");
  const ask = await connect(configuration.headers);
  await view.webContents.executeJavaScript(`document.body.innerHTML =
    '<button>Sort</button><button>Filter</button>';undefined`);
  reviews.length = 0;
  rememberAction = true;
  await click(ask, 'Sort');
  rememberAction = false;
  await click(ask, 'Sort');
  assert.equal(reviews.length, 1, 'Ask first remembers the chosen control');
  assert.equal((await call(ask,'get_access')).effectiveMode, 'ask');
  await click(ask, 'Filter');
  assert.equal(reviews.length, 2, 'A scoped approval never grants Full access');
  console.log('PASS offset clicks, arbitrary labels, transactions, site isolation, Ask first and revocation');
  console.log('PASS connection-only Full access, isolated same-name clients and settings revocation');
  console.log(
    'PASS shared permission policy: Full private-context clicks/navigation/uploads, no-op access requests, capped-client display and escalation denial, concrete-only Standard upload review, Standard repeated-action reuse and session/permission isolation, stale review cancellation, continuing Full-access nameserver typing without prompts, persisted mode.',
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
