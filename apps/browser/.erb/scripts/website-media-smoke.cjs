// Production permission handlers, loopback page, and synthetic Chromium devices.
const { app, BrowserWindow } = require('electron');
const path = require('node:path'),
  fs = require('node:fs'),
  os = require('node:os');
const http = require('node:http'),
  assert = require('node:assert/strict');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-website-media-'));
app.setPath('userData', root);
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
const file = path.join(root, 'permissions.cjs');
require('esbuild').buildSync({
  entryPoints: ['src/main/websitePermissions.ts'],
  bundle: true,
  platform: 'node',
  external: [
    'electron',
    './websiteMedia',
    './dialogs',
    './siteSettings',
    './preferences',
  ],
  outfile: file,
});
// Synthetic devices must never prompt the Mac for physical device access.
fs.writeFileSync(
  path.join(root, 'websiteMedia.js'),
  'exports.mediaAvailable=()=>true;exports.requestWebsiteMedia=async()=>true',
);
fs.writeFileSync(
  path.join(root, 'preferences.js'),
  "exports.getBrowserPreferences=()=>({permissions:'ask'})",
);
fs.writeFileSync(
  path.join(root, 'siteSettings.js'),
  'exports.siteOrigin=s=>new URL(s).origin; exports.getSiteSettings=()=>({permissions:global.choices});',
);
fs.writeFileSync(
  path.join(root, 'dialogs.js'),
  'exports.websitePermissionDialog=(origin,key)=>({origin,key});exports.showBrowserDialog=async ({},{key})=>{global.requested.push(key);return {response:1}}',
);
const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end('<title>Fixture</title>');
});
const finish = (code) => {
  server.close();
  for (const win of BrowserWindow.getAllWindows()) win.destroy();
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
  app.exit(code);
};
setTimeout(() => finish(1), 25000).unref();
app
  .whenReady()
  .then(async () => {
    const { websitePermissionHandler, websitePermissionCheckHandler } = require(
      file,
    );
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const owner = new BrowserWindow({
      show: false,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        backgroundThrottling: false,
      },
    });
    const web = owner.webContents,
      target = web.session;
    global.choices = {};
    global.requested = [];
    const request = websitePermissionHandler(owner, 'fixture');
    const check = websitePermissionCheckHandler('fixture');
    target.setPermissionCheckHandler(check);
    target.setPermissionRequestHandler(request);
    await owner.loadURL('http://127.0.0.1:' + server.address().port);
    const capture = (constraints) =>
      web.executeJavaScript(
        `(async()=>{try{
    const stream=await navigator.mediaDevices.getUserMedia(${JSON.stringify(constraints)});
    const tracks=stream.getTracks().map(track=>track.kind+':'+track.readyState);
    stream.getTracks().forEach(track=>track.stop());
    return tracks.sort();
  }catch(error){return [error.name,error.message]}})()`,
        true,
      );
    const both = { video: true, audio: true };
    const live = ['audio:live', 'video:live'];
    const first = await capture(both);
    console.log('First request', global.requested, first);
    assert.deepEqual(first, live);
    await web.executeJavaScript(`new Promise(resolve=>{
    const frame=document.createElement('iframe');
    frame.onload=()=>resolve(true);
    frame.src='/unrelated';
    document.body.append(frame);
  })`);
    assert.deepEqual(await capture(both), live);
    assert.deepEqual(global.requested, ['media']);
    global.choices = { camera: 'block', microphone: 'allow' };
    assert.equal((await capture({ video: true }))[0], 'NotAllowedError');
    assert.deepEqual(await capture({ audio: true }), ['audio:live']);
    global.choices = { camera: 'allow', microphone: 'allow' };
    assert.deepEqual(await capture(both), live);
    console.log(
      'PASS: camera and microphone, combined request, one-time permission, independent block and saved access.',
    );
    finish(0);
  })
  .catch((error) => {
    console.error(error);
    finish(1);
  });
