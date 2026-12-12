const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-page-safety-'));
const env = { ...process.env, KUDIUM_PAGE_SAFETY_SMOKE_DIRECTORY: directory };
delete env.ELECTRON_RUN_AS_NODE;
try {
  for (const script of ['ai-page-color-scheme-smoke.cjs', 'hook-page-idle-smoke.cjs']) {
    const result = spawnSync(require('electron'), [path.join(__dirname, script)], {
      env, stdio: 'inherit', timeout: 90000,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) { process.exitCode = result.status ?? 1; break; }
  }
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}
