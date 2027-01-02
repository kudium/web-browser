/* eslint-disable */
const fs = require('fs');
const vm = require('vm');
const ts = require('typescript');
const assert = require('assert');
const { EventEmitter } = require('events');
const localFiles = { exports: {}, URL };
vm.runInNewContext(ts.transpileModule(
  fs.readFileSync('src/utils/localFileURL.ts', 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }
).outputText, localFiles);
const devices = { exports: {} };
vm.runInNewContext(ts.transpileModule(
  fs.readFileSync('src/browser/devices.ts', 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }
).outputText, devices);
const references = [];
const source = fs.readFileSync('src/main/main.ts', 'utf8');
const queue = source.slice(
  source.indexOf('const activeWindows:'),
  source.indexOf('let createAdditionalWindow:')
) + source.slice(
  source.indexOf('const deliverExternalLinks ='),
  source.indexOf('if (process.env.NODE_ENV')
);
const handlers = source.slice(
  source.indexOf('const openExternalLink ='),
  source.indexOf('registerHistory(')
);
const app = new EventEmitter();
let ready = false;
app.isReady = () => ready;
app.requestSingleInstanceLock = () => true;
const ipcMain = new EventEmitter();
const sent = [];
const host = {
  isDestroyed: () => false,
  isMinimized: () => true,
  restore() {},
  show() {},
  focus() {},
  webContents: {
    mainFrame: {},
    send: (_channel, request) => sent.push(request),
  },
};
const context = vm.createContext({
  ...localFiles.exports,
  isDeviceLink: devices.exports.isDeviceLink,
  revealDevices: () => false, // No open Devices owner in the cold-link fixture.
  openTabReference: value => references.push(value),
  app,
  ipcMain,
  process: { argv: ['KudiumBrowser', 'https://example.com/cold?q=1#anchor', 'kudium://devices', 'kudium://devices?connect=1'] },
  URL,
  randomUUID: require('crypto').randomUUID,
  MCP_APPROVAL_LINK: "kudium://mcp-approval",
  focusMCPApproval: () => {},
  queueHookInstallLink: () => {},
  deliverHookInstallLinks: () => {},
  // This fixture exercises HTTP links; tab-reference routing has its own acceptance suite.
  parseTabReference: () => null,
  MAIN_WINDOW: {},
  createNewWindow: async () => {},
});
vm.runInContext(
  ts
    .transpileModule(queue + handlers + '\nactiveWindows.main = host;', {
      compilerOptions: { target: ts.ScriptTarget.ES2022 },
    })
    .outputText.replace('activeWindows.main = host;', ''),
  context
);
context.host = host;
vm.runInContext('activeWindows.main = host;', context);
app.emit('open-url', { preventDefault() {} }, 'javascript:alert(1)');
app.emit('open-url', { preventDefault() {} }, 'file://remote/secret');
app.emit('open-url', { preventDefault() {} }, 'file:///Users/example/review.pdf');
ipcMain.emit('browser-tab-requests-ready', {
  sender: {},
  senderFrame: host.webContents.mainFrame,
});
assert.equal(sent.length, 0);
ipcMain.emit('browser-tab-requests-ready', {
  sender: host.webContents,
  senderFrame: {},
});
assert.equal(sent.length, 0);
ipcMain.emit('browser-tab-requests-ready', {
  sender: host.webContents,
  senderFrame: host.webContents.mainFrame,
});
assert.equal(sent.length, 2);
assert.deepEqual(references, ['kudium://devices']);
assert.equal(sent[0].action, 'open-external');
assert.equal(sent[0].url, 'https://example.com/cold?q=1#anchor');
assert.equal(sent[1].url, 'file:///Users/example/review.pdf');
ready = true;
app.emit('second-instance', {}, ['KudiumBrowser', 'https://example.com/running', 'kudium://devices/']);
setImmediate(() => {
  assert.equal(sent.length, 3);
  assert.deepEqual(references, ['kudium://devices', 'kudium://devices/']);
  assert.equal(sent[2].action, 'open-external');
  assert.equal(sent[2].url, 'https://example.com/running');
  console.log(
    'External links passed: cold queue, exact destination, running instance, scheme filtering, trusted main-frame handshake, external-link dispatch.'
  );
});
