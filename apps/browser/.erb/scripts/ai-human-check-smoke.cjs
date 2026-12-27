/**
 * Human checks and tab links through the real MCP server, in the background.
 * A local Turnstile-shaped fixture stands in for a CAPTCHA: the AI must see
 * it, never get it solved, hand off with a tab link, and continue by itself
 * once the person answers it. Run with:
 * node .erb/scripts/background-electron.cjs ai-human-check-smoke.cjs
 */
const electron = require('electron');
const { app, BrowserWindow, WebContentsView, dialog } = electron;
const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  http = require('http'),
  assert = require('assert');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudiumbrowser-human-check-'));
app.setPath('userData', root);
fs.mkdirSync(path.join(root, 'assets'));
fs.copyFileSync('assets/app-icon.png', path.join(root, 'assets/app-icon.png'));
require('esbuild').buildSync({
  stdin: {
    contents: "export * from './src/main/ai'; export { registerBrowserWindows } from './src/main/browserWindows';",
    resolveDir: process.cwd(),
  },
  bundle: true,
  minify: true,
  platform: 'node',
  external: ['electron'],
  outfile: path.join(root, 'src/main/ai.cjs'),
});
fs.writeFileSync(
  path.join(root, 'preload.cjs'),
  `const {contextBridge,ipcRenderer}=require('electron');const events=[];ipcRenderer.on('ai-event',(_e,event)=>events.push(event));contextBridge.exposeInMainWorld('test',{mcp:(a,p)=>ipcRenderer.invoke('ai-mcp',a,p),events:()=>events,permissions:m=>ipcRenderer.invoke('ai-permissions',m),resume:()=>ipcRenderer.invoke('ai-resume-external')});`
);
// Never show a real notification on the Mac running the check.
const notifications = [];
class FakeNotification {
  constructor(options) { this.options = options; }
  on() { return this; }
  show() { notifications.push(this.options); }
  static isSupported() { return true; }
}
Object.defineProperty(electron, 'Notification', { value: FakeNotification, configurable: true });

const decode = (result) => {
  assert(!result.isError, JSON.stringify(result));
  return JSON.parse(result.content[0].text);
};
const pages = {
  '/check': `<title>Checkout</title><h1>Checkout</h1>
    <div class="cf-turnstile" data-sitekey="test"><iframe src="/widget" width="300" height="65" title="Widget containing a Cloudflare security challenge"></iframe>
    <input type="hidden" name="cf-turnstile-response" value=""></div>
    <button onclick="document.title='Pressed'">Pay</button><button>Nothing</button>`,
  '/widget': `<label><input type="checkbox" id="human"> Verify you are human</label>`,
  '/plain': `<title>Plain</title><p>No check here</p><button>Nothing</button>`,
  // The widget frame comes from the real provider origin (served locally below).
  '/real': `<title>Sign in</title><div class="cf-turnstile"><iframe src="https://challenges.cloudflare.com/widget" width="300" height="65"></iframe>
    <input type="hidden" name="cf-turnstile-response" value=""></div><input id="code" aria-label="Code">`,
};

(async () => {
  await app.whenReady();
  // Serve the provider widget locally so its frame has the provider's origin.
  electron.protocol.handle('https', (request) =>
    new URL(request.url).hostname === 'challenges.cloudflare.com'
      ? new Response('<label><input type="checkbox"> Verify you are human</label>', { headers: { 'content-type': 'text/html' } })
      : new Response('blocked', { status: 404 }));
  // /slow sends its first part, then holds the connection open until released.
  let releaseSlow = () => {};
  const server = http.createServer((request, response) => {
    if (request.url === '/limited') {
      response.writeHead(429, { 'Retry-After': '45', 'content-type': 'text/html' });
      return response.end('<title>Limited</title><button>Retry</button>');
    }
    if (request.url !== '/slow') return response.end(pages[request.url] || 'missing');
    response.writeHead(200, { 'content-type': 'text/html' });
    response.write('<title>Orders</title><h1>Orders</h1><p>Loading orders…</p>');
    releaseSlow = () => response.end('<button>Export orders</button>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const reserve = http.createServer();
  await new Promise((resolve) => reserve.listen(0, '127.0.0.1', resolve));
  const port = reserve.address().port;
  await new Promise((resolve) => reserve.close(resolve));

  const host = new BrowserWindow({ show: true, webPreferences: { preload: path.join(root, 'preload.cjs') } });
  const view = new WebContentsView();
  const detached = new BrowserWindow({ show: true });
  await detached.loadURL('data:text/html,Detached');
  detached.contentView.addChildView(view);
  view.setBounds({ x: 0, y: 0, width: 800, height: 500 });
  await view.webContents.loadURL(`${base}/plain`);
  const tabs = [{ id: 'manual', name: 'Manual', url: base, sessionId: 'shop', sessionName: 'Shopping' }, { id: 'first', name: 'Shop', url: `${base}/plain`, sessionId: 'shop', sessionName: 'Shopping' }];
  const ai = require(path.join(root, 'src/main/ai.cjs'));
  await ai.initializeLocalStorage();
  const windows = ai.registerBrowserWindows(async () => detached);
  windows.register(host);
  windows.register(detached, 'temporary', ['shop'], [tabs[1]], 'first');
  assert.equal(windows.host('first'), detached);
  const logo = electron.nativeImage.createFromPath(path.resolve('assets/app-icon.png'));
  const favicon = logo.resize({width: 32}).toDataURL();
  let cachedIcon = '';
  const touched = [];
  ai.registerAI(host, {
    onPageActivity: id => touched.push(id),
    cachedFavicon: (contents, origin) => {
      assert.equal(contents, view.webContents);
      assert.equal(origin, base);
      return cachedIcon;
    },
    tabs: () => tabs,
    focused: () => detached.isFocused() ? 'first' : 'manual',
    contents: (id) => (id === 'first' ? view.webContents : undefined),
  });
  await host.loadURL('data:text/html,Human check test');
  const evaluate = (code) => host.webContents.executeJavaScript(code);
  await evaluate(`test.mcp('update',{enabled:true,port:${port}})`);
  const connection = (await evaluate(`test.mcp('connection')`)).mcpServers.kudiumbrowser;
  const client = new Client({ name: 'human-check-smoke', version: '1' }, { capabilities: {} });
  await client.connect(new StreamableHTTPClientTransport(new URL(connection.url), { requestInit: { headers: connection.headers } }));
  const approvals = [];
  const transactions = [];
  const reviewWindows = new Map();
  let declineTransaction = false;
  dialog.showMessageBox = async (_host, options) => {
    approvals.push(options.message);
    if (options.buttons?.includes('Allow once')) {
      transactions.push(options);
      reviewWindows.set(options, _host);
      if (declineTransaction) return { response: 0 };
    }
    return { response: 1 };
  };
  const call = require('./ai-smoke-call.cjs')(client, 'first');
  const results = {};
  host.focus();
  await client.callTool({ name: 'list_tabs', arguments: {} });
  assert.deepEqual(touched, [], 'inventory leaves tabs alone');
  assert.equal(decode(await call('select_tab')).focused, false);
  assert.deepEqual(touched, ['first'], 'a background page tool reports the original tab');
  assert(host.isFocused(), 'background selection must preserve focus');
  assert(decode(await call('select_tab', { show: true })).focused);
  assert(detached.isFocused(), 'select_tab must activate the detached window');
  host.focus();
  results.detached = 'selected the tab in its owning window';

  // A plain page reports no check; a click that changes nothing says so.
  let page = decode(await call('read_page', { maxText: 0 }));
  assert(!page.verification, 'plain page has no check');
  const nothing = page.elements.find((element) => element.label === 'Nothing');
  const still = decode(await call('click', { elementId: nothing.id, snapshotId: page.snapshotId, then: 'diff' }));
  assert.match(still.observation?.hint || '', /No change detected/);
  results.noChangeHint = still.observation.hint;

  // Loading a page with a check reports it with the tab link.
  const loaded = decode(await call('navigate', { url: `${base}/check` }));
  assert.equal(loaded.verification?.provider, 'Cloudflare', JSON.stringify(loaded));
  assert.match(loaded.tabLink?.markdown || '', /^\[Open “Checkout” in Kudium\]\(kudium:\/\/tab\/first\?/);
  assert.equal(loaded.tabLink.where, 'Shopping › Checkout');
  results.navigate = { verification: loaded.verification.kind, tabLink: loaded.tabLink };

  page = decode(await call('read_page', { maxText: 0 }));
  assert.equal(page.verification?.status, 'pending');
  const pay = page.elements.find((element) => element.label === 'Pay');
  const clicked = decode(await call('click', { elementId: pay.id, snapshotId: page.snapshotId }));
  assert.equal(clicked.verification?.provider, 'Cloudflare', JSON.stringify(clicked));
  assert(clicked.tabLink);
  assert.equal(clicked.ok, false);
  assert.equal(view.webContents.getTitle(), 'Checkout', 'pending verification blocks further actions');

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const pausedFor = async (ms) => {
    await wait(ms);
    return !!(await call('read_page', { maxText: 0 })).isError;
  };
  const resumeByHand = async () => {
    await evaluate('test.resume()');
    await client.callTool({ name: 'list_tabs', arguments: {} });
    await call('read_page', { maxText: 0 });
  };

  // 1. A check made only of page markup is focused but never ends the hand-off by itself.
  let handed = decode(await call('hand_off', { reason: 'Please confirm you are human on the checkout page.' }));
  assert.equal(handed.paused, true);
  assert(detached.isFocused(), 'hand-off must activate the detached window');
  assert(handed.reason.includes(handed.tabLink.markdown));
  assert((await evaluate('test.events()')).some(e => e.type === 'handoff' && e.text === handed.reason));
  assert.equal(handed.resumesAutomatically, false);
  assert.match(handed.reason, /Choose Resume when you are done/);
  assert.match(handed.next, /kudium:\/\/tab\/first/);
  await wait(500);
  assert.equal(await view.webContents.executeJavaScript('document.activeElement?.tagName'), 'IFRAME', 'the check has keyboard focus');
  let events = await evaluate('test.events()');
  assert(events.some((event) => event.type === 'attention' && event.tabId === 'first'), 'tab marked for attention');
  await view.webContents.executeJavaScript(`document.querySelector('[name="cf-turnstile-response"]').value = 'token'`);
  assert(await pausedFor(3000), 'a fake check cannot restart the AI');
  await resumeByHand();
  results.fakeCheck = 'stays paused until Resume';

  // 2. A check served by its provider: the AI continues once the person answers it.
  decode(await call('navigate', { url: `${base}/real` }));
  handed = decode(await call('hand_off', { tabId: 'first', reason: 'Please confirm you are human.' }));
  assert.equal(handed.resumesAutomatically, true, JSON.stringify(handed));
  assert.match(handed.reason, /continues by itself/);
  assert((await call('read_page', { maxText: 0 })).isError, 'paused while the person has control');
  await view.webContents.executeJavaScript(`document.querySelector('[name="cf-turnstile-response"]').value = 'token'`);
  let resumed;
  for (let attempt = 0; attempt < 20 && !resumed; attempt += 1) {
    await wait(500);
    const reading = await call('read_page', { maxText: 0 });
    if (!reading.isError) resumed = JSON.parse(reading.content[0].text);
  }
  assert(resumed, 'AI continues once the check clears');
  assert(!resumed.verification, 'the check is answered');
  events = await evaluate('test.events()');
  assert(events.some((event) => event.type === 'attention' && !event.tabId), 'attention cleared');
  assert(events.some((event) => event.type === 'status' && /Human check complete/.test(event.text)));
  results.providerCheck = 'resumed by itself';
  results.notifications = notifications.length;

  // 3. Typing elsewhere on the page hands resuming back to the person.
  await client.callTool({ name: 'list_tabs', arguments: {} });
  await call('read_page', { maxText: 0 });
  decode(await call('navigate', { url: `${base}/real` }));
  handed = decode(await call('hand_off', { reason: 'Please confirm you are human and enter the code.' }));
  assert.equal(handed.resumesAutomatically, true);
  await wait(300);
  await view.webContents.executeJavaScript(`document.getElementById('code').focus()`);
  await view.webContents.executeJavaScript(`document.querySelector('[name="cf-turnstile-response"]').value = 'token'`);
  assert(await pausedFor(3000), 'typing in the page keeps the AI paused');
  events = await evaluate('test.events()');
  assert(events.some((event) => event.type === 'status' && event.text === 'Choose Resume when you are done.'));
  await resumeByHand();
  results.typingElsewhere = 'stays paused until Resume';
  results.approvals = approvals;
  // Feedback requests accept the tab they are about (validation runs before any prompt).
  const feedback = await call('request_user_feedback', { title: '', reason: 'x' });
  assert(feedback.isError && /Provide a title/.test(feedback.content[0].text), JSON.stringify(feedback));
  const outside = await call('request_user_feedback', { title: 'Which size?', reason: 'x', tabId: 'missing' });
  assert(outside.isError && /outside the current AI scope/.test(outside.content[0].text), JSON.stringify(outside));

  // 4. A page that is still loading is reported as loading, not missing.
  view.webContents.loadURL(`${base}/slow`).catch(() => {});
  await wait(500);
  const listed = decode(await client.callTool({ name: 'list_tabs', arguments: {} }));
  const listedTab = (listed.tabs || listed).find((tab) => tab.id === 'first');
  assert.equal(listedTab?.state, 'loading', JSON.stringify(listed));
  const partial = decode(await call('read_page', { maxText: 2000 }));
  assert.equal(partial.state, 'loading', 'read_page marks an unfinished page');
  assert.match(partial.hint || '', /still loading/);
  const missing = await call('find_element', { label: 'Export orders' });
  assert(missing.isError && /still loading/.test(missing.content[0].text), JSON.stringify(missing));
  results.loadingLookup = missing.content[0].text;
  releaseSlow();
  await wait(500);
  const finished = decode(await call('read_page', { maxText: 2000 }));
  assert(!finished.state, 'ready pages carry no state');
  assert(finished.elements.some((element) => /Export orders/.test(element.label)));
  results.loading = { listed: listedTab.state, read: partial.state };

  // A human check stops both forms of batch, including scripts that catch tool errors.
  for (const kind of ['act', 'run_script']) {
    await view.webContents.loadURL(base + '/check');
    const args = kind === 'act'
      ? { steps: [{ tool: 'read_page', args: {tabId:'first'} }, { tool:'click', args:{tabId:'first', selector:'text=Pay'} }] }
      : { source: 'const s=await session(), p=s.page("first"); try { await p.snapshot() } catch {} await p.click("text=Pay")' };
    const batch = decode(await call(kind, args));
    assert(batch.paused && !batch.ok && batch.humanRequired, JSON.stringify(batch));
    assert.match(batch.tabLink.url, /tab\/first/);
    assert.equal(view.webContents.getTitle(), 'Checkout');
    await view.webContents.loadURL(base + '/plain');
    await resumeByHand();
    results[kind] = 'stopped at human check on working tab';
  }
  await evaluate("test.permissions('full')");
  await view.webContents.loadURL(base + '/plain');
  await view.webContents.executeJavaScript("document.querySelector('button').textContent='Confirm transfer'");
  const before = transactions.length;
  decode(await call('click', {selector:'text=Confirm transfer'}));
  const standalone = transactions.at(-1);
  assert.equal(reviewWindows.get(standalone), detached, 'tab review follows the detached page');
  assert.equal(standalone.message, 'human-check-smoke wants to click “Confirm transfer”');
  assert(standalone.icon.toPNG().equals(logo.toPNG()));
  cachedIcon = favicon;
  decode(await call('click', {selector:'text=Confirm transfer', intent:'Complete the transfer'}));
  assert.equal(transactions.length - before, 2);
  const review = transactions.at(-1);
  assert.equal(review.message, 'human-check-smoke wants to complete the transfer');
  assert(review.icon.toPNG().equals(electron.nativeImage.createFromDataURL(favicon).toPNG()));
  assert.match(review.detail, /^Tab group: Shopping\nTab: Plain\n\nAction: Click “Confirm transfer”/);
  assert.match(review.detail, /may be irreversible/);
  assert(review.detail.includes('Website: ' + base));
  assert.deepEqual(review.buttons, ['Cancel', 'Allow once', 'Always allow this action']);
  assert.equal(review.defaultId, 0);
  assert.equal(review.cancelId, 0);
  declineTransaction = true;
  await view.webContents.executeJavaScript("document.querySelector('button').onclick=()=>{document.title='Executed'}; void 0");
  cachedIcon = 'data:image/png;base64,AAAA';
  const rejected = await call('act', {
    intent: 'Review the payment',
    steps: [{tool:'click', args:{tabId:'first', selector:'text=Confirm transfer'}}],
  });
  const denied = transactions.at(-1);
  assert.equal(denied.message, 'human-check-smoke’s stated goal: Review the payment');
  assert(denied.icon.toPNG().equals(logo.toPNG()));
  assert(/declined/.test(rejected.content[0].text), JSON.stringify(rejected));
  assert.equal(view.webContents.getTitle(), 'Plain');
  declineTransaction = false;
  results.finance = 'separate approvals in Full access, declined action did not run';
  await view.webContents.loadURL(base + '/limited');
  await wait(100);
  const blocked = await call('reload');
  assert(blocked.isError && /HTTP 429/.test(blocked.content[0].text), JSON.stringify(blocked));
  const limited = decode(await call('read_page'));
  assert.equal(limited.restriction.reason, 'HTTP 429');
  assert(Date.parse(limited.restriction.retryAt) > Date.now() + 30000);
  await view.webContents.loadURL(base + '/plain');
  assert.equal(view.webContents.getTitle(), 'Plain');
  results.rateLimit = 'AI paused, reading and manual browsing available';

  console.log('HUMAN_CHECK_SMOKE', JSON.stringify(results, null, 2));
  await client.close();
  server.close();
  app.exit(0);
})().catch((error) => {
  console.error(error);
  app.exit(1);
});
