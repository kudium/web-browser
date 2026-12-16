const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-autofill-choices-'));
const env = { ...process.env, KUDIUM_AUTOFILL_SMOKE_DIRECTORY: directory };
delete env.ELECTRON_RUN_AS_NODE;
try {
  for (const script of ['autofill-password-choices-smoke.cjs', 'autofill-popup-placement-smoke.cjs']) {
    // The popup closes by design when its window loses focus. Someone using the
    // Mac can cause that, so only that case (75) runs the whole fixture again.
    let result;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      result = spawnSync(require('electron'), [path.join(__dirname, script)], { env, stdio: 'inherit' });
      if (result.status !== 75) break;
      console.log(`${script}: the window lost focus; running it again`);
    }
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
    if (process.exitCode !== 0) break;
  }
} finally {
  // The Electron process has exited, so Chromium cannot recreate its profile.
  fs.rmSync(directory, { recursive: true, force: true });
}
