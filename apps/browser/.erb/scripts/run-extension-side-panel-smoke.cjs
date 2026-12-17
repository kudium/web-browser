const { runElectron } = require('./background-electron.cjs');
const script = process.argv.includes('--marketplace')
  ? 'panel-marketplace-hooks-smoke.cjs'
  : process.argv.includes('--ui')
    ? 'sidebar-panel-ui-smoke.cjs'
    : process.argv.includes('--muse')
      ? 'muse-compatibility-smoke.cjs'
      : 'extension-side-panel-smoke.cjs';
const result = runElectron(script);
if (result.error) throw result.error;
process.exit(result.status ?? 1);
