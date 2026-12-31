// Real main process and official MCP transport, disposable tabs and credentials.
const { app, BrowserWindow, WebContentsView, dialog, session } = require('electron');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), http = require('http'), assert = require('assert');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-collection-scope-'));
app.setPath('userData', root);
app.on('window-all-closed', () => {});
const build = require('esbuild').build({
  stdin: { contents: "export * from './src/main/ai'; export {setBrowserLockAccess} from './src/main/browserLockAccess';", resolveDir: process.cwd(), loader:'ts' }, bundle: true, platform: 'node', external: ['electron'], outfile: path.join(root, 'ai.cjs'),
  plugins: [{ name: 'review-response', setup(build) {
    build.onLoad({ filter: /\/dialogs\.ts$/ }, () => ({ contents: "export async function showBrowserDialog(host,options){return require('electron').dialog.showMessageBox(host,options);} export function websitePermissionDialog(){throw new Error('Unexpected website permission');}", loader: 'ts' }));
  } }],
});
fs.writeFileSync(path.join(root, 'preload.cjs'), `const {contextBridge,ipcRenderer}=require('electron');contextBridge.exposeInMainWorld('test',{mcp:(a,p)=>ipcRenderer.invoke('ai-mcp',a,p),permissions:m=>ipcRenderer.invoke('ai-permissions',m),settings:p=>ipcRenderer.invoke('ai-settings',p),groups:g=>ipcRenderer.invoke('ai-groups',g),sessions:()=>ipcRenderer.invoke('ai-external-sessions'),run:p=>ipcRenderer.invoke('ai-run',p),status:()=>ipcRenderer.invoke('ai-task-status')});`);
let host, dispose, provider;
const views = new Map(), clients = [];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
(async () => {
  await build;
  await app.whenReady();
  const socket = net.createServer();
  await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve));
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  fs.writeFileSync(path.join(root, 'mcp-settings.json'), JSON.stringify({ enabled: true, port }));
  await session.defaultSession.protocol.handle('https', request => new Response(`<title>${new URL(request.url).pathname}</title><p>Collection fixture content</p>`, { headers: { 'Content-Type': 'text/html' } }));
  let tabs = [
    { id: 'one', sessionId: 'work', sessionSlug: 'work', folderId: 'studio', spaceId: 'default' },
    { id: 'two', sessionId: 'research', sessionSlug: 'research', folderId: 'studio', spaceId: 'default' },
    { id: 'outside', sessionId: 'other', sessionSlug: 'other', folderId: 'other', spaceId: 'default' },
    { id: 'other-space', sessionId: 'work', sessionSlug: 'work-personal', folderId: 'studio', spaceId: 'personal' },
  ].map(tab => ({ ...tab, name: tab.id, sessionName: tab.sessionId, collectionName: 'Atlas Studio', url: `https://collection.fixture.test/${tab.id}`, icon: '' }));
  for (const tab of tabs) {
    const view = new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true } });
    await view.webContents.loadURL(tab.url);
    views.set(tab.id, view);
  }
  host = new BrowserWindow({ show: false, webPreferences: { preload: path.join(root, 'preload.cjs') } });
  await host.loadURL('data:text/html,Collection scope fixture');
  const main = require(path.join(root, 'ai.cjs'));
  await main.initializeLocalStorage();
  dispose = main.registerAI(host, { tabs: () => tabs, focused: () => 'outside', contents: id => views.get(id)?.webContents });
  const evaluate = code => host.webContents.executeJavaScript(code);
  const reviews = [];
  let approved = true;
  dialog.showMessageBox = async (_host, options) => { reviews.push(options); return { response: approved ? 1 : 0 }; };
  await evaluate("test.permissions('full')");
  const settings = await evaluate('test.settings()');
  const policy = value => evaluate(`test.settings(${JSON.stringify({ endpoint: settings.endpoint, model: settings.model, remember: settings.remembered, groupContextPolicy: value })})`);
  const config = (await evaluate("test.mcp('connection')")).mcpServers.kudiumbrowser;
  const connect = async name => {
    const client = new Client({ name, version: '1' }); clients.push(client);
    await client.connect(new StreamableHTTPClientTransport(new URL(config.url), { requestInit: { headers: config.headers } }));
    return client;
  };
  const call = async (client, name, args = {}) => {
    const response = await client.callTool({ name, arguments: args });
    const text = response.content.find(item => item.type === 'text').text;
    if (response.isError) throw new Error(text);
    const value = JSON.parse(text);
    if (!value?.operationId || !value.pending) return value;
    for (let i = 0; i < 150; i++) {
      const receipt = await client.callTool({ name: 'get_operation', arguments: { operationId: value.operationId } });
      const operation = JSON.parse(receipt.content.find(item => item.type === 'text').text);
      if (!operation.pending) {
        if (operation.status !== 'completed') throw new Error(JSON.stringify(operation));
        return operation.result;
      }
      await pause(20);
    }
    throw new Error('Collection operation did not settle');
  };
  const scope = 'kudium://collection/studio?space=default';
  const first = await connect('Collection Muse');
  main.setBrowserLockAccess(true, false);
  await assert.rejects(call(first, 'list_tabs'), /locked/);
  await assert.rejects(evaluate("test.run('Browser lock check')"), /locked/);
  main.setBrowserLockAccess(true, true);
  assert.equal((await call(first, 'list_tabs')).length, 4, 'Explicit background access permits an existing client');
  main.setBrowserLockAccess(false, false);
  await policy('disallow');
  await assert.rejects(call(first, 'resolve_reference', { reference: scope }), /Ask the user|disabled/);
  assert.equal(reviews.length, 0, 'Disabled context switching adds no review');
  assert.equal((await call(first, 'list_tabs')).length, 4, 'Rejected switch preserves original scope');
  await policy('ask-per-session');
  const resolved = await call(first, 'resolve_reference', { reference: scope });
  assert.equal(resolved.collectionId, 'studio');
  assert.equal(resolved.tabCount, 2);
  assert.equal(resolved.groups.length, 2);
  assert.equal(reviews.length, 1, 'Uses the existing single session review');
  assert.deepEqual((await call(first, 'list_tabs')).map(tab => tab.id), ['one', 'two']);
  assert.equal((await call(first, 'list_groups')).groups.length, 2);
  assert.equal(await call(first, 'get_current_tab'), null, 'Outside focus is not substituted');
  assert.equal((await call(first, 'list_tabs', { groupId: scope })).length, 2);
  assert.equal((await call(first, 'resolve_reference', { reference: '@research/two' })).tabId, 'two');
  await call(first, 'read_page', { tabId: 'two' });
  await assert.rejects(call(first, 'read_page', { tabId: 'outside' }), /outside|unavailable/);
  await assert.rejects(call(first, 'read_page', { tabId: 'other-space' }), /outside|unavailable/);
  const sessions = await evaluate('test.sessions()');
  assert(sessions.groups.some(group => group.id === scope && group.name === 'Atlas Studio'), 'Existing session picker labels the collection');
  await call(first, 'resolve_reference', { reference: scope });
  assert.equal(reviews.length, 1, 'Repeat resolution adds no redundant review');
  tabs = tabs.map(tab => tab.id === 'two' ? { ...tab, folderId: 'other' } : tab);
  assert.deepEqual((await call(first, 'list_tabs')).map(tab => tab.id), ['one']);
  await assert.rejects(call(first, 'read_page', { tabId: 'two' }), /outside|unavailable/);
  tabs = tabs.map(tab => tab.id === 'one' ? { ...tab, archived: true } : tab);
  await assert.rejects(call(first, 'list_tabs'), /Collection is unavailable/);
  await policy('always-allow');
  tabs = tabs.map(tab => tab.id === 'one' ? { ...tab, archived: false } : tab);
  const second = await connect('Collection Claude');
  await call(second, 'resolve_reference', { reference: scope });
  assert.equal(reviews.length, 1, 'Always allow adds no extra approval');
  await policy('ask-per-session');
  approved = false;
  const third = await connect('Collection declined client');
  await assert.rejects(call(third, 'resolve_reference', { reference: scope }), /declined/);
  const declinedReviews = reviews.length;
  await assert.rejects(call(third, 'resolve_reference', { reference: scope }), /Do not request approval again/);
  assert.equal(reviews.length, declinedReviews, 'Decline is remembered without retries');
  assert((await call(third, 'list_tabs')).some(tab => tab.id === 'outside'), 'Declined controller stays in original scope');
  // The built-in chat must bind a collection mention without adopting it before policy checks.
  const bodies = [];
  let hold = false;
  let interrupted = false;
  const steps = [{ name: 'resolve_reference', args: { reference: scope } }, { name: 'list_tabs', args: {} }, { name: 'read_page', args: {} }];
  provider = http.createServer((request, response) => {
    let body = ''; request.on('data', chunk => { body += chunk; });
    request.on('end', () => {
      if (hold) {
        response.on('close', () => { interrupted = true; });
        hold = 'started';
        return;
      }
      const input = JSON.parse(body); bodies.push(input);
      const step = input.tools?.length && steps.shift();
      const message = step ? { role: 'assistant', tool_calls: [{ id: 'collection-' + bodies.length, type: 'function', function: { name: step.name, arguments: JSON.stringify(step.args) } }] } : { role: 'assistant', content: 'Collection reviewed.' };
      response.setHeader('Content-Type', 'application/json');
      response.end(JSON.stringify({ choices: [{ message, finish_reason: step ? 'tool_calls' : 'stop' }] }));
    });
  });
  await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));
  await evaluate(`test.settings(${JSON.stringify({ endpoint: `http://127.0.0.1:${provider.address().port}/v1`, key: 'fixture-only', model: 'fixture', remember: false, groupContextPolicy: 'always-allow' })})`);
  main.setBrowserLockAccess(true, true);
  await evaluate(`test.run(${JSON.stringify(`Review this collection: ${scope}`)})`);
  for (let i = 0; i < 150 && (await evaluate('test.status()')).busy; i++) await pause(30);
  assert.equal((await evaluate('test.status()')).busy, false, 'Built-in collection task settles');
  assert.equal(steps.length, 0, 'Built-in chat resolves and reads the collection');
  const observations = bodies.flatMap(body => body.messages.filter(message => message.role === 'tool'));
  assert(observations.some(message => {
    try { const pages = JSON.parse(message.content); return Array.isArray(pages) && pages.length === 1 && pages[0].id === 'one'; } catch { return false; }
  }), 'Default chat list_tabs uses the single collection mention');
  assert.equal((await evaluate('test.groups()')).groupId, scope, 'Built-in scope remains visible in existing picker');
  main.setBrowserLockAccess(false, false);
  hold = true;
  await evaluate("test.run('Check for interruption')");
  for (let i=0; i<100 && hold !== 'started'; i++) await pause(30);
  assert.equal(hold, 'started');
  main.setBrowserLockAccess(true, false);
  for (let i=0; i<100 && !interrupted; i++) await pause(30);
  assert(interrupted, 'Locking aborts an in-flight assistant request');
  main.setBrowserLockAccess(false, false);
  console.log('PASS browser lock: denies new AI requests, stops in-flight chat and respects background opt-in');
  console.log('PASS collection MCP and built-in chat scope: existing context policies, exact members and space, aliases, on-demand reads, moved/archived rejection, session labels, isolated clients and remembered decline.');
  await new Promise(resolve => provider.close(resolve));
  await Promise.all(clients.map(client => client.close()));
  dispose(); views.forEach(view => view.webContents.close()); host.destroy();
  fs.rmSync(root, { recursive: true, force: true }); app.exit(0);
})().catch(async error => {
  console.error(error); await Promise.allSettled(clients.map(client => client.close()));
  provider?.close(); dispose?.(); views.forEach(view => view.webContents.close()); host?.destroy(); app.exit(1);
});
