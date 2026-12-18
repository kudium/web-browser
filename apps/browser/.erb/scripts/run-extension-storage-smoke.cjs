const { background } = require('./background-electron.cjs');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const root = fs.mkdtempSync(
  path.join(os.tmpdir(), 'kudium-extension-storage-'),
);
const dir = path.join(root, 'package');
fs.mkdirSync(dir);
const key = crypto
  .generateKeyPairSync('rsa', { modulusLength: 1024 })
  .publicKey.export({ type: 'spki', format: 'der' })
  .toString('base64');
fs.writeFileSync(
  path.join(dir, 'manifest.json'),
  JSON.stringify({
    manifest_version: 3,
    name: 'Disposable account persistence',
    version: '1.0',
    key,
    permissions: ['storage'],
    background: { service_worker: 'worker.js' },
    storage: { managed_schema: 'schema.json' },
  }),
);
fs.writeFileSync(
  path.join(dir, 'schema.json'),
  JSON.stringify({
    type: 'object',
    properties: { policyFixture: { type: 'string' } },
  }),
);
fs.writeFileSync(
  path.join(dir, 'page.html'),
  '<title>Disposable extension storage</title>',
);
fs.writeFileSync(
  path.join(dir, 'worker.js'),
  `chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(message.command!=='storage-fixture')return;
 Promise.all([chrome.storage.local.get('accountFixture'),chrome.storage.session.get('unlockFixture'),chrome.storage.managed.get(null)]).then(([local,session,managed])=>reply({accountRetained:local.accountFixture==='dummy-signed-in-account',unlocked:session.unlockFixture==='dummy-session-key',policiesEmpty:Object.keys(managed).length===0}));return true;
});`,
);
const env = { ...process.env, KUDIUM_EXTENSION_STORAGE_FIXTURE: root };
delete env.ELECTRON_RUN_AS_NODE;
try {
  require('./patch-extension-storage.cjs').patchInstalled();
  for (const args of [[], ['--restored']]) {
    const result = spawnSync(
      require('electron'),
      [...background(), path.join(__dirname, 'extension-storage-smoke.cjs'), ...args],
      { env, stdio: 'inherit' },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) {
      process.exitCode = result.status || 1;
      break;
    }
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
