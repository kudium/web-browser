const path = require('node:path');
const { runElectron } = require('./background-electron.cjs');
for (const fixture of [
  'ai-rich-responses-smoke.cjs',
  'ai-reply-layout-smoke.cjs',
]) {
  const result = runElectron(fixture, [], {
    cwd: path.resolve(__dirname, '../..'),
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
