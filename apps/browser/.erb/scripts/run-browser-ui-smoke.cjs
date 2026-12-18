const { background } = require('./background-electron.cjs');
const { spawnSync } = require('child_process');
const path = require('path');
const appRoot = path.resolve(__dirname, '../..');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
env.KUDIUMBROWSER_SMOKE_OUTPUT ||= path.join(
  appRoot,
  'release',
  `local-ui-smoke-${new Date().toISOString().replace(/[:.]/g, '-')}`,
);
const result = spawnSync(
  require('electron'),
  [...background(), '.erb/scripts/browser-ui-smoke.cjs', ...process.argv.slice(2)],
  { cwd: appRoot, env, stdio: 'inherit', timeout: process.argv.includes('--switching-stress-only') ? 190000 : (process.argv.includes('--page-panels-only') || process.argv.includes('--space-sidebar-only') || process.argv.includes('--quick-tabs-only') || process.argv.includes('--space-search-only') || process.argv.includes('--tab-switcher-only') || process.argv.includes('--ai-background-only')) ? 160000 : 60000 },
);
if (result.error) console.error(result.error);
process.exitCode = result.error || result.status !== 0 ? result.status || 1 : 0;
