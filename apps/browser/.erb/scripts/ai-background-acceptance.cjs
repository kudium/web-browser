/* Real renderer, native views and MCP: AI work must leave the user's tab and keyboard focus alone. */
const { dialog, webContents } = require('electron');
const assert = require('assert/strict');
const fs = require('fs');
const http = require('http');
const path = require('path');

module.exports = async ({ main, evaluate, out }) => {
  const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
  const server = http.createServer((request, response) => response.end(`<!doctype html><title>${request.url.slice(1)}</title>
    <body style="font:16px system-ui;padding:40px"><h1>Page ${request.url}</h1><input id="own" aria-label="Own field">
    <button id="go" onclick="this.textContent='Clicked'" ondblclick="document.body.dataset.trusted=event.isTrusted">Continue</button>
    <a id="child" href="/child" target="_blank">Open details</a>`));
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const url = `http://127.0.0.1:${server.address().port}`;
  const tabs = ['mine', 'asleep'].map((id) => ({ id, name: id, url: `${url}/${id}`, icon: '', pinned: true,
    sessionId: 'work', sessionName: 'Work', groupDisplay: 'folder', spaceId: 'default' }));
  await evaluate(main, `localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(tabs))});localStorage.setItem('user_last_app_id','mine');undefined`);
  await main.reload();
  const page = (name) => webContents.getAllWebContents().find((item) => !item.isDestroyed() && item.getURL() === `${url}/${name}`);
  const until = async (check, message) => {
    for (let index = 0; index < 150; index += 1) { if (await check()) return; await wait(40); }
    throw new Error(`Timed out: ${message}`);
  };
  await until(() => page('mine') && !page('mine').isLoadingMainFrame(), 'the user page loads');
  await wait(500);
  const reserve = http.createServer();
  await new Promise((resolve) => { reserve.listen(0, '127.0.0.1', resolve); });
  const { port } = reserve.address();
  await new Promise((resolve) => { reserve.close(resolve); });
  await evaluate(main, `window.electron.ai.mcpUpdate({enabled:true,port:${port}})`);
  const connection = (await evaluate(main, 'window.electron.ai.mcpConnection()')).mcpServers.kudiumbrowser;
  const agent = new Client({ name: 'background-test', version: '1' }, { capabilities: {} });
  await agent.connect(new StreamableHTTPClientTransport(new URL(connection.url), { requestInit: { headers: connection.headers } }));
  dialog.showMessageBox = async () => ({ response: 1 });
  const invoke = require('./ai-smoke-call.cjs')(agent);
  const call = async (name, args = {}) => {
    const result = await invoke(name, args);
    assert(!result.isError, `${name}: ${JSON.stringify(result.content).slice(0, 600)}`);
    const text = result.content.find((item) => item.type === 'text');
    try { return JSON.parse(text.text); } catch { return result.content; }
  };
  main.show(); main.focus();
  await wait(500);
  page('mine').focus();
  await page('mine').executeJavaScript(`document.querySelector('#own').focus();undefined`);
  const views = () => main.contentView.children.filter((view) => view.webContents && !view.webContents.isDestroyed() && view.getVisible() && view.webContents.getURL().startsWith(url)).map((view) => view.webContents.getURL());
  // Sampled continuously: a brief jump to another tab is also a failure.
  const seen = new Set();
  const sampler = setInterval(() => views().forEach((value) => seen.add(value)), 15);
  const mine = async (step) => {
    assert.equal(await evaluate(main, `localStorage.getItem('user_last_app_id')`), 'mine', `${step}: the user's tab stays selected`);
    assert.deepEqual(views(), [`${url}/mine`], `${step}: only the user's page is shown`);
    if (main.isFocused()) assert(page('mine').isFocused(), `${step}: the keyboard stays in the user's page, not ${webContents.getFocusedWebContents()?.getURL()}`);
  };

  await wait(300);
  await mine('start');
  // A normal page can lose its native contents outside the discard flow.
  const extensionDir = fs.mkdtempSync(path.join(out, 'loopback-extension-'));
  fs.writeFileSync(path.join(extensionDir, 'manifest.json'), JSON.stringify({
    name: 'Loopback test', version: '1', manifest_version: 3, action: {},
    content_scripts: [{ matches: ['http://127.0.0.1/*', 'http://localhost/*'], js: ['local.js'], run_at: 'document_end' }],
  }));
  fs.writeFileSync(path.join(extensionDir, 'local.js'), 'document.documentElement.dataset.extension = chrome.runtime.id');
  const extension = await page('mine').session.extensions.loadExtension(extensionDir);
  await evaluate(main, `window.localContexts = {}; window.electron.browser.onState(state => {
    if (state.extensionContext) window.localContexts[state.id] = state.extensionContext.tab;
  }); undefined`);
  const lost = await call('new_tab', { url: `${url}/lost` });
  assert(lost.loaded);
  const native = page('lost');
  native.close();
  await until(() => native.isDestroyed(), 'native tab destruction');
  const local = await call('new_tab', { url: `${url}/trust-wallet` });
  assert(local.loaded && page('trust-wallet'), 'A dead view must not block later tabs');
  await until(async () => (await evaluate(main, `window.localContexts[${JSON.stringify(local.tabId)}]`)) === page('trust-wallet').id, 'extension toolbar targets the new native tab');
  assert.equal(await page('trust-wallet').executeJavaScript('document.documentElement.dataset.extension'), extension.id);
  const restored = await call('select_tab', { tabId: lost.tabId });
  assert(restored.awake);
  await until(() => page('lost') && !page('lost').isLoadingMainFrame(), 'lost tab reopens');
  assert.equal(page('lost').session, page('mine').session);
  await mine('native tab destruction');
  const created = await call('new_tab', { url: `${url}/research` });
  assert(created.loaded && created.url.endsWith('/research'), JSON.stringify(created));
  await mine('new tab');
  const work = { tabId: created.tabId };
  const read = await call('read_page', work);
  assert(JSON.stringify(read).includes('Continue'), 'A hidden page can be read');
  const size = await page('research').executeJavaScript('({width:innerWidth,height:innerHeight})');
  assert(size.width > 500 && size.height > 400, `A hidden page keeps a real size: ${JSON.stringify(size)}`);
  await call('click', { ...work, selector: 'css=#go' });
  await until(async () => await page('research').executeJavaScript(`document.querySelector('#go').textContent`) === 'Clicked', 'hidden click');
  await call('double_click', { ...work, selector: 'css=#go' });
  assert.equal(await page('research').executeJavaScript('document.body.dataset.trusted'), 'true', 'Native pointer input reaches a hidden page');
  await mine('click');
  await call('type', { ...work, selector: 'css=#own', text: 'typed behind' });
  assert.equal(await page('research').executeJavaScript(`document.querySelector('#own').value`), 'typed behind');
  await call('press_key', { ...work, selector: 'css=#own', key: 'Backspace' });
  assert.equal(await page('research').executeJavaScript(`document.querySelector('#own').value`), 'typed behin', 'Native keys reach a hidden page');
  assert.equal(await page('mine').executeJavaScript(`document.querySelector('#own').value`), '', 'Typing never reaches the user page');
  await mine('type');
  const shot = await agent.callTool({ name: 'screenshot', arguments: work });
  const image = shot.content.find((item) => item.type === 'image');
  assert(!shot.isError && image?.data.length > 2000, 'A hidden page can be captured');
  fs.writeFileSync(path.join(out, 'hidden-page.png'), Buffer.from(image.data, 'base64'));
  await mine('screenshot');
  await call('click', { ...work, selector: 'css=#child' });
  await until(() => page('child'), 'the page opens its own tab');
  await wait(400);
  await mine('link in a new tab');
  const woken = await call('select_tab', { tabId: 'asleep' });
  assert.deepEqual([woken.awake, woken.focused], [true, false]);
  await until(() => page('asleep'), 'a sleeping tab loads');
  await mine('waking a tab');
  clearInterval(sampler);
  assert.deepEqual([...seen], [`${url}/mine`], 'No other page was ever shown');
  fs.writeFileSync(path.join(out, 'user-view.png'), (await main.capturePage()).toPNG());

  const localhost = await call('new_tab', { url: `${url.replace('127.0.0.1', 'localhost')}/trust-wallet`, show: true });
  assert(localhost.loaded);
  await evaluate(main, `document.querySelector('[aria-label="Toggle address bar extensions"][aria-expanded="false"]')?.click(); undefined`);
  await until(() => evaluate(main, `(() => {
    const list = document.querySelector('.extension-toolbar browser-action-list');
    const action = list?.shadowRoot?.getElementById(${JSON.stringify(extension.id)});
    return !!action && action.getBoundingClientRect().width > 0 &&
      list.tab === window.localContexts[${JSON.stringify(localhost.tabId)}];
  })()`), 'localhost shows the extension action for the focused tab');
  const [originalWidth, originalHeight] = main.getSize();
  main.setSize(800, originalHeight);
  await until(() => evaluate(main, `(() => {
    const button = document.querySelector('.extension-toolbar button[aria-label="Extensions"]');
    if (!button || button.closest('.address-bar').clientWidth > 520) return false;
    const r = button.getBoundingClientRect();
    return button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  })()`), 'narrow page headers keep Extensions clickable');
  await evaluate(main, `document.querySelector('.extension-toolbar button[aria-label="Extensions"]').click(); undefined`);
  await until(() => evaluate(main, `document.querySelector('.extension-picker browser-action-list')?.tab === window.localContexts[${JSON.stringify(localhost.tabId)}]`), 'the picker targets the same native tab');
  main.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
  main.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  main.setSize(originalWidth, originalHeight);
  await call('select_tab', { tabId: 'asleep', show: true });
  await until(() => views().join() === `${url}/asleep`, 'an explicit request shows the tab');
  const shown = await call('new_tab', { url: `${url}/shown`, show: true });
  assert(shown.loaded);
  await until(() => views().join() === `${url}/shown`, 'an explicit request shows a new tab');
  // Ordinary browsing is unchanged: an address the user enters puts the keyboard in the page.
  await wait(1800);
  main.focus(); main.webContents.focus();
  await wait(300);
  await evaluate(main, `window.electron.browser.command({id:${JSON.stringify(shown.tabId)},action:'navigate',url:${JSON.stringify(`${url}/typed`)}});undefined`);
  await until(() => page('typed'), 'the entered address opens');
  await wait(300);
  if (main.isFocused()) assert(page('typed').isFocused(), 'the page the user opened has the keyboard');
  await agent.close();
  server.close();
  console.log(`PASS: AI works in hidden tabs without moving the user; explicit requests still show the tab. Evidence: ${out}`);
};
