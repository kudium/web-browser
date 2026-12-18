const { background } = require('./background-electron.cjs');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '../..');
const executable = process.env.KUDIUM_MEDIA_ELECTRON || require('electron');
const output = path.resolve(
  process.env.KUDIUM_MEDIA_OUTPUT ||
    path.join(
      root,
      'release',
      `local-media-${new Date().toISOString().replace(/[:.]/g, '-')}`,
      'capabilities.json',
    ),
);
const env = { ...process.env, KUDIUM_MEDIA_OUTPUT: output };
delete env.ELECTRON_RUN_AS_NODE;
const args = process.argv.slice(2);
if (
  args.some(
    (arg) => !['--initialize-widevine', '--widevine-playback'].includes(arg),
  )
) {
  console.error(
    'Usage: node .erb/scripts/run-browser-media-probe.cjs [--initialize-widevine] [--widevine-playback]',
  );
  process.exit(1);
}
if (!fs.existsSync(executable)) {
  console.error(
    'Electron executable is unavailable. Install browser dependencies first.',
  );
  process.exit(1);
}
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-media-probe-'));
env.KUDIUM_MEDIA_PROFILE = profile;
let run;
try {
  run = spawnSync(
    executable,
    [...background(), path.join(__dirname, 'browser-media-probe.cjs'), ...args],
    {
      cwd: root,
      env,
      stdio: 'inherit',
      timeout: 100000,
    },
  );
} finally {
  fs.rmSync(profile, { recursive: true, force: true });
}
if (run.error) console.error(run.error.message);
console.log(`Media capability report: ${output}`);
process.exit(run.error ? 1 : (run.status ?? 1));
