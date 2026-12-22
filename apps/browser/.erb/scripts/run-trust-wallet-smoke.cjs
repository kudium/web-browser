const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomBytes } = require('node:crypto');
const { runElectron } = require('./background-electron.cjs');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-wallet-restart-'));
try {
  const env = {
    KUDIUM_WALLET_FIXTURE: root,
    KUDIUM_FIXTURE_PASSWORD: randomBytes(18).toString('hex') + 'T!9x',
  };
  for (const phase of ['--setup', '--restart']) {
    const result = runElectron(
      'trust-wallet-smoke.cjs',
      [...process.argv.slice(2), phase],
      { env },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) {
      process.exitCode = result.status ?? 1;
      break;
    }
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}
