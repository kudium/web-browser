const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-autofill-choices-'));
const env = { ...process.env, KUDIUM_AUTOFILL_SMOKE_DIRECTORY: directory };
delete env.ELECTRON_RUN_AS_NODE;
try {
  for (const script of ['autofill-password-choices-smoke.cjs', 'autofill-popup-placement-smoke.cjs']) {
    const result = spawnSync(require('electron'), [path.join(__dirname, script)], { env, stdio: 'inherit' });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
    if (process.exitCode !== 0) break;
  }
} finally {
  // The Electron process has exited, so Chromium cannot recreate its profile.
  fs.rmSync(directory, { recursive: true, force: true });
}
