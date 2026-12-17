const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { runElectron } = require('./background-electron.cjs');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-page-safety-'));
const env = { KUDIUM_PAGE_SAFETY_SMOKE_DIRECTORY: directory };
try {
  for (const script of [
    'ai-page-color-scheme-smoke.cjs',
    'hook-page-idle-smoke.cjs',
  ]) {
    const result = runElectron(script, [], { env, timeout: 90000 });
    if (result.error) throw result.error;
    if (result.status !== 0) {
      process.exitCode = result.status ?? 1;
      break;
    }
  }
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}
