import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const GiB = 1024 ** 3;
export function architectureConcurrency({ freeBytes, memoryBytes = os.totalmem(), requested }) {
  if (requested !== undefined && !['1', '2'].includes(String(requested)))
    throw new Error('KUDIUM_RELEASE_ARCH_CONCURRENCY must be 1 or 2');
  if (freeBytes < 8 * GiB) throw new Error('Mac release preparation requires at least 8 GiB free disk space');
  const parallel = freeBytes >= 20 * GiB && memoryBytes >= 16 * GiB;
  if (String(requested) === '2' && !parallel)
    throw new Error('Two Mac release jobs require at least 20 GiB free disk and 16 GiB RAM');
  // Correctness fixtures passed, but timing varied. Parallel packaging remains
  // opt-in until a signed production benchmark establishes a repeatable gain.
  return requested === undefined ? 1 : Number(requested);
}

export function copyArchitectureSource(checkout, destination) {
  if (fs.existsSync(destination)) throw new Error('Architecture checkout already exists');
  const source = fs.realpathSync(checkout);
  let parent = path.resolve(destination);
  const missing = [];
  while (!fs.existsSync(parent)) { missing.unshift(path.basename(parent)); parent = path.dirname(parent); }
  const target = path.join(fs.realpathSync(parent), ...missing);
  if (target === source || target.startsWith(source + path.sep)) throw new Error('Architecture checkout must be outside common source');
  fs.cpSync(source, target, {
    recursive: true, mode: fs.constants.COPYFILE_FICLONE, verbatimSymlinks: true,
    filter: file => !path.relative(source, file).split(path.sep).some(part => part === 'node_modules' || part === '.git'),
  });
}

export function architectureSteps(checkout, artifacts, tag, arch) {
  if (!['arm64', 'x64'].includes(arch)) throw new Error('Unsupported Mac architecture');
  const browser = path.join(checkout, 'apps/browser');
  const build = path.join(artifacts, 'builds', arch);
  const application = path.join(build, arch === 'arm64' ? 'mac-arm64' : 'mac', 'Kudium Browser.app');
  const install = ['ci', '--prefer-offline', '--ignore-scripts', '--os=darwin', `--cpu=${arch}`];
  return [
    // Common JavaScript/universal assets are already built. Fresh target-specific
    // installs avoid copying host optional binaries or rebuilding shared modules.
    ['npm', install, browser],
    ['npm', install, path.join(browser, 'release/app')],
    ['node', ['.erb/scripts/patch-native-messaging.cjs'], browser],
    ['npx', ['--no-install', 'electron-builder', 'build', '--config', '.erb/configs/electron-builder.web.cjs', '--publish', 'never', '--dir', '--mac', `--${arch}`, `-c.directories.output=${build}`], browser, { RELEASE_DEFER_NOTARIZATION: 'true' }],
    ['node', ['.erb/scripts/notarize.js', application], browser],
    ['npx', ['--no-install', 'electron-builder', 'build', '--config', '.erb/configs/electron-builder.web.cjs', '--publish', 'never', '--prepackaged', application, '--mac', `--${arch}`, `-c.directories.output=${build}`], browser],
    ['node', ['scripts/ci/verify-macos-release.mjs', build], checkout],
    ['node', ['scripts/ci/collect-browser-release.mjs', 'darwin', arch, tag.includes('-beta.') ? 'beta' : 'stable'], checkout, { RELEASE_BUILD_DIR: build, RELEASE_ARTIFACTS_DIR: path.join(artifacts, 'installers') }],
    ['node', ['scripts/ci/prune-release-application.mjs', build, path.join(artifacts, 'installers', `darwin-${arch}`)], checkout],
  ];
}

// Each worker and its subprocesses belong to a dedicated process group. On
// failure, interrupt siblings and settle them before the parent may continue.
export async function runArchitectureJobs(jobs, { concurrency, log = console.log, killDelayMs = 5000 } = {}) {
  if (![1, 2].includes(concurrency)) throw new Error('Architecture concurrency must be 1 or 2');
  const running = new Set();
  let next = 0, failure;
  const abort = error => {
    failure ||= error;
    for (const worker of running) worker.stop();
  };
  const onInterrupt = () => abort(new Error('Mac architecture jobs interrupted'));
  process.on('SIGINT', onInterrupt);
  process.on('SIGTERM', onInterrupt);
  const execute = job => new Promise((resolve, reject) => {
    const child = spawn(job.command, job.args, { cwd: job.cwd, env: job.env || process.env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let killTimer, stopping = false, finished = false;
    const signal = value => {
      if (!child.pid) return;
      try { if (process.platform === 'win32') child.kill(value); else process.kill(-child.pid, value); }
      catch (error) { if (error.code !== 'ESRCH') log(`Could not stop ${job.name}: ${error.message}`); }
    };
    const worker = { stop() {
      if (stopping) return;
      stopping = true;
      signal('SIGTERM');
      killTimer = setTimeout(() => signal('SIGKILL'), killDelayMs);
    } };
    running.add(worker);
    let detail = '';
    child.stdout.on('data', bytes => log(`[${job.name}] ${bytes.toString().trimEnd()}`));
    child.stderr.on('data', bytes => { detail = (detail + bytes.toString()).slice(-4096); });
    const finish = error => {
      if (finished) return;
      finished = true;
      running.delete(worker);
      // Ensure a stopped worker cannot leave descendants behind after exiting.
      if (stopping || error) signal('SIGKILL');
      clearTimeout(killTimer);
      if (error) { abort(error); reject(error); } else resolve();
    };
    child.once('error', error => finish(error));
    child.once('close', code => {
      if (code !== 0 || stopping) finish(new Error(`Mac build ${job.name} failed${detail ? `: ${detail.trim()}` : ''}`));
      else finish();
    });
  });
  try {
    await Promise.allSettled(Array.from({ length: Math.min(concurrency, jobs.length) }, async () => {
      while (!failure && next < jobs.length) await execute(jobs[next++]);
    }));
    if (failure) throw failure;
  } finally {
    process.removeListener('SIGINT', onInterrupt);
    process.removeListener('SIGTERM', onInterrupt);
  }
}
