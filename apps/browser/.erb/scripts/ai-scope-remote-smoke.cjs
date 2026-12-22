// Real Electron + official MCP client. Disposable profile, no live account or provider.
const {
  app,
  BrowserWindow,
  WebContentsView,
  ipcMain,
  dialog,
} = require('electron');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const {
  StreamableHTTPClientTransport,
} = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  http = require('http'),
  net = require('net'),
  assert = require('assert');
const root = fs.mkdtempSync(
  path.join(os.tmpdir(), 'kudiumbrowser-group-scope-'),
);
app.setPath('userData', root);
require('esbuild').buildSync({
  stdin: {
    contents: "export * from './src/main/ai'; export {linkProjectFolder} from './src/main/developerProject';",
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'node',
  external: ['electron'],
  outfile: path.join(root, 'ai.cjs'),
});
fs.writeFileSync(
  path.join(root, 'preload.cjs'),
  `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('test',{permissions:m=>ipcRenderer.invoke('ai-permissions',m),groups:g=>ipcRenderer.invoke('ai-groups',g),mcp:(a,p)=>ipcRenderer.invoke('ai-mcp',a,p),settings:p=>ipcRenderer.invoke('ai-settings',p),run:p=>ipcRenderer.invoke('ai-run',p),status:()=>ipcRenderer.invoke('ai-task-status'),resume:()=>ipcRenderer.invoke('ai-resume'),tasks:()=>ipcRenderer.invoke('ai-tasks','list'),activityLog:()=>ipcRenderer.invoke('ai-activity-log'),clearActivityLog:()=>ipcRenderer.invoke('ai-activity-log','clear'),chats:p=>ipcRenderer.invoke('ai-conversations',p),externalSessions:p=>ipcRenderer.invoke('ai-external-sessions',p)});`,
);
let host, dispose, client, server;
// A reviewed action answers with a pending receipt; poll it like a real client.
const settle = async (owner, request) => {
  let result = await owner.callTool(request);
  for (let i = 0; i < 200 && !result.isError; i++) {
    const text = result.content.find((item) => item.type === 'text')?.text;
    let value;
    try { value = JSON.parse(text); } catch { return result; }
    if (!value?.operationId || value.tool !== request.name) return result;
    if (!value.pending) {
      return value.error
        ? { isError: true, content: [{ type: 'text', text: JSON.stringify(value.error) }] }
        : { content: [{ type: 'text', text: JSON.stringify(value.result) }] };
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
    result = await owner.callTool({ name: 'get_operation', arguments: { operationId: value.operationId } });
  }
  return result;
};
const views = new Map();
let approval = 0,
  approved = false,
  builtInScopes = [];
(async () => {
  await app.whenReady();
  server = http.createServer((req, res) => {
    if (req.url === '/v1/chat/completions') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        res.setHeader('Content-Type', 'application/json');
        const message =
          builtInScopes.length && JSON.parse(body).tools?.length
            ? {
                role: 'assistant',
                tool_calls: [
                  {
                    id: 'scope-' + builtInScopes.length,
                    type: 'function',
                    function: {
                      name: 'set_scope',
                      arguments: JSON.stringify({
                        groupId: builtInScopes.shift(),
                      }),
                    },
                  },
                ],
              }
            : { role: 'assistant', content: 'Fixture answer without tools' };
        res.end(
          JSON.stringify({
            choices: [
              {
                message,
                finish_reason: message.tool_calls ? 'tool_calls' : 'stop',
              },
            ],
          }),
        );
      });
      return;
    }
    res.end('<title>Fixture</title><button>Apply</button>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const tabs = [
    {
      id: 'work-tab',
      name: 'GitHub',
      sessionId: 'work',
      sessionName: 'Work',
      sessionSlug: 'work',
      url,
      icon: '',
    },
    {
      id: 'home-tab',
      name: 'Mail',
      sessionId: 'home',
      sessionName: 'Home',
      sessionSlug: 'home',
      url,
      icon: '',
    },
  ];
  host = new BrowserWindow({
    show: false,
    webPreferences: { preload: path.join(root, 'preload.cjs') },
  });
  for (const tab of tabs) {
    const view = new WebContentsView();
    views.set(tab.id, view);
    await view.webContents.loadURL(url);
  }
  await require(path.join(root, 'ai.cjs')).initializeLocalStorage();
  dispose = require(path.join(root, 'ai.cjs')).registerAI(host, {
    tabs: () => tabs,
    focused: () => 'home-tab',
    contents: (id) => views.get(id)?.webContents,
    createTab: async (item) => {
      tabs.push(item);
      const view = new WebContentsView();
      views.set(item.id, view);
      return view.webContents;
    },
  });
  let lastReview;
  dialog.showMessageBox = async (_owner, options) => {
    lastReview = options;
    approval++;
    return { response: approved ? 1 : 0 };
  };
  await host.loadURL('data:text/html,fixture');
  const evaluate = (code) => host.webContents.executeJavaScript(code);
  const savePolicy = async (policy) => {
    const saved = await evaluate('test.settings()');
    return evaluate(
      `test.settings(${JSON.stringify({ endpoint: saved.endpoint, model: saved.model, remember: saved.remembered, groupContextPolicy: policy })})`,
    );
  };
  assert.equal(
    (await evaluate('test.settings()')).groupContextPolicy,
    'always-allow',
  );
  await savePolicy('ask-every-time');
  const all = await evaluate('test.groups()');
  assert.equal(all.groupId, null);
  assert.equal(all.groups.length, 2);
  const work = all.groups.find((g) => g.slug === 'work').id;
  await evaluate(`test.groups(${JSON.stringify(work)})`);
  const reserve = net.createServer();
  await new Promise((r) => reserve.listen(0, '127.0.0.1', r));
  const port = reserve.address().port;
  await new Promise((r) => reserve.close(r));
  await evaluate(`test.mcp('update',{enabled:true,port:${port}})`);
  const connection = (await evaluate("test.mcp('connection')")).mcpServers
    .kudiumbrowser;
  client = new Client({ name: 'scope-fixture', version: '1' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(connection.url), {
      requestInit: { headers: connection.headers },
    }),
  );
  const call = (name, args = {}) => settle(client, { name, arguments: args });
  const data = (result) =>
    JSON.parse(result.content.find((c) => c.type === 'text').text);
  const tools = (await client.listTools()).tools.map((t) => t.name);
  ['list_groups', 'set_scope', 'resolve_reference'].forEach((t) =>
    assert(tools.includes(t)),
  );
  approved = true;
  assert.equal(data(await call('set_scope', { groupId: work })).groupId, work);
  approval = 0;
  approved = false;
  assert.equal(data(await call('list_tabs')).length, 1);
  assert.equal(
    data(await call('read_page')).elements[0].label,
    'Apply',
    'Implicit targeting must stay within Work despite Home focus',
  );
  for (const name of [
    'read_page',
    'screenshot',
    'select_tab',
    'navigate',
    'new_tab',
    'close_tab',
    'list_frames',
    'list_downloads',
  ])
    assert(
      (await call(name, { tabId: 'home-tab', url })).isError,
      `${name} escaped scope`,
    );
  assert(
    (await call('resolve_reference', { reference: '@home/mail' })).isError,
  );
  assert.equal(
    data(await call('resolve_reference', { reference: '@work/github' })).tabId,
    'work-tab',
  );
  assert((await call('set_scope', { groupId: null })).isError);
  assert.equal(approval, 1);
  assert.equal(data(await call('list_tabs')).length, 1);
  approved = true;
  assert.equal(data(await call('set_scope', { groupId: null })).groupId, null);
  assert.equal(data(await call('list_tabs')).length, 2);
  assert.equal(
    (await evaluate('test.groups()')).groupId,
    work,
    'External scope must not change the built-in picker',
  );
  await evaluate(`test.groups(${JSON.stringify(work)})`);
  await call('set_scope', { groupId: work });
  await evaluate("test.permissions('full')");
  await savePolicy('always-allow');
  approved = false;
  const beforeFull = approval;
  assert.equal(data(await call('get_access')).effectiveMode, 'full');
  assert.equal(data(await call('set_scope', { groupId: null })).groupId, null);
  assert.equal(data(await call('list_tabs')).length, 2);
  const homeLink = 'kudium://group/home?space=default';
  const home = all.groups.find((g) => g.slug === 'home').id;
  assert.equal(
    data(await call('set_scope', { groupId: homeLink })).groupId,
    home,
  );
  assert.equal(
    data(await call('resolve_reference', { reference: homeLink })).groupId,
    home,
  );
  assert.equal(
    data(await call('set_scope', { groupId: 'work' })).groupId,
    work,
  );
  assert((await call('set_scope', { groupId: 'missing-group' })).isError);
  assert.equal(data(await call('list_tabs')).length, 1);
  assert.equal(
    approval,
    beforeFull,
    'Full scope changes must not open native approval',
  );
  // Some apps open a new session for every request. Each one must stay in the
  // group the app chose, find the others, and follow a link the user pasted.
  {
    const request = async (appName, name, args = {}) => {
      const app = new Client({ name: appName, version: '1' });
      await app.connect(
        new StreamableHTTPClientTransport(new URL(connection.url), {
          requestInit: { headers: connection.headers },
        }),
      );
      const result = await settle(app, { name, arguments: args });
      await app.transport.terminateSession();
      await app.close();
      return result;
    };
    const before = approval;
    const listed = data(await request('per-request-app', 'list_groups'));
    assert.equal(listed.groupId, work, 'Starts in the saved Chat group');
    assert.deepEqual(
      listed.otherGroups.map((group) => [group.id, group.deepLink]),
      [[home, homeLink]],
      'Other groups stay discoverable',
    );
    assert.match(
      (await request('per-request-app', 'list_tabs', { groupId: home }))
        .content[0].text,
      /outside AI scope.*set_scope/,
      'The error names the next step',
    );
    await request('per-request-app', 'set_scope', { groupId: homeLink });
    const kept = data(await request('per-request-app', 'list_tabs', { groupId: home }));
    assert.deepEqual(kept.map((tab) => tab.id), ['home-tab'], 'The switch survives reconnecting');
    assert.equal(
      data(await request('another-app', 'list_groups')).groupId,
      work,
      'Another app keeps its own group',
    );
    const pasted = data(
      await request('link-app', 'resolve_reference', {
        reference: 'kudium://tab/home-tab?group=home&space=default',
      }),
    );
    assert.equal(pasted.tabId, 'home-tab', 'A pasted tab link just works');
    assert.equal(data(await request('link-app', 'list_tabs')).length, 1);
    assert(
      (await request('link-app', 'resolve_reference', { reference: 'kudium://group/missing?space=default' })).isError,
    );
    assert.equal(approval, before);
    // With reviews on, the same link asks the user instead of failing.
    await savePolicy('ask-every-time');
    approved = false;
    assert((await call('resolve_reference', { reference: homeLink })).isError);
    assert.equal(approval, before + 1, 'A link requests permission');
    approved = true;
    assert.equal(
      data(await call('resolve_reference', { reference: homeLink })).groupId,
      home,
    );
    assert(!(await call('set_scope', { groupId: work })).isError);
    await savePolicy('disallow');
    const blocked = approval;
    assert((await call('resolve_reference', { reference: homeLink })).isError);
    assert.equal(approval, blocked, 'A disabled setting never prompts');
    assert(!('otherGroups' in data(await call('list_groups'))));
    await savePolicy('always-allow');
    approved = false;
  }
  // The group policy applies independently of Full website access.
  approved = true;
  await savePolicy('ask-per-session');
  assert.equal(
    data(await call('get_access')).groupContextPolicy,
    'ask-per-session',
  );
  const beforeSession = approval;
  for (const groupId of [null, home, work]) {
    const result = await call('set_scope', { groupId });
    assert(!result.isError, JSON.stringify(result));
  }
  assert.equal(
    approval,
    beforeSession + 1,
    'One browser-wide approval per connection',
  );
  // Human-selected context and website access are not new AI sessions.
  await evaluate(
    `test.externalSessions(${JSON.stringify({ action: 'scope', id: client.transport.sessionId, groupId: home })})`,
  );
  assert(!(await call('set_scope', { groupId: work })).isError);
  await evaluate("test.permissions('standard')");
  assert(!(await call('set_scope', { groupId: null })).isError);
  await evaluate("test.permissions('full')");
  assert(!(await call('set_scope', { groupId: home })).isError);
  assert(!(await call('set_scope', { groupId: work })).isError);
  assert.equal(
    approval,
    beforeSession + 1,
    'Session approval survives human context and website permission changes',
  );
  const other = new Client({ name: 'second-scope-fixture', version: '1' });
  await other.connect(
    new StreamableHTTPClientTransport(new URL(connection.url), {
      requestInit: { headers: connection.headers },
    }),
  );
  try {
    const result = await settle(other, {
      name: 'set_scope',
      arguments: { groupId: home },
    });
    assert(!result.isError, JSON.stringify(result));
    assert.equal(
      approval,
      beforeSession + 2,
      'A different connection needs its own approval',
    );
  } finally {
    await other.transport.terminateSession();
    await other.close();
  }
  // Reconnecting cannot inherit a closed connection's grant.
  const reconnected = new Client({
    name: 'second-scope-fixture',
    version: '1',
  });
  await reconnected.connect(
    new StreamableHTTPClientTransport(new URL(connection.url), {
      requestInit: { headers: connection.headers },
    }),
  );
  try {
    assert(
      !(
        await settle(reconnected, {
          name: 'set_scope',
          arguments: { groupId: home },
        })
      ).isError,
    );
    assert.equal(
      approval,
      beforeSession + 3,
      'Reconnection is a new AI session',
    );
  } finally {
    await reconnected.transport.terminateSession();
    await reconnected.close();
  }
  const sessions = await evaluate('test.externalSessions()');
  assert.equal(
    sessions.sessions.length,
    1,
    'Closed connections do not remain in the session picker',
  );
  const extra = new Client({ name: 'scope-fixture', version: '1' });
  await extra.connect(
    new StreamableHTTPClientTransport(new URL(connection.url), {
      requestInit: { headers: connection.headers },
    }),
  );
  await extra.callTool({ name: 'list_tabs', arguments: {} });
  const connections = (await evaluate('test.externalSessions()')).sessions;
  assert.equal(connections.length, 2);
  assert.equal(
    connections[0].clientId,
    connections[1].clientId,
    'Same authenticated client groups its connections',
  );
  assert.notEqual(
    connections[0].id,
    connections[1].id,
    'Connection permissions remain isolated',
  );
  const extraId = extra.transport.sessionId;
  const extraInfo = connections.find((session) => session.id === extraId);
  assert.equal(extraInfo.lastTool, 'list_tabs');
  assert(extraInfo.lastUsedAt >= extraInfo.startedAt);
  await evaluate(
    `test.externalSessions(${JSON.stringify({ action: 'disconnect', id: extraId })})`,
  );
  assert.equal(
    (await evaluate('test.externalSessions()')).sessions.length,
    1,
    'Disconnect removes only the chosen connection',
  );
  await assert.rejects(() =>
    extra.callTool({ name: 'list_tabs', arguments: {} }),
  );
  await extra.close();
  const sessionId = sessions.sessions[0].id;
  await evaluate(
    `test.externalSessions(${JSON.stringify({ action: 'scope', id: sessionId, groupId: null })})`,
  );
  assert.equal(
    data(await call('list_tabs')).length,
    2,
    'Human selection expands that external session',
  );
  assert.equal(
    (await evaluate('test.groups()')).groupId,
    work,
    'External selection leaves the chat context unchanged',
  );
  await evaluate(
    `test.externalSessions(${JSON.stringify({ action: 'scope', id: sessionId, groupId: work })})`,
  );
  assert.equal(data(await call('list_tabs')).length, 1);
  assert(
    await evaluate(
      "test.externalSessions({action:'scope',id:'missing',groupId:null}).then(()=>false,()=>true)",
    ),
    'Unknown session IDs cannot create a controller',
  );
  await savePolicy('ask-every-time');
  let finishReview;
  const originalReview = dialog.showMessageBox;
  dialog.showMessageBox = () =>
    new Promise((resolve) => {
      finishReview = resolve;
    });
  const inFlight = call('set_scope', { groupId: null });
  for (let i = 0; i < 100 && !finishReview; i++)
    await new Promise((resolve) => setTimeout(resolve, 10));
  assert(finishReview, 'External action reached its approval boundary');
  const queued = await evaluate(
    `test.externalSessions(${JSON.stringify({ action: 'scope', id: sessionId, groupId: home })})`,
  );
  assert.equal(
    queued.sessions[0].groupId,
    work,
    'The running action keeps its original context',
  );
  assert.equal(
    queued.sessions[0].pendingGroupId,
    home,
    'Human context selection queues while work is active',
  );
  const canceled = await evaluate(
    `test.externalSessions(${JSON.stringify({ action: 'scope', id: sessionId, groupId: work })})`,
  );
  assert(
    !('pendingGroupId' in canceled.sessions[0]),
    'Selecting the current group cancels a queued switch',
  );
  await evaluate(
    `test.externalSessions(${JSON.stringify({ action: 'scope', id: sessionId, groupId: home })})`,
  );
  finishReview({ response: 1 });
  assert(!(await inFlight).isError);
  dialog.showMessageBox = originalReview;
  assert.equal(
    (await evaluate('test.externalSessions()')).sessions[0].groupId,
    home,
    'Selection applies at the safe action boundary',
  );
  await evaluate(
    `test.externalSessions(${JSON.stringify({ action: 'scope', id: sessionId, groupId: work })})`,
  );
  await savePolicy('disallow');
  const beforeDisallow = approval,
    beforeCreate = tabs.length;
  assert((await call('set_scope', { groupId: null })).isError);
  assert(
    (await call('switch_group', { groupId: home })).isError,
    'Run group switching obeys Disallow',
  );
  assert(
    (await call('create_group', { name: 'Forbidden group', url })).isError,
  );
  assert.equal(
    tabs.length,
    beforeCreate,
    'Disallow prevents automatic scope mutation before creation',
  );
  assert.equal(
    approval,
    beforeDisallow,
    'Disallow never opens native approval',
  );
  assert.equal(
    data(await call('set_scope', { groupId: work })).changed,
    false,
    'The current context remains usable',
  );
  await savePolicy('ask-every-time');
  const beforeEvery = approval;
  for (const groupId of [null, home, work])
    assert(!(await call('set_scope', { groupId })).isError);
  assert.equal(lastReview.message, 'Allow scope-fixture to change group context?');
  assert.equal(lastReview.detail, 'Requested group: Work');
  assert.equal(
    approval,
    beforeEvery + 3,
    'Every actual change prompts even in Full access',
  );
  await savePolicy('ask-per-session');
  approved = false;
  const beforeDecline = approval;
  assert((await call('set_scope', { groupId: null })).isError);
  assert((await call('set_scope', { groupId: home })).isError);
  assert.equal(
    approval,
    beforeDecline + 1,
    'A declined session request is never repeated',
  );
  await savePolicy('always-allow');
  assert(
    await evaluate(
      "test.settings({endpoint:'http://localhost:11434/v1',model:'fixture',remember:false,groupContextPolicy:'invalid'}).then(()=>false,()=>true)",
    ),
  );
  assert.equal(
    (await evaluate('test.settings()')).groupContextPolicy,
    'always-allow',
  );
  approved = false;
  const beforeFiles = approval;
  const localFile = path.join(root, 'Local letter.html');
  fs.writeFileSync(
    localFile,
    '<title>Local letter</title><h1>Attestation fixture</h1>',
  );
  const fileURL = require('url').pathToFileURL(localFile).href;
  await evaluate("test.permissions('standard')");
  assert(
    (await call('new_tab', { tabId: 'work-tab', url: fileURL })).isError,
    'Standard cannot open unrelated local files',
  );
  await evaluate("test.permissions('full')");
  // Unlinked groups use the managed workspace even with Full access.
  const unlinked = await call('new_tab', { tabId: 'work-tab', url: fileURL });
  assert(unlinked.isError && /outside the linked project/.test(unlinked.content[0].text));
  const linkedFolder = path.join(root, 'linked-project');
  fs.mkdirSync(linkedFolder);
  require(path.join(root, 'ai.cjs')).linkProjectFolder(work, linkedFolder, { name: 'Work', slug: 'work' });
  const fileResult = await call('new_tab', { tabId: 'work-tab', url: fileURL });
  assert(!fileResult.isError, JSON.stringify(fileResult));
  const fileTab = data(await call('list_tabs')).find(
    (tab) => tab.url === fileURL,
  );
  assert(fileTab, 'Local file must be an ordinary scoped tab');
  const fileRead = data(await call('read_page', { tabId: fileTab.id }));
  assert(
    fileRead.text.includes('Attestation fixture'),
    'AI must read the opened local document',
  );
  const nextFile = path.join(root, 'Next document.html');
  fs.writeFileSync(
    nextFile,
    '<title>Next document</title><h1>Next local document</h1>',
  );
  const nextURL = require('url').pathToFileURL(nextFile).href + '#details';
  const navigation = await call('navigate', {
    tabId: fileTab.id,
    url: nextURL,
  });
  assert(!navigation.isError, JSON.stringify(navigation));
  assert.equal(
    data(navigation).url,
    nextURL,
    'Local navigation preserves fragments',
  );
  assert(
    data(await call('read_page', { tabId: fileTab.id })).text.includes(
      'Next local document',
    ),
  );
  assert.equal(approval, beforeFiles, 'Full file opening must not prompt');
  await evaluate("test.permissions('standard')");
  approved = true;
  const foreign = new BrowserWindow({
    show: false,
    webPreferences: { preload: path.join(root, 'preload.cjs') },
  });
  await foreign.loadURL('data:text/html,foreign');
  assert(
    await foreign.webContents.executeJavaScript(
      'test.groups().then(()=>false,()=>true)',
    ),
    'Foreign windows cannot change scope',
  );
  foreign.destroy();
  await evaluate(
    `test.settings({endpoint:${JSON.stringify(url + '/v1')},model:'fixture-model',key:'fixture-key',remember:false})`,
  );
  const beforeQuestions =
    (await evaluate('test.activityLog()')).at(-1)?.id || 0;
  for (const question of [
    'What page is this?',
    'Can you search one room?',
    'There is a search input box',
  ]) {
    await evaluate(`test.run(${JSON.stringify(question)})`);
    for (let i = 0; i < 100; i++) {
      if (!(await evaluate('test.status()')).busy) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert(
      !(await evaluate('test.status()')).busy,
      'Each reply completes within the fixture deadline',
    );
  }
  const questionLog = (await evaluate('test.activityLog()')).filter(
    (entry) => entry.id > beforeQuestions,
  );
  assert.equal(
    questionLog.filter((entry) => entry.summary === 'Chat request received')
      .length,
    3,
    'All three questions are recorded',
  );
  assert.equal(
    questionLog.filter(
      (entry) =>
        entry.kind === 'inference' &&
        entry.status === 'completed' &&
        entry.toolCalls === 0,
    ).length,
    3,
    'Replies without tool calls are visible',
  );
  assert(
    !JSON.stringify(questionLog).includes('What page is this?'),
    'Raw user requests stay out of diagnostic metadata',
  );
  await savePolicy('ask-per-session');
  await evaluate("test.permissions('full')");
  approved = true;
  const runScopes = async (scopes) => {
    builtInScopes = scopes;
    await evaluate("test.run('Switch group context for this fixture')");
    for (let i = 0; i < 100; i++) {
      if (!(await evaluate('test.status()')).busy) break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const status = await evaluate('test.status()');
    assert(
      !status.busy && !status.resumable,
      'Scope fixture finishes without pausing',
    );
    assert.equal(builtInScopes.length, 0, 'All planned scope calls ran');
  };
  const beforeChat = approval;
  await runScopes([null, home]);
  assert.equal((await evaluate('test.groups()')).groupId, home);
  assert.equal(approval, beforeChat + 1, 'Built-in chat prompts once');
  await runScopes([work]);
  assert.equal((await evaluate('test.groups()')).groupId, work);
  assert.equal(
    approval,
    beforeChat + 1,
    'Approval survives another turn in the same chat',
  );
  await evaluate(`test.groups(${JSON.stringify(home)})`);
  await evaluate("test.permissions('standard')");
  await runScopes([work, null]);
  assert.equal(
    approval,
    beforeChat + 1,
    'The same chat keeps its approval after human scope and website access changes',
  );
  await evaluate("test.chats({action:'create'})");
  await runScopes([home]);
  assert.equal((await evaluate('test.groups()')).groupId, home);
  assert.equal(
    approval,
    beforeChat + 2,
    'A new built-in chat gets its own approval',
  );
  const log = await evaluate('test.activityLog()');
  assert(
    log.some(
      (entry) =>
        entry.source === 'external' &&
        entry.tool === 'set_scope' &&
        entry.status === 'completed',
    ),
    'External scope calls are recorded',
  );
  assert(
    log.some((entry) => entry.tool === 'new_tab' && entry.status === 'failed'),
    'Tool failures are visible',
  );
  assert(
    log.some(
      (entry) =>
        entry.tool === 'read_page' &&
        entry.status === 'completed' &&
        typeof entry.durationMs === 'number',
    ),
    'Reads include outcome and timing',
  );
  assert(
    log.some(
      (entry) =>
        entry.tool === 'read_page' &&
        entry.tabName === 'GitHub' &&
        entry.groupName === 'Work',
    ),
    'Target names are captured from the actual tab',
  );
  assert(
    log
      .filter((entry) => entry.tool === 'set_scope')
      .every((entry) => !entry.tabName),
    'Global scope changes are not attributed to an unrelated tab',
  );
  assert(
    !JSON.stringify(log).includes('Next local document'),
    'Page contents never enter the diagnostic log',
  );
  assert(
    log.every((entry) => !('args' in entry) && !('result' in entry)),
    'Arguments and results stay out of the log',
  );
  const clearedThrough = await evaluate('test.clearActivityLog()');
  assert.equal(clearedThrough, log.at(-1).id);
  assert.deepEqual(
    await evaluate('test.activityLog()'),
    [],
    'Clear removes the main-process log',
  );
  await call('list_tabs');
  const freshLog = await evaluate('test.activityLog()');
  assert(
    freshLog.length > 0 && freshLog.every((entry) => entry.id > clearedThrough),
    'New activity continues after clear',
  );
  await client.close();
  dispose();
  host.destroy();
  views.forEach((view) => view.webContents.close());
  server.close();
  fs.rmSync(root, { recursive: true, force: true });
  console.log(
    'PASS: real MCP all four group policies, connection isolation/reconnection, declined-session memory, guarded group creation, Full scope expansion and group links, Standard denial/approval, unavailable groups, controller isolation, Full local file opening/reading, Standard file denial and foreign IPC rejection.',
  );
  app.exit(0);
})().catch((error) => {
  console.error(error);
  dispose?.();
  host?.destroy();
  server?.close();
  app.exit(1);
});
