const { background } = require('./background-electron.cjs');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-panel-menu-'));
const env = { ...process.env, KUDIUM_PANEL_MENU_ROOT: root };
delete env.ELECTRON_RUN_AS_NODE;
try {
  const child = spawnSync(
    require('electron'),
    [...background(), path.join(__dirname, 'panel-context-menu-smoke.cjs')],
    {
      cwd: path.resolve(__dirname, '../..'),
      env,
      stdio: 'inherit',
      timeout: 45000,
    },
  );
  if (child.error) console.error(child.error.message);
  process.exitCode = child.status ?? 1;
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
