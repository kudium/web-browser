const { background } = require('./background-electron.cjs');
const crypto = require('node:crypto');
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { spawnSync } = require('node:child_process');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-shared-vault-')),
  dir = path.join(root, 'package');
fs.mkdirSync(dir);
const catalog = JSON.parse(
  fs.readFileSync(
    path.join(
      os.homedir(),
      'Library/Application Support/Electron/extensions.json',
    ),
    'utf8',
  ),
);
const installed = catalog.find(
  (item) => item.id === 'nngceckbapebfimnlniiiahkandclblb',
);
if (!installed)
  throw new Error(
    'Reviewed Bitwarden package required for its public manifest key',
  );
const { key } = JSON.parse(
  fs.readFileSync(path.join(installed.path, 'manifest.json'), 'utf8'),
);
fs.writeFileSync(
  path.join(dir, 'manifest.json'),
  JSON.stringify({
    manifest_version: 3,
    name: 'Disposable shared vault fixture',
    version: '1.0',
    key,
    permissions: ['storage'],
    background: { service_worker: 'background.js' },
  }),
);
fs.writeFileSync(
  path.join(dir, 'sidepanel-disabled.html'),
  '<!doctype html><title>Native storage fixture</title>',
);
fs.writeFileSync(
  path.join(dir, 'page.html'),
  '<title>Disposable shared vault fixture</title>',
);
fs.writeFileSync(
  path.join(dir, 'background.js'),
  `chrome.runtime.onMessage.addListener((message,sender,reply)=>{if(message!=='check-storage')return;Promise.all([chrome.storage.local.get('accountFixture'),chrome.storage.session.get('unlockFixture')]).then(([local,session])=>reply({account:local.accountFixture,unlocked:!!session.unlockFixture}));return true;});`,
);
const generic = path.join(root, 'generic-package');
fs.mkdirSync(generic);
const genericKey = crypto
  .generateKeyPairSync('rsa', { modulusLength: 1024 })
  .publicKey.export({ type: 'spki', format: 'der' })
  .toString('base64');
fs.writeFileSync(
  path.join(generic, 'manifest.json'),
  JSON.stringify({
    manifest_version: 3,
    name: 'Independent global extension',
    version: '1.0',
    key: genericKey,
    permissions: ['storage'],
  }),
);
fs.writeFileSync(
  path.join(generic, 'page.html'),
  '<title>Independent extension storage</title>',
);
const env = { ...process.env, KUDIUM_SHARED_VAULT_FIXTURE: root };
delete env.ELECTRON_RUN_AS_NODE;
try {
  require('./patch-extension-storage.cjs').patchInstalled();
  for (const args of [[], ['--restored']]) {
    const result = spawnSync(
      require('electron'),
      [...background(), path.join(__dirname, 'shared-bitwarden-storage-smoke.cjs'), ...args],
      { env, stdio: 'inherit', timeout: 60000 },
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
