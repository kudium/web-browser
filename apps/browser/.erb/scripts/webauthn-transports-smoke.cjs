// No real credentials or devices: verify Chromium's platform and USB paths.
const { app, BrowserWindow, session } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const verifyWebAuthn = require('./webauthn-fixture.cjs');
const directory = fs.mkdtempSync(
  path.join(os.tmpdir(), 'kudium-webauthn-transports-'),
);
app.setPath('userData', path.join(directory, 'profile'));
const server = http.createServer((_request, response) => {
  response.setHeader('Content-Type', 'text/html');
  response.end(
    '<!doctype html><title>Disposable WebAuthn test</title><body></body>',
  );
});
const windows = [];
(async () => {
  await app.whenReady();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://localhost:${server.address().port}`;
  for (const partition of [
    'passkey-fixture-regular',
    'passkey-fixture-private',
  ]) {
    const target = session.fromPartition(partition);
    const window = new BrowserWindow({
      show: false,
      webPreferences: {
        session: target,
        sandbox: true,
        webSecurity: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    windows.push(window);
    for (const transport of ['internal', 'usb']) {
      await verifyWebAuthn(window.webContents, origin, transport);
      assert.equal(target.listenerCount('select-webauthn-account'), 0);
      console.log(
        `PASS: ${partition} ${transport}, verified registration and assertion signatures, RP/origin/challenge checks, tamper rejection, abort and iframe policy`,
      );
    }
  }
  assert.notEqual(
    windows[0].webContents.session,
    windows[1].webContents.session,
  );
  console.log(
    'Physical security keys, Touch ID ceremonies and phone pairing remain unverified.',
  );
})()
  .then(() => finish(0))
  .catch((error) => {
    console.error(error);
    finish(1);
  });
function finish(code) {
  windows.forEach((window) => {
    if (!window.isDestroyed()) window.destroy();
  });
  server.closeAllConnections();
  server.close();
  // Chromium can still flush the disposable profile while windows close.
  // Cleanup must not mask a failed assertion or accidentally report success.
  try {
    fs.rmSync(directory, { recursive: true, force: true, maxRetries: 3 });
  } catch {
    console.warn(`Disposable profile retained for cleanup: ${directory}`);
  }
  app.exit(code);
}
