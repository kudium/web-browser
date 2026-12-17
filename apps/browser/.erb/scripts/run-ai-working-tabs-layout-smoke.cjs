const { runElectron } = require('./background-electron.cjs');
const result = runElectron(
  'ai-working-tabs-layout-smoke.cjs',
  process.argv.slice(2),
);
if (result.error) throw result.error;
process.exit(result.status ?? 1);
