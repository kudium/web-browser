import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { options, buildSteps, verifyArtifacts, releaseEnvironment, cleanupPublishedArtifacts, run } from './local-release.mjs';
import { architectureSteps } from './ci/macos-architecture-jobs.mjs';
import { releaseFileDigests } from './ci/release-file-digests.mjs';
import { pruneReleaseApplication } from './ci/prune-release-application.mjs';
import { verifyMacRelease } from './ci/verify-macos-release.mjs';

test('stage timings and logs retain successful and failed commands without recording environment secrets', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'release-timing-'));
  const logPath = path.join(directory, 'build.log');
  const timingFile = path.join(directory, 'stage-timings.jsonl');
  const log = fs.openSync(logPath, 'a', 0o600);
  try {
    const env = { ...process.env, RELEASE_PUBLISH_TOKEN: 'fixture-secret' };
    run(process.execPath, ['-e', 'console.log("fixture output")'], directory, env, log, timingFile);
    assert.throws(() => run(process.execPath, ['-e', 'process.exit(7)'], directory, env, log, timingFile), /failed/);
    const text = fs.readFileSync(timingFile, 'utf8');
    const records = text.trim().split('\n').map(line => JSON.parse(line));
    assert.deepEqual(records.map(record => record.event), ['start', 'finish', 'start', 'finish']);
    assert.deepEqual(records.filter(record => record.event === 'finish').map(record => record.status), [0, 7]);
    assert(records.every(record => !Object.hasOwn(record, 'env')));
    assert(!text.includes('fixture-secret'));
    assert(records[1].durationMs >= 0);
    assert.equal(fs.statSync(timingFile).mode & 0o777, 0o600);
    assert.match(fs.readFileSync(logPath, 'utf8'), /fixture output[\s\S]*Completed in[\s\S]*Failed in/);
  } finally { fs.closeSync(log); fs.rmSync(directory, { recursive: true, force: true }); }
});

test('release dependencies prefer verified npm cache while keeping installation and audit enabled', () => {
  assert.deepEqual(buildSteps('/checkout', '/artifacts', 'v1.2.3')[0][1], ['ci', '--prefer-offline']);
});

test('window drag geometry is verified before signing installers', () => {
  const steps = buildSteps('/checkout', '/artifacts', 'v1.2.3');
  const drag = steps.findIndex(([, args]) => args.includes('.erb/scripts/run-window-drag-region-smoke.cjs'));
  const signing = steps.findIndex(([, args]) => args.includes('scripts/ci/build-macos-architectures.mjs'));
  assert(drag >= 0 && drag < signing);
});

test('publication retry does not read an unavailable notarization key, but still requires publication credentials', () => {
  const config = { appleApiKeyPath: '/unavailable/notarization-key.p8', publishToken: 'fixture-token' };
  assert.equal(releaseEnvironment(config, {}, true).RELEASE_PUBLISH_TOKEN, 'fixture-token');
  assert.throws(() => releaseEnvironment(config, {}), /ENOENT/);
  assert.throws(() => releaseEnvironment({}, {}, true), /Missing RELEASE_PUBLISH_TOKEN/);
  assert.throws(() => releaseEnvironment({ publishToken: 'fixture-token' }, {}), /Missing APPLE_ID/);
  assert.equal(releaseEnvironment(config, { RELEASE_PUBLISH_TOKEN: 'override' }, true).RELEASE_PUBLISH_TOKEN, 'override');
});

test('local passkey provisioning is passed to builds without changing publication retry', () => {
  const base = { APPLE_ID: 'fixture', APPLE_ID_PASS: 'fixture', APPLE_TEAM_ID: 'fixture', RELEASE_PUBLISH_TOKEN: 'fixture' };
  const config = { localPasskeyProvisioningProfile: '/private/profile' };
  assert.equal(releaseEnvironment(config, base).KUDIUM_LOCAL_PASSKEY_PROVISIONING_PROFILE, '/private/profile');
  assert.equal(releaseEnvironment(config, { ...base, KUDIUM_LOCAL_PASSKEY_PROVISIONING_PROFILE: '/override/profile' }).KUDIUM_LOCAL_PASSKEY_PROVISIONING_PROFILE, '/override/profile');
  assert.equal(releaseEnvironment(config, { RELEASE_PUBLISH_TOKEN: 'fixture' }, true).KUDIUM_LOCAL_PASSKEY_PROVISIONING_PROFILE, undefined);
});

test('installer verification rejects missing DMGs and inconsistent release targets', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'installer-pair-test-'));
  try {
    const zip = path.join(directory, 'Kudium-Browser-1.2.3-arm64.zip');
    fs.writeFileSync(zip, '');
    await assert.rejects(verifyMacRelease(directory), /one macOS update ZIP and one DMG/);
    const dmg = path.join(directory, 'Kudium-Browser-1.2.3-x64.dmg');
    fs.writeFileSync(dmg, '');
    await assert.rejects(verifyMacRelease(directory), /targets differ/);
    fs.renameSync(zip, path.join(directory, 'unversioned.zip'));
    await assert.rejects(verifyMacRelease(directory), /release version and target architecture/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('commands validate channels, version options and matching retry tags', () => {
  assert.deepEqual(options(['beta']), { mode: 'beta', bump: 'auto', dryRun: false, retry: undefined });
  assert.equal(options(['stable', '--bump', 'minor', '--dry-run']).bump, 'minor');
  assert.equal(options(['beta', '--retry', 'v1.2.3-beta.2']).retry, 'v1.2.3-beta.2');
  for (const args of [['production'], ['test', '--bump', 'major'], ['beta', '--retry'], ['stable', '--retry', 'v1.2.3-beta.1'], ['beta', '--bump', 'typo'], ['beta', '--unknown']]) assert.throws(() => options(args));
});

test('installer digests use bounded reads and match both checksums across chunk boundaries', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'release-digest-test-'));
  const bytes = Buffer.alloc(3 * 1024 * 1024 + 37, 91);
  try {
    const file = path.join(directory, 'installer.zip'); fs.writeFileSync(file, bytes);
    const read = fs.readSync;
    const spy = t.mock.method(fs, 'readSync', (...args) => {
      assert.ok(args[3] <= 1024 * 1024);
      return read(...args);
    });
    assert.deepEqual(releaseFileDigests(file), { size: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      sha512: createHash('sha512').update(bytes).digest('base64') });
    assert.ok(spy.mock.callCount() > 3);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('published cleanup retains source, logs and installer retry pairs and refuses incomplete releases', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'release-cleanup-test-'));
  try {
    for (const arch of ['arm64', 'x64']) {
      const target = path.join(directory, 'installers', `darwin-${arch}`); fs.mkdirSync(target, { recursive: true });
      const files = ['zip', 'dmg'].map(extension => {
        const name = `Kudium-Browser-1.2.3-${arch}.${extension}`;
        const file = path.join(target, name); fs.writeFileSync(file, 'verified fixture');
        return { url: `https://browser.kudium.com/${name}`, ...releaseFileDigests(file) };
      });
      fs.writeFileSync(path.join(target, 'manifest.json'), JSON.stringify({ version: '1.2.3', channel: 'stable', platform: 'darwin', arch, files }));
    }
    for (const relative of ['builds/arm64', 'source/apps/browser/node_modules', 'source/apps/browser/release/app/node_modules']) fs.mkdirSync(path.join(directory, relative), { recursive: true });
    fs.mkdirSync(path.join(directory, 'builds/arm64/mac-arm64'));
    fs.writeFileSync(path.join(directory, 'builds/arm64/mac-arm64/notarization.json'), '{"submissionId":"fixture"}');
    fs.writeFileSync(path.join(directory, 'build.log'), 'verification evidence');
    fs.writeFileSync(path.join(directory, 'source/apps/browser/package.json'), '{}');
    fs.writeFileSync(path.join(directory, 'release.json'), JSON.stringify({ tag: 'v1.2.3', channel: 'stable', verified: true }));
    assert.throws(() => cleanupPublishedArtifacts(directory, 'v1.2.3', 'stable'));
    assert.ok(fs.existsSync(path.join(directory, 'builds')));
    const build = path.join(directory, 'builds/arm64');
    const installers = path.join(directory, 'installers/darwin-arm64');
    for (const suffix of ['zip', 'dmg']) {
      const name = `Kudium-Browser-1.2.3-arm64.${suffix}`;
      fs.copyFileSync(path.join(installers, name), path.join(build, name));
    }
    fs.writeFileSync(path.join(build, 'Kudium-Browser-1.2.3-arm64.zip'), 'corrupt');
    assert.throws(() => pruneReleaseApplication(build, installers), /checksum mismatch/);
    assert.ok(fs.existsSync(path.join(build, 'mac-arm64')));
    fs.copyFileSync(path.join(installers, 'Kudium-Browser-1.2.3-arm64.zip'), path.join(build, 'Kudium-Browser-1.2.3-arm64.zip'));
    pruneReleaseApplication(build, installers);
    assert.ok(!fs.existsSync(path.join(build, 'mac-arm64')));
    assert.ok(fs.existsSync(path.join(build, 'notarization.json')));
    fs.writeFileSync(path.join(directory, 'publication.json'), JSON.stringify({ version: '1.2.3', channel: 'stable', verifiedAt: new Date().toISOString() }));
    fs.mkdirSync(path.join(directory, 'architecture-source/arm64'), { recursive: true });
    fs.writeFileSync(path.join(directory, 'architecture-source/arm64/fixture'), 'disposable copy');
    cleanupPublishedArtifacts(directory, 'v1.2.3', 'stable');
    assert.ok(!fs.existsSync(path.join(directory, 'architecture-source')));
    assert.ok(!fs.existsSync(path.join(directory, 'builds')));
    assert.ok(!fs.existsSync(path.join(directory, 'source/apps/browser/node_modules')));
    assert.ok(fs.existsSync(path.join(directory, 'source/apps/browser/package.json')));
    assert.ok(fs.existsSync(path.join(directory, 'build.log')));
    assert.ok(fs.existsSync(path.join(directory, 'notarization-arm64.json')));
    verifyArtifacts(directory, 'v1.2.3', 'stable');
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('builds both architectures with separate output, verification and collection', () => {
  const steps = buildSteps('/checkout with spaces', '/output with spaces', 'v1.2.3-beta.1');
  assert.deepEqual(steps.slice(0, 8).map(([command, args]) => [command, args[0]]), [['npm', 'ci'], ['node', '.erb/scripts/browser-runtime.cjs'], ['node', '--test'], ['npx', 'tsc'], ['npm', 'test'], ['npm', 'run'], ['npm', 'run'], ['node', 'scripts/ci/prepare-browser-release.mjs']]);
  assert.deepEqual(steps[5][1], ['run', 'test:extension-side-panels']);
  assert.deepEqual(steps[4][1], ['test', '--', '--maxWorkers=2', '--workerIdleMemoryLimit=768MB', '--roots', 'src', '--config', '.erb/configs/jest.ci.cjs']);
  assert.ok(steps.some(([command, args, cwd]) => command === 'node' && args[0] === '.erb/scripts/run-extension-side-panel-smoke.cjs' && args.includes('--ui') && cwd === '/checkout with spaces/apps/browser'));
  assert.ok(steps.some(([command, args, cwd]) => command === 'node' && args[0] === '.erb/scripts/run-autofill-password-smoke.cjs' && cwd === '/checkout with spaces/apps/browser'));
  assert.ok(steps.some(([command, args, cwd]) => command === 'node' && args[0] === '.erb/scripts/run-ai-working-tabs-layout-smoke.cjs' && cwd === '/checkout with spaces/apps/browser'));
  assert.ok(steps.some(([command, args, cwd]) => command === 'node' && args[0] === '.erb/scripts/run-ai-chat-ui-smoke.cjs' && cwd === '/checkout with spaces/apps/browser'));
  assert.ok(steps.some(([command, args, cwd]) => command === 'node' && args[0] === '.erb/scripts/run-ai-page-safety-smoke.cjs' && cwd === '/checkout with spaces/apps/browser'));
  assert.deepEqual(steps[2][1], ['--test', 'scripts/release-update-metadata.test.cjs', 'scripts/local-passkey-signing.test.cjs',
    'scripts/ci/github-release-uploads.test.mjs', 'scripts/ci/publish-browser-release.test.mjs',
    'scripts/ci/macos-architecture-jobs.test.mjs', 'scripts/native-architecture.test.cjs',
    'scripts/release-stage-timing.test.cjs', 'scripts/notarization-queue.test.cjs', 'scripts/drm-runtime.test.cjs']);
  assert.equal(steps[2][2], '/checkout with spaces');
  const parallel = steps.at(-1);
  assert.deepEqual(parallel[1], ['scripts/ci/build-macos-architectures.mjs', '/checkout with spaces', '/output with spaces', 'v1.2.3-beta.1']);
  for (const arch of ['arm64', 'x64']) {
    const isolated = `/output with spaces/architecture-source/${arch}`;
    const job = architectureSteps(isolated, '/output with spaces', 'v1.2.3-beta.1', arch);
    assert(job[0][1].includes(`--cpu=${arch}`));
    assert(job[1][2].endsWith('/release/app'));
    const queued = job.findIndex(([, args]) => args.includes('--dir'));
    assert.equal(job[queued][3].RELEASE_DEFER_NOTARIZATION, 'true');
    const index = job.findIndex(([, args]) => args.includes('--prepackaged'));
    assert(queued < index);
    assert.equal(job[index - 1][1][0], '.erb/scripts/notarize.js');
    assert(job[index][1].includes(`-c.directories.output=/output with spaces/builds/${arch}`));
    assert.equal(job[index + 1][1][0], 'scripts/ci/verify-macos-release.mjs');
    assert.deepEqual(job[index + 2][1], ['scripts/ci/collect-browser-release.mjs', 'darwin', arch, 'beta']);
    assert.equal(job[index + 3][1][0], 'scripts/ci/prune-release-application.mjs');
    assert(job.every(([, , cwd]) => cwd.startsWith(isolated)));
  }
  assert.ok(!steps.some(([command]) => command === 'git'));
});

test('blocks corrupted artifacts, incomplete targets and a wrong channel before publication', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'local-release-test-'));
  try {
    for (const arch of ['arm64', 'x64']) {
      const target = path.join(directory, 'installers', `darwin-${arch}`);
      fs.mkdirSync(target, { recursive: true });
      const content = Buffer.from(`fixture-${arch}`);
      fs.writeFileSync(path.join(target, 'app.zip'), content);
      fs.writeFileSync(path.join(target, 'app.dmg'), content);
      fs.writeFileSync(path.join(target, 'manifest.json'), JSON.stringify({ version: '1.2.3-beta.1', channel: 'beta', platform: 'darwin', arch, files: ['zip', 'dmg'].map((extension) => ({ url: `https://browser.kudium.com/app.${extension}`, size: content.length, sha512: createHash('sha512').update(content).digest('base64') })) }));
    }
    verifyArtifacts(directory, 'v1.2.3-beta.1', 'beta');
    assert.throws(() => verifyArtifacts(directory, 'v1.2.3', 'stable'));
    const manifestPath = path.join(directory, 'installers/darwin-x64/manifest.json');
    const originalManifest = fs.readFileSync(manifestPath, 'utf8');
    const incomplete = JSON.parse(originalManifest);
    incomplete.files = incomplete.files.filter((file) => file.url.endsWith('.zip'));
    fs.writeFileSync(manifestPath, JSON.stringify(incomplete));
    assert.throws(() => verifyArtifacts(directory, 'v1.2.3-beta.1', 'beta'), /both/);
    fs.writeFileSync(manifestPath, originalManifest);
    fs.appendFileSync(path.join(directory, 'installers/darwin-x64/app.zip'), 'corruption');
    assert.throws(() => verifyArtifacts(directory, 'v1.2.3-beta.1', 'beta'), /checksum/);
    fs.rmSync(path.join(directory, 'installers/darwin-x64'), { recursive: true });
    assert.throws(() => verifyArtifacts(directory, 'v1.2.3-beta.1', 'beta'));
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

test('collector supports isolated output paths containing spaces and rejects stale checksums', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'release collector '));
  const build = path.join(directory, 'build #1');
  const artifacts = path.join(directory, 'artifacts');
  try {
    fs.mkdirSync(build);
    const version = JSON.parse(fs.readFileSync(new URL('../apps/browser/package.json', import.meta.url))).version;
    const content = Buffer.from('zip fixture');
    const yaml = `version: ${version}\nfiles:\n  - url: app.zip\n    size: ${content.length}\n    sha512: ${createHash('sha512').update(content).digest('base64')}\n`;
    fs.writeFileSync(path.join(build, 'app.zip'), content);
    fs.writeFileSync(path.join(build, 'beta-mac.yml'), yaml);
    const run = () => spawnSync(process.execPath, [fileURLToPath(new URL('./ci/collect-browser-release.mjs', import.meta.url)), 'darwin', 'arm64', 'beta'], { env: { ...process.env, RELEASE_BUILD_DIR: build, RELEASE_ARTIFACTS_DIR: artifacts }, encoding: 'utf8' });
    assert.equal(run().status, 0);
    const manifest = JSON.parse(fs.readFileSync(path.join(artifacts, 'darwin-arm64/manifest.json')));
    assert.equal(manifest.arch, 'arm64');
    fs.appendFileSync(path.join(build, 'app.zip'), 'changed');
    assert.notEqual(run().status, 0);
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});

import { fileURLToPath } from 'node:url';
