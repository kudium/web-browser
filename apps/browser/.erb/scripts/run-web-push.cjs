const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runElectron } = require('./background-electron.cjs');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-push-'));
try {
  for (const phase of ['register', 'receive']) {
    const result = runElectron('web-push-smoke.cjs', [], {
      executable: process.env.KUDIUM_WEB_PUSH_ELECTRON || undefined,
      env: { KUDIUM_PUSH_ROOT: root, KUDIUM_PUSH_PHASE: phase },
      timeout: 45000,
    });
    if (result.status !== 0)
      throw result.error || Error('Web Push smoke failed during ' + phase);
  }
} finally {
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
