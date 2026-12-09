const path = require('node:path');
const { spawnSync } = require('node:child_process');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
for (const fixture of ['ai-rich-responses-smoke.cjs', 'ai-reply-layout-smoke.cjs']) {
  const result = spawnSync(require('electron'), [path.join(__dirname, fixture)], {
    cwd: path.resolve(__dirname, '../..'), env, stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
