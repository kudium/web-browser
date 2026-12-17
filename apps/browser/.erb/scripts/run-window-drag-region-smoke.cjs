const { runElectron } = require('./background-electron.cjs');
// --os-mouse moves the real pointer, so it needs a real window.
const args = process.argv.slice(2);
const result = runElectron(
  'window-drag-region-smoke.cjs',
  args,
  args.includes('--os-mouse') ? { env: { KUDIUM_SMOKE_FOREGROUND: '1' } } : {},
);
if (result.error) throw result.error;
process.exit(result.status ?? 1);
