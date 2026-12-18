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
const { allowWebsiteCertificateErrors, allowRejectedCertificate, certificateErrorFor, untrustedCertificate } = require(path.join(root, 'handler.cjs'));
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
    assert.equal(new URL(requestURL).origin, new URL(url).origin);
    assert.equal(error, 'net::ERR_CERT_AUTHORITY_INVALID');
    appEvents++;
  });
  let completed;
  const next = () => new Promise((resolve) => { completed = resolve; });
  allowWebsiteCertificateErrors(window.webContents, () => { changes++; completed?.(); });
  const origin = new URL(url).origin;

  // 1. Opening the page fails: an invalid certificate is no longer accepted silently.
  const page = `${origin}/page`;
  await assert.rejects(window.loadURL(page), /ERR_CERT_AUTHORITY_INVALID/);
  assert.equal(certificateErrorFor(window.webContents.session, origin), undefined);
  assert.equal(changes, 0);

  // 2. The person chooses to visit anyway: that certificate loads, marked untrusted.
  assert.equal(allowRejectedCertificate(window.webContents.session, page), true);
  const loaded = next();
  await window.loadURL(page);
  await loaded;
  assert.equal(certificateErrorFor(window.webContents.session, origin), 'net::ERR_CERT_AUTHORITY_INVALID');
  assert.equal(untrustedCertificate(window.webContents), true);

  // 3. The native callback still completes after app event dispatch (Electron 45 use-after-free guard).
  const fetched = next();
  await window.webContents.executeJavaScript(`fetch(${JSON.stringify(url)}).then(() => 'ok', () => 'failed')`);
  await Promise.race([fetched, new Promise((resolve) => setTimeout(resolve, 500))]);
  assert(appEvents >= 1, 'App event dispatch completes before the native request callback');
  window.destroy();
  await Promise.all([close(server), close(secure)]);
  clearTimeout(watchdog);
  fs.rmSync(root, { recursive: true, force: true });
  console.log('Website certificate native smoke passed: rejected by default, visit-anyway exception, app event dispatch and clean shutdown.');
  app.quit();
}).catch((error) => {
  console.error(error);
  clearTimeout(watchdog);
  fs.rmSync(root, { recursive: true, force: true });
  app.exit(1);
});
