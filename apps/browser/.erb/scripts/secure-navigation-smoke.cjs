// HTTPS upgrades, HTTP fallback and the IP check in real Chromium, against local
// servers. The IP check also contacts browser.kudium.com through a local proxy.
const { app, BrowserWindow, session } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const fail = (error) => {
  fs.writeSync(2, `${error?.stack || error}\n`);
  app.exit(1);
};
process.on('uncaughtException', fail);
process.on('unhandledRejection', fail);

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-secure-navigation-'));
app.setPath('userData', path.join(root, 'profile'));
app.on('window-all-closed', () => {});
const bundle = path.join(root, 'main.cjs');
require('esbuild').buildSync({
  stdin: {
    resolveDir: process.cwd(),
    contents: `export * from './src/main/secureNavigation';
export { allowWebsiteCertificateErrors } from './src/main/websiteCertificates';
export { applyAdvancedContents, checkConnection } from './src/main/advancedPreferences';
export { defaultAdvanced, defaultProxy } from './src/browser/advancedPreferences';
export { navigateAIPage } from './src/main/aiNavigation';`,
  },
  bundle: true, platform: 'node', external: ['electron', './siteData'], outfile: bundle,
});
fs.writeFileSync(path.join(root, 'siteData.js'), 'exports.clearSessionSiteData = async () => {};');
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=fixture', '-keyout', path.join(root, 'key.pem'), '-out', path.join(root, 'cert.pem')], { stdio: 'ignore' });
const runtime = require(bundle);

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
const until = async (check, label, limit = 12000) => {
  const end = Date.now() + limit;
  while (!(await check())) {
    assert(Date.now() < end, `Timed out: ${label}`);
    await pause(40);
  }
};
const log = [];
const plain = http.createServer((request, response) => {
  log.push(`http://${request.headers.host}${request.url} ${request.method}`);
  response.setHeader('Content-Type', 'text/html');
  response.end('<title>http</title>http');
});
const secure = https.createServer({ key: fs.readFileSync(path.join(root, 'key.pem')), cert: fs.readFileSync(path.join(root, 'cert.pem')) }, (request, response) => {
  const { host } = request.headers;
  log.push(`https://${host}${request.url} ${request.method}`);
  if (host === 'loop.example.com') {
    response.writeHead(302, { Location: `http://${host}${request.url}` });
    response.end();
  } else if (host === 'file.example.com') {
    response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="a.bin"' });
    response.write('start');
    setTimeout(() => response.end('end'), 8000);
  } else {
    response.setHeader('Content-Type', 'text/html');
    response.end('<title>https</title>https');
  }
});
const silent = net.createServer(() => {});
let tunnels = 0;
const proxy = http.createServer().on('connect', (request, client) => {
  tunnels += 1;
  const [host, port] = request.url.split(':');
  const upstream = net.connect(Number(port), host, () => {
    client.write('HTTP/1.1 200 OK\r\n\r\n');
    upstream.pipe(client);
    client.pipe(upstream);
  });
  upstream.on('error', () => client.destroy());
  client.on('error', () => upstream.destroy());
});

(async () => {
  const [httpPort, httpsPort, silentPort, proxyPort] = await Promise.all([plain, secure, silent, proxy].map(listen));
  const closed = net.createServer();
  const closedPort = await listen(closed);
  closed.close();
  const secured = { good: httpsPort, loop: httpsPort, badcert: httpsPort, file: httpsPort, slow: silentPort };
  app.commandLine.appendSwitch('host-resolver-rules', [
    ...Object.entries(secured).map(([name, port]) => `MAP ${name}.example.com:443 127.0.0.1:${port}`),
    `MAP *.example.com:443 127.0.0.1:${closedPort}`,
    `MAP *.example.com:80 127.0.0.1:${httpPort}`,
  ].join(','));
  await app.whenReady();

  let mode = 'upgrade';
  const open = (partition) => {
    const target = session.fromPartition(partition);
    target.setCertificateVerifyProc(({ hostname }, callback) => callback(hostname === 'badcert.example.com' ? -202 : 0));
    const window = new BrowserWindow({ show: false, webPreferences: { session: target, sandbox: true } });
    const contents = window.webContents;
    const tab = { window, contents, asked: [], failures: [] };
    tab.page = runtime.trackSecureNavigation(contents, () => mode, (url) => tab.asked.push(url));
    runtime.applyAdvancedContents(contents, { ...runtime.defaultAdvanced, adBlocking: false }, partition);
    runtime.allowWebsiteCertificateErrors(contents, () => {}, tab.page.requiresValidCertificate);
    contents.on('did-fail-load', (_event, code, _description, url, mainFrame) => {
      if (mainFrame && !tab.page.failed(code, url) && code !== -3) tab.failures.push([code, url]);
    });
    tab.load = (url) => contents.loadURL(url).catch(() => {});
    tab.at = (url) => until(() => contents.getURL() === url && !contents.isLoading(), `${url} (at ${contents.getURL()})`);
    return tab;
  };
  const tab = open('upgrade');

  await tab.load('http://good.example.com/a?b=1');
  await tab.at('https://good.example.com/a?b=1');
  assert(!log.some((entry) => entry.startsWith('http://good')), 'The HTTP address must not be contacted');

  for (const name of ['plain', 'badcert', 'loop']) {
    tab.load(`http://${name}.example.com/`);
    await tab.at(`http://${name}.example.com/`);
    assert.equal(await tab.contents.executeJavaScript('document.title'), 'http');
  }
  assert(!log.some((entry) => entry.startsWith('https://badcert')), 'An invalid certificate must not be accepted for an upgrade');
  const started = Date.now();
  tab.load('http://slow.example.com/');
  await tab.at('http://slow.example.com/');
  assert(Date.now() - started < 9000);
  const entries = tab.contents.navigationHistory.getAllEntries().map((entry) => entry.url);
  console.log('history', entries);
  assert.deepEqual(entries, ['https://good.example.com/a?b=1', 'http://plain.example.com/', 'http://badcert.example.com/', 'http://loop.example.com/', 'http://slow.example.com/']);
  tab.contents.navigationHistory.goBack();
  await tab.at('http://loop.example.com/');

  // Typed HTTPS addresses keep the existing certificate behaviour.
  await tab.load('https://badcert.example.com/typed');
  await tab.at('https://badcert.example.com/typed');
  assert.deepEqual(tab.failures, []);

  // Forms keep their body and address.
  await tab.load('https://good.example.com/');
  await tab.contents.executeJavaScript(`(()=>{const form=document.createElement('form');form.method='post';form.action='http://form.example.com/send';document.body.append(form);form.submit()})()`);
  await tab.at('http://form.example.com/send');
  assert(log.includes('http://form.example.com/send POST'));

  // A download that outlasts the timeout is not requested again over HTTP.
  tab.contents.session.on('will-download', (_event, item) => item.setSavePath(path.join(root, 'a.bin')));
  tab.load('http://file.example.com/');
  await pause(runtime.SECURE_TIMEOUT + 1500);
  assert.deepEqual(log.filter((entry) => entry.includes('file.example')), ['https://file.example.com/ GET']);

  // AI navigation waits for the page that finally opens.
  const ai = open('ai');
  const result = await runtime.navigateAIPage(ai.contents, 'http://plain.example.com/ai', new AbortController().signal);
  assert.equal(result.url, 'http://plain.example.com/ai');
  const upgraded = await runtime.navigateAIPage(ai.contents, 'http://good.example.com/ai', new AbortController().signal);
  assert.equal(upgraded.url, 'https://good.example.com/ai');

  mode = 'ask';
  const ask = open('ask');
  await ask.load('https://good.example.com/');
  log.length = 0;
  for (const url of ['http://plain.example.com/', 'http://loop.example.com/', 'http://port.example.com:8080/']) {
    ask.asked.length = 0;
    ask.load(url);
    await until(() => ask.asked.length, `ask ${url}`);
    await pause(150);
    assert.deepEqual(ask.asked, [url]);
  }
  assert(!log.some((entry) => entry.startsWith('http://')), 'Nothing may be sent over HTTP before the user agrees');
  ask.load('http://plain.example.com/');
  await until(() => ask.asked.length === 2, 'ask again');
  ask.page.allow('http://plain.example.com/');
  await ask.at('http://plain.example.com/');
  assert.deepEqual(ask.failures, []);
  console.log('ask history', ask.contents.navigationHistory.getAllEntries().map((entry) => entry.url));
  const other = open('ask-other');
  other.load('http://plain.example.com/');
  await until(() => other.asked.length, 'another login asks for itself');

  // WebRTC stays inside a group's proxy, and returns to the default without one.
  const proxied = { ...runtime.defaultProxy, mode: 'fixed_servers', rules: `127.0.0.1:${proxyPort}` };
  runtime.applyAdvancedContents(other.contents, { ...runtime.defaultAdvanced, profileProxies: { 'ask-other': proxied } }, 'ask-other');
  assert.equal(other.contents.getWebRTCIPHandlingPolicy(), 'disable_non_proxied_udp');
  runtime.applyAdvancedContents(other.contents, runtime.defaultAdvanced, 'ask-other');
  assert.equal(other.contents.getWebRTCIPHandlingPolicy(), 'default');

  // IP check, without saving or touching a group's session.
  const custom = { ...runtime.defaultProxy, mode: 'fixed_servers', rules: `127.0.0.1:${proxyPort}` };
  const through = await runtime.checkConnection(custom);
  assert(net.isIP(through.ip) && tunnels === 1, 'The check must use the chosen proxy');
  assert.match(through.country, /^[A-Z]{2}$/);
  const direct = await runtime.checkConnection({ ...runtime.defaultProxy, mode: 'direct' });
  assert(net.isIP(direct.ip) && tunnels === 1);
  for (const rules of [`127.0.0.1:${closedPort}`, `socks5://127.0.0.1:${closedPort}`])
    await assert.rejects(runtime.checkConnection({ ...custom, rules }), /through this proxy/);
  console.log('PASS: upgrade, refused, bad certificate, loop, timeout, history, forms, downloads, AI, ask, per-login choice, IP check');
  app.exit(0);
})().catch((error) => {
  fs.writeSync(2, `${log.join('\n')}\n`);
  fail(error);
});
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
