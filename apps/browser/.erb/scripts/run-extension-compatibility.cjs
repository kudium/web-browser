// Live Web Store packages. Keep all browser state, generated wallet material
// and raw extension output out of the checkout and the summary.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { runElectron } = require('./background-electron.cjs');

const groups = {
  permissions: ['extension-permission-smoke.cjs'],
  blockers: ['extensions-smoke.cjs'],
  passwords: [
    'extension-runtime-smoke.cjs',
    'extension-password-manager-smoke.cjs',
  ],
  wallet: ['run-trust-wallet-smoke.cjs'],
  productivity: ['muse-compatibility-smoke.cjs'],
};
const args = process.argv.slice(2);
const selected = args.length ? [...new Set(args)] : Object.keys(groups);
if (selected.some((name) => !Object.hasOwn(groups, name))) {
  throw new Error('Choose one or more of ' + Object.keys(groups).join(', '));
}
const output = path.resolve(
  __dirname,
  '../../release/local-extension-compatibility-' + Date.now(),
);
fs.mkdirSync(output, { recursive: true, mode: 0o700 });
const summary = { started: new Date().toISOString(), results: [] };
const save = () =>
  fs.writeFileSync(
    path.join(output, 'results.json'),
    JSON.stringify(summary, null, 2) + '\n',
  );
console.log('Results in', output);
for (const group of selected) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-compat-'));
  const env = {
    ...process.env,
    TMPDIR: tmp,
    TMP: tmp,
    TEMP: tmp,
    KUDIUM_SMOKE_FOREGROUND: '',
    KUDIUM_EXTENSION_REPORT_DIR: output,
  };
  try {
    for (const script of groups[group]) {
      console.log('Checking', group, script);
      const options = {
        env,
        stdio: 'pipe',
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
      };
      const start = Date.now();
      // The wallet wrapper creates one random fixture password for two launches.
      const run =
        script === 'run-trust-wallet-smoke.cjs'
          ? spawnSync(process.execPath, [path.join(__dirname, script)], options)
          : runElectron(script, [], options);
      const stdout = run.stdout || '';
      const passed = run.status === 0 && /^PASS[: ]/m.test(stdout);
      const result = {
        group,
        script,
        passed,
        elapsedMs: Date.now() - start,
        exit: run.status,
      };
      if (
        passed &&
        (group === 'blockers' ||
          script === 'extension-password-manager-smoke.cjs')
      ) {
        const name =
          group === 'blockers'
            ? 'extension-live-store.json'
            : 'extension-password-manager.json';
        const report = JSON.parse(
          fs.readFileSync(path.join(output, name), 'utf8'),
        );
        result.packages = [report.extension, report.secondExtension]
          .filter(Boolean)
          .map(({ id, version }) => ({ id, version }));
        result.nativeStartupWarnings = report.nativeStartupWarnings?.length;
      }
      if (group === 'wallet') {
        result.version = stdout.match(/^Version ([\d.]+)/m)?.[1];
        result.restart = stdout.includes('Step locked after process restart');
        result.virtualExtensionWebAuthn =
          stdout.includes("registration: 'ok'") &&
          stdout.includes('matched: true');
        result.automaticReopen =
          stdout.includes('Step verified fresh onboarding') &&
          !stdout.includes('WARN: wallet required reopening after reset');
        result.passed &&=
          result.restart && stdout.includes('Step verified fresh onboarding');
      }
      if (group === 'productivity') {
        result.blockedEmbed = stdout.includes(
          'WARN: Muse embedded frame blocked by vendor CSP',
        );
        result.version = stdout.match(/PASS Muse ([\d.]+)/)?.[1];
      }
      if (!result.passed) {
        process.exitCode = 1;
        result.failure = run.error?.code || run.signal || 'Check failed';
        const stderr = run.stderr || '';
        const stopped = stderr.match(/^FAIL Stopped at ([A-Za-z ,]{1,50})/m);
        if (group === 'wallet' && stopped)
          result.failure = 'Stopped at ' + stopped[1];
        if (
          group === 'productivity' &&
          stderr.includes('Muse runtime errors:')
        ) {
          result.failure = 'Muse runtime error';
          result.reason = [
            'Unknown context menu ID',
            'Receiving end does not exist',
            'ERR_NAME_NOT_RESOLVED',
            'ERR_FAILED',
            'ERR_CONNECTION_RESET',
            'Failed to fetch',
            'undeclared access',
          ].find(
            (reason) =>
              stderr.includes('Muse runtime errors: ' + reason) ||
              stderr
                .split('Muse runtime errors: ')[1]
                ?.split('\n')[0]
                ?.includes(reason),
          );
        }
        console.error('FAIL', script, result.failure, result.reason || '');
        // Do not echo untrusted extension output or wallet details.
        const location = (run.stderr || '')
          .split('\n')
          .reverse()
          .find((line) => line.includes(script + ':'));
        if (location)
          console.error(location.match(/[\w-]+\.cjs:\d+:\d+/)?.[0] || script);
      } else console.log('PASS', script);
      summary.results.push(result);
      save();
      if (!result.passed) break;
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  }
}
summary.finished = new Date().toISOString();
save();
