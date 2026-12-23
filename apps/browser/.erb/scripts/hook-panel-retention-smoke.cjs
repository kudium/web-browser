// Disposable native HookPanels and registry check, with unrelated adapters stubbed.
const { app, BrowserWindow, WebContentsView } = require('electron');
const { build } = require('esbuild');
const assert = require('assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-hook-retention-'));
app.setPath('userData', path.join(directory, 'profile'));
const adapters = {
  tabNavigationKeys: 'export const registerTabNavigationKeys=()=>()=>{};',
  naturalVoice: 'export const naturalVoice=()=>{};',
  hookVisuals: 'export const hookPanelVisualStyle=()=>({}),onHookVisualsChanged=()=>()=>{};',
  hookTheme: 'export const getHookTheme=()=>({});',
  appTheme: 'export const onAppThemeChanged=()=>()=>{};',
  shellContextMenu: 'export const attachPanelContextMenu=()=>{};',
  windowNavigation: 'export const openWindowLink=()=>{};',
  hookMarketplace: 'export const manageInstalledPanelHook=()=>{};',
};
const bundle = build({ stdin: { contents: `export * from './src/main/hookPanels'; export * from './src/main/sidebarPanels';`, resolveDir: process.cwd() },
  bundle: true, platform: 'node', external: ['electron'], outfile: path.join(directory, 'fixture.cjs'),
  plugins: [{ name: 'unrelated-adapters', setup(builder) {
    builder.onResolve({ filter: /\/(tabNavigationKeys|naturalVoice|hookVisuals|hookTheme|appTheme|shellContextMenu|windowNavigation|hookMarketplace)$/ }, args => {
      if (args.resolveDir !== path.resolve('src/main') || !args.path.startsWith('./')) return;
      const name = path.basename(args.path);
      return adapters[name] ? { path: name, namespace: 'fixture' } : undefined;
    });
    builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: adapters[args.path] }));
  } }] });
let window;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const until = async predicate => {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) { if (await predicate()) return; await wait(20); }
  throw new Error('Timed out waiting for native panel');
};
(async () => {
  await app.whenReady(); await bundle;
  const { registerSidebarPanelWindow, sidebarPanelsFor, showHookPanel, retainHookPanels, finishHookPanelRefresh, removeHookPanels } = require(path.join(directory, 'fixture.cjs'));
  window = new BrowserWindow({ width: 1000, height: 700, show: true, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  await window.loadURL('data:text/html,<body style="background:%2323292d">Webpage</body>');
  registerSidebarPanelWindow(window);
  const host = sidebarPanelsFor(window);
  const sources = ['a', 'b'].map(() => new WebContentsView({ webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } }));
  await Promise.all(sources.map(view => view.webContents.loadURL('data:text/html,Source')));
  let authorized = true;
  const binding = index => ({ source: sources[index].webContents, sourceId: index ? 'b' : 'a', owner: window,
    groupId: 'work', token: 'first', hookId: 'fixture', hookName: 'Fixture', authorized: () => authorized });
  const output = { id: 'results', title: 'Results', reveal: true,
    content: { type: 'html', html: '<input id="draft" value="Original draft"><p id="count"></p>',
      script: 'window.kudiumHookPanel.onUpdate(output=>document.getElementById("count").textContent=output.content.data.count)', data: { count: 1 } },
    actions: [{ id: 'refresh', label: 'Refresh' }] };
  const bounds = { x: 600, y: 50, width: 380, height: 600 };
  host.setSession(undefined, 'work', 'a');
  showHookPanel(binding(0), output);
  const firstId = host.state().activeId;
  host.layout(firstId, bounds);
  const first = window.contentView.children[0];
  await until(() => first.webContents.executeJavaScript('!!document.getElementById("draft")'));
  await first.webContents.executeJavaScript('document.getElementById("draft").value="Unsaved draft"');
  authorized = false;
  retainHookPanels(sources[0].webContents, () => true);
  assert.equal(host.state().activeId, firstId);
  assert(first.getVisible(), 'Refreshing must retain the native view');
  assert.equal(window.contentView.children[0], first);
  const action = await first.webContents.executeJavaScript('window.kudiumHookPanel.invoke("refresh").then(()=>"allowed",()=>"blocked")');
  assert.equal(action, 'blocked', 'Old document actions must be disabled during refresh');
  authorized = true;
  showHookPanel({ ...binding(0), token: 'second' }, { ...output, content: { ...output.content, data: { count: 2 } } });
  finishHookPanelRefresh(sources[0].webContents);
  await until(async () => await first.webContents.executeJavaScript('document.getElementById("count").textContent') === '2');
  assert.equal(await first.webContents.executeJavaScript('document.getElementById("draft").value'), 'Unsaved draft');
  assert.equal(window.contentView.children[0], first, 'Data updates must reuse the same view');
  host.setSession(undefined, 'work', 'b');
  showHookPanel(binding(1), output);
  const secondId = host.state().activeId;
  host.layout(secondId, bounds);
  const second = window.contentView.children.find(view => view !== first);
  await until(() => second.webContents.executeJavaScript('!!document.getElementById("draft")'));
  assert.equal(host.state().openedPanels.length, 1, 'Page hooks must share one area');
  host.setSession(undefined, 'work', 'a');
  assert.equal(host.state().activeId, firstId);
  assert(first.getVisible()); assert(!second.getVisible());
  assert.deepEqual(first.getBounds(), bounds);
  assert.equal(await first.webContents.executeJavaScript('document.getElementById("draft").value'), 'Unsaved draft');
  const request = host.state().openRequest;
  showHookPanel(binding(1), { ...output, content: { ...output.content, data: { count: 3 } } });
  assert.equal(host.state().activeId, firstId, 'Background updates must not steal the area');
  assert.equal(host.state().openRequest, request, 'Background updates must not expand the sidebar');
  retainHookPanels(sources[0].webContents, () => false);
  assert(!host.state().panels.some(panel => panel.id === firstId), 'Unmatched destinations must release the old panel');
  removeHookPanels(sources[1].webContents);
  sources.forEach(view => view.webContents.close());
  console.log(JSON.stringify({ passed: true, checks: ['same view during navigation', 'old actions blocked', 'live data update', 'draft retention', 'one shared area', 'per-tab restoration', 'background reveal suppressed', 'unmatched-page cleanup'] }));
})().then(() => finish(0)).catch(error => { console.error(error); finish(1); });
function finish(code) {
  if (window && !window.isDestroyed()) window.destroy();
  // Profile writes can outlive window destruction. Retain this disposable
  // profile instead of allowing cleanup errors to mask a failed test exit.
  app.exit(code);
}
