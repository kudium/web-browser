const {
    app,
    BrowserWindow,
    WebContentsView,
    session,
    Notification,
    webContents,
  } = require('electron'),
  fs = require('fs'),
  path = require('path'),
  assert = require('assert'),
  { once } = require('events');
const root = process.env.KUDIUM_PUSH_ROOT,
  phase = process.env.KUDIUM_PUSH_PHASE;
assert(/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.KUDIUM_TEST_PUSH_ORIGIN));
app.setPath('userData', root);
app.setPath('sessionData', root);
const file = path.join(root, 'api.cjs');
require(path.resolve('node_modules/esbuild')).buildSync({
  stdin: {
    contents:
      "export * from './src/main/webPush'; export {LocalSecureStorage} from './src/main/secureStorage';export * from './src/main/siteSettings';export * from './src/main/websitePermissions';",
    resolveDir: process.cwd(),
  },
  bundle: true,
  minify: true,
  platform: 'node',
  external: ['electron'],
  outfile: file,
});
const marker = 'Kudium Push ' + path.basename(root);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (f) => {
  for (let i = 0; i < 140; i++) {
    if (await f()) return;
    await pause(100);
  }
  throw Error('timeout ' + f);
};
let api, browser;
async function run() {
  const sender = await import('web-push');
  api = require(file);
  const service = process.env.KUDIUM_TEST_PUSH_ORIGIN,
    origin = 'https://notify.test',
    profile = 'test';
  const ses = session.fromPartition('persist:kudiumbrowser-test');
  const reports = [];
  let locked = false;
  let suppressed = 0;
  let alert, opened;
  const original = Notification.prototype.show;
  Notification.prototype.show = function () {
    if (this.title === marker) alert = this;
    return original.call(this);
  };
  ses.serviceWorkers.on('console-message', (_, d) =>
    console.log('worker:', d.message.slice(0, 230)),
  );
  ses.serviceWorkers.on('running-status-changed', (d) =>
    console.log('worker', d.runningStatus),
  );
  ses.protocol.handle('https', (r) => {
    if (r.url.endsWith('sw.js'))
      return new Response(
        `
 self.addEventListener("notificationclick",e=>e.waitUntil(self.clients.openWindow("/inbox/42")))
 self.addEventListener("push" ,e=>{e.waitUntil((async()=>{
  const content=e.data.json()
  if(Notification.permission!=='granted')throw Error('Missing worker notification permission')
  const clients=await self.clients.matchAll({includeUncontrolled:true})
  const sub=await self.registration.pushManager.getSubscription()
  console.log('push received',clients.length,!!sub,Notification.permission)
  await fetch('/reports/'+clients.length+'/'+!!sub)
  await self.registration.showNotification(content.title,{body:content.body,silent:true})
 })().catch(e=>console.error(e.stack)))})`,
        { headers: { 'Content-Type': 'application/javascript' } },
      );
    if (r.url.includes('/reports/')) {
      reports.push(r.url);
      console.log('report:', r.url);
    }
    return new Response('<title>Push</title>', {
      headers: { 'Content-Type': 'text/html' },
    });
  });
  // Real encrypted store with a disposable OS key adapter, no Keychain changes.
  const storage = new api.LocalSecureStorage(root, {
    osIdentity: 'fixture',
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (s) => Buffer.from(s),
    decryptStringAsync: async (b) => ({
      result: b.toString(),
      shouldReEncrypt: false,
    }),
  });
  await storage.initialize();
  const start = () => {
    browser = new api.WebsitePush({
      storage,
      ready: Promise.resolve(),
      allowed: () => {
        if (locked) suppressed++;
        return !locked;
      },
      network: async () => {},
      service,
    });
    browser.onOpen = (owner, url) => {
      opened = { owner, url };
    };
  };
  const details = path.join(root, 'details.json');
  if (phase === 'register') {
    start();
    const owner = new BrowserWindow({ show: true });
    await owner.loadURL('about:blank');
    ses.setPermissionCheckHandler(api.websitePermissionCheckHandler(profile));
    ses.setPermissionRequestHandler(
      api.websitePermissionHandler(owner, profile),
    );
    const tab = new WebContentsView({ webPreferences: { session: ses } });
    owner.contentView.addChildView(tab);
    const page = tab.webContents;
    browser.bindPage(
      page,
      { profile, group: 'work', space: 'default' },
      () => true,
    );
    await page.loadURL(origin + '/inbox');
    await until(
      async () =>
        (await page.executeJavaScript('Notification.permission')) === 'default',
    );
    const vapid = sender.generateVAPIDKeys();
    console.log(
      'ready',
      await page.executeJavaScript(
        '(async()=>{await navigator.serviceWorker.register("/sw.js");self.reg=await navigator.serviceWorker.ready;return reg.pushManager.permissionState()})()',
      ),
    );
    const pending = page.executeJavaScript(
      'reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:' +
        JSON.stringify(vapid.publicKey) +
        '}).then(sub=>sub.toJSON())',
      true,
    );
    await until(async () => {
      const prompt = BrowserWindow.getAllWindows().find((w) => w !== owner);
      return (
        prompt &&
        prompt.webContents.executeJavaScript(`(() => {
        if (document.querySelector('h1')?.textContent !== 'Allow notifications?') return false;
        document.querySelector('#dialog-checkbox').checked = true;
        document.querySelector('#confirm').click();
        return true;
      })()`)
      );
    });
    const sub = await pending;
    assert.equal(
      api.getSiteSettings(profile, origin).permissions.notifications,
      'allow',
    );
    assert(sub.endpoint.startsWith(service));
    const saved = await page.executeJavaScript(
      'reg.pushManager.getSubscription().then(s=>s.toJSON())',
    );
    assert.deepEqual(sub, saved);
    assert(
      !fs.readFileSync(path.join(root, 'web-push.bin')).includes(sub.keys.auth),
    );
    assert.equal(
      await page.executeJavaScript(
        'reg.pushManager.getSubscription().then(s=>s.unsubscribe())',
      ),
      true,
    );
    assert.equal(
      await page.executeJavaScript('reg.pushManager.getSubscription()'),
      null,
    );
    const next = await page.executeJavaScript(
      'reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:' +
        JSON.stringify(vapid.publicKey) +
        '}).then(sub=>sub.toJSON())',
    );
    assert.notEqual(next.endpoint, sub.endpoint);
    fs.writeFileSync(details, JSON.stringify({ sub: next, vapid }), {
      mode: 0o600,
    });
    const end = once(page, 'destroyed');
    page.close();
    await end;
    console.log('tab destroyed', page.isDestroyed());
    await pause(1000);
    return;
  }
  const { sub, vapid } = JSON.parse(fs.readFileSync(details));
  assert.equal(webContents.getAllWebContents().length, 0);
  assert.equal(Object.keys(ses.serviceWorkers.getAllRunning()).length, 0);
  console.log('cold browser with zero tabs and zero workers');
  const send = async (keys) => {
    const msg = sender.generateRequestDetails(
      sub,
      JSON.stringify({ title: marker, body: 'encrypted hello' }),
      {
        TTL: 60,
        vapidDetails: { subject: 'mailto:test@example.org', ...keys },
      },
    );
    return (
      await fetch(msg.endpoint, {
        method: 'POST',
        headers: msg.headers,
        body: msg.body,
      })
    ).status;
  };
  const bad = await send(sender.generateVAPIDKeys());
  console.log('different sender', bad);
  assert.equal(bad, 403);
  const good = await send(vapid);
  console.log('authorized sender', good);
  assert.equal(good, 201);
  // First send is queued while the receiver is completely offline.
  start();
  await until(() => reports.length);
  assert(reports[0].endsWith('/0/true'));
  await until(async () =>
    (await Notification.getHistory()).some((n) => n.title === marker),
  );
  console.log(
    'PASS closed-tab encrypted push reached OS history, no page',
    webContents.getAllWebContents().length,
  );
  alert.emit('click');
  await until(() => opened);
  assert.equal(opened.url, origin + '/inbox/42');
  assert.equal(opened.owner.group, 'work');
  console.log(
    'PASS simulated OS click delivered to the correct worker and group',
  );
  assert.equal(await send(vapid), 201);
  await until(() => reports.length === 2);
  await pause(200);
  locked = true;
  browser.recheck();
  suppressed = 0;
  assert.equal(await send(vapid), 201);
  await until(() => suppressed > 0);
  assert.equal(reports.length, 2);
  console.log('PASS locked group did not dispatch');
  locked = false;
  api.updateSiteSettings(profile, origin, { permissions: {} });
  await pause(500);
  assert.equal(await send(vapid), 410);
  console.log('PASS revoked endpoint');
}
async function end(code) {
  try {
    for (const n of await Notification.getHistory())
      if (n.title === marker) Notification.remove(n.id);
  } catch {}
  browser?.dispose();
  app.exit(code);
}
app
  .whenReady()
  .then(run)
  .then(() => end(0))
  .catch((e) => {
    console.error(e.stack);
    end(1);
  });
setTimeout(() => app.exit(2), 26000).unref();
