// Native regression for Electron's WebContents -> app certificate event dispatch.
// Run with Electron from apps/browser. Uses only a disposable profile and loopback.
const { app, BrowserWindow } = require('electron');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const { execFileSync } = require('child_process');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-certificate-smoke-'));
app.setPath('userData', root);
const key = path.join(root, 'key.pem');
const cert = path.join(root, 'cert.pem');
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes',
  '-keyout', key, '-out', cert, '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' });
require('esbuild').buildSync({ entryPoints: ['src/main/websiteCertificates.ts'],
  bundle: true, platform: 'node', outfile: path.join(root, 'handler.cjs') });
const { allowWebsiteCertificateErrors, certificateErrorFor } = require(path.join(root, 'handler.cjs'));
let secure, server, window;
const watchdog = setTimeout(() => app.exit(2), 15000);
const listen = (host) => new Promise((resolve) => host.listen(0, '127.0.0.1', resolve));
const close = (host) => new Promise((resolve) => host ? host.close(resolve) : resolve());

app.whenReady().then(async () => {
  secure = https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) },
    (_request, response) => response.end('Certificate fixture'));
  await listen(secure);
  const url = `https://127.0.0.1:${secure.address().port}/focus`;
  server = http.createServer((_request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end(`<input onfocus="fetch(${JSON.stringify(url).replaceAll('"', '&quot;')})">`);
  });
  await listen(server);
  window = new BrowserWindow({ width: 600, height: 500,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
  let appEvents = 0, changes = 0;
  app.on('certificate-error', (_event, contents, requestURL, error) => {
    assert.equal(contents, window.webContents);
    assert.equal(requestURL, url);
    assert.equal(error, 'net::ERR_CERT_AUTHORITY_INVALID');
    appEvents++;
  });
  const completed = new Promise((resolve) => {
    allowWebsiteCertificateErrors(window.webContents, () => { changes++; resolve(); });
  });
  await window.loadURL(`http://127.0.0.1:${server.address().port}`);
  await window.webContents.executeJavaScript("document.querySelector('input').focus();undefined");
  await completed;
  assert.equal(appEvents, 1, 'App event dispatch completes before the native request callback');
  assert.equal(changes, 1);
  assert.equal(certificateErrorFor(window.webContents.session, new URL(url).origin), 'net::ERR_CERT_AUTHORITY_INVALID');
  window.destroy();
  await Promise.all([close(server), close(secure)]);
  clearTimeout(watchdog);
  fs.rmSync(root, { recursive: true, force: true });
  console.log('Website certificate native smoke passed: input-triggered TLS error, app event dispatch and clean shutdown.');
  app.quit();
}).catch((error) => {
  console.error(error);
  clearTimeout(watchdog);
  fs.rmSync(root, { recursive: true, force: true });
  app.exit(1);
});
