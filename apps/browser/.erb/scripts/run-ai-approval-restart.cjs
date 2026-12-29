// Three independent Electron lifetimes sharing only a disposable profile.
const { runElectron } = require('./background-electron.cjs');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const profile = fs.mkdtempSync(
  path.join(os.tmpdir(), 'kudium-approval-restart-'),
);
try {
  for (const phase of ['grant', 'verify', 'revoked']) {
    const result = runElectron('ai-permission-policy-smoke.cjs', [], {
      env: {
        KUDIUM_APPROVAL_PHASE: phase,
        KUDIUM_APPROVAL_PROFILE: path.basename(profile),
      },
    });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      process.exitCode = 1;
      break;
    }
  }
} finally {
  fs.rmSync(profile, { recursive: true, force: true });
}
