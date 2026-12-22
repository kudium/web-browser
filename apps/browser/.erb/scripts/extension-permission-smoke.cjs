// Exercise optional host access through the actual extension preload, IPC
// router and network listeners. All HTTP requests stay on the loopback server.
const { app, BrowserWindow, session } = require('electron');
const { ElectronChromeExtensions } = require('electron-chrome-extensions');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = fs.mkdtempSync(
  path.join(require('node:os').tmpdir(), 'kudium-optional-'),
);
app.setPath('userData', root);
app.setPath('sessionData', root);
app.commandLine.appendSwitch(
  'host-resolver-rules',
  'MAP fixture.test 127.0.0.1',
);
app.on('window-all-closed', () => {});
const bundle = path.join(root, 'adapters.cjs');
require('esbuild').buildSync({
  stdin: {
    resolveDir: path.resolve('src/main'),
    contents: `
    export {attachExtensionBrowserAPIs} from './extensionBrowserAPIs';
    export {attachExtensionFiltering,initializeExtensionRules} from './extensionFiltering';
    export {attachSharedExtensionStorage} from './sharedExtensionStorage';`,
  },
  outfile: bundle,
  bundle: true,
  platform: 'node',
  external: ['electron'],
});
const adapters = require(bundle);
const timer = setTimeout(() => app.exit(1), 30000);
app
  .whenReady()
  .then(async () => {
    const dir = path.join(root, 'package');
    fs.mkdirSync(dir);
    const pattern = 'http://fixture.test/*';
    fs.writeFileSync(
      path.join(dir, 'manifest.json'),
      JSON.stringify({
        name: 'Optional permission fixture',
        version: '1',
        manifest_version: 3,
        permissions: ['declarativeNetRequest', 'storage'],
        optional_host_permissions: [pattern],
        declarative_net_request: {
          rule_resources: [{ id: 'scope', enabled: true, path: 'rules.json' }],
        },
      }),
    );
    fs.writeFileSync(
      path.join(dir, 'check.html'),
      '<title>Test permissions</title>',
    );
    fs.writeFileSync(
      path.join(dir, 'rules.json'),
      JSON.stringify([
        {
          id: 1,
          action: { type: 'block' },
          condition: {
            urlFilter: '/scoped-resource',
            resourceTypes: ['xmlhttprequest'],
          },
        },
      ]),
    );
    let hits = 0;
    const server = require('node:http').createServer((req, res) => {
      if (req.url.startsWith('/scoped-resource')) hits++;
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'text/html');
      res.end('fixture');
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const target = session.fromPartition('persist:optional');
    await target.setProxy({ mode: 'direct' });
    let prompts = 0;
    const api = new ElectronChromeExtensions({
      session: target,
      requestPermissions: async (_extension, change) => {
        assert.deepEqual(change.origins, [pattern]);
        return ++prompts === 2;
      },
    });
    adapters.attachExtensionBrowserAPIs(api);
    adapters.attachSharedExtensionStorage(api, () => 'profile');
    adapters.attachExtensionFiltering(target);
    const extension = await target.extensions.loadExtension(dir);
    await adapters.initializeExtensionRules(target, extension, () =>
      assert(target.extensions.getExtension(extension.id)),
    );
    const create = () =>
      new BrowserWindow({
        show: false,
        webPreferences: {
          session: target,
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      });
    const page = create(),
      control = create();
    await control.loadURL('chrome-extension://' + extension.id + '/check.html');
    await page.loadURL('http://fixture.test:' + server.address().port + '/');
    const call = (method) =>
      control.webContents.executeJavaScript(
        `chrome.permissions.${method}({origins:[${JSON.stringify(pattern)}]})`,
        true,
      );
    const fetchResource = () =>
      page.webContents.executeJavaScript(
        "fetch('/scoped-resource',{cache:'no-store'}).then(r=>r.ok,()=>false)",
      );
    assert.equal(await call('contains'), false);
    assert.equal(await call('request'), false);
    assert.equal(await fetchResource(), true);
    assert.equal(hits, 1);
    assert.equal(await call('request'), true);
    assert.equal(await call('contains'), true);
    assert.equal(await fetchResource(), false);
    assert.equal(hits, 1);
    assert.equal(await call('remove'), true);
    assert.equal(await call('contains'), false);
    assert.equal(await fetchResource(), true);
    assert.equal(hits, 2);
    assert.equal(prompts, 2);
    await control.webContents.executeJavaScript(
      "chrome.declarativeNetRequest.updateEnabledRulesets({disableRulesetIds:['scope']})",
    );
    control.destroy();
    target.extensions.removeExtension(extension.id);
    const restored = await target.extensions.loadExtension(dir);
    const probe = create();
    await probe.loadURL('chrome-extension://' + restored.id + '/check.html');
    assert.deepEqual(
      await probe.webContents.executeJavaScript(
        'chrome.declarativeNetRequest.getEnabledRulesets()',
      ),
      [],
    );
    probe.destroy();
    page.destroy();
    target.extensions.removeExtension(extension.id);
    server.close();
    console.log(
      'PASS: optional host denial, approval, filtering and live revocation',
    );
    clearTimeout(timer);
    app.quit();
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
