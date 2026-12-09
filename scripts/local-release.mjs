import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { releaseFileDigests } from './ci/release-file-digests.mjs';
import { selectRelease } from './ci/select-browser-release.mjs';
import { validateManifests } from './ci/browser-release-targets.mjs';
import localPasskeyProfiles from '../apps/browser/.erb/scripts/local-passkey-signing.cjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const identity = 'Developer ID Application: Kudium LTD (79VCL28M9P)';

export function options(args) {
  const mode = args.shift();
  if (!['test', 'beta', 'stable'].includes(mode)) throw new Error('Choose test, beta or stable');
  let bump = 'auto', dryRun = false, retry;
  while (args.length) {
    const arg = args.shift();
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--bump') bump = args.shift();
    else if (arg === '--retry') {
      retry = args.shift();
      if (!retry) throw new Error('Supply the version tag after --retry');
    }
    else throw new Error(`Unknown option: ${arg}`);
  }
  if (!['auto', 'patch', 'minor', 'major'].includes(bump)) throw new Error('Invalid version bump');
  if (retry && (!/^v\d+\.\d+\.\d+(?:-beta\.[1-9]\d*)?$/.test(retry) ||
    (retry.includes('-beta.') ? 'beta' : 'stable') !== mode)) throw new Error('Retry tag must match the release channel');
  if (mode === 'test' && (retry || bump !== 'auto')) throw new Error('Test builds do not create release versions');
  return { mode, bump, dryRun, retry };
}

export function buildSteps(checkout, artifacts, tag) {
  const browser = path.join(checkout, 'apps/browser');
  const steps = [
    ['npm', ['ci', '--prefer-offline'], browser],
    // Electron 45 no longer installs its runtime during npm ci.
    // The installer checks the downloaded/cached distribution's upstream checksum.
    ['node', ['node_modules/electron/install.js'], browser],
    ['node', ['--test', 'scripts/release-update-metadata.test.cjs', 'scripts/local-passkey-signing.test.cjs'], checkout],
    ['npx', ['tsc', '--noEmit'], browser],
    // Recyclable workers bound transform-cache memory across the full
    // suite. In-band execution retains it until exit and can exhaust Mac swap.
    ['npm', ['test', '--', '--maxWorkers=2', '--workerIdleMemoryLimit=768MB', '--roots', 'src', '--config', '.erb/configs/jest.ci.cjs'], browser],
    ['npm', ['run', 'test:extension-side-panels'], browser],
    ['npm', ['run', 'test:migrations'], browser],
    ['node', ['scripts/ci/prepare-browser-release.mjs', tag], checkout],
    ['npm', ['run', 'build'], browser],
    ['node', ['.erb/scripts/run-extension-side-panel-smoke.cjs', '--ui'], browser],
    ['node', ['.erb/scripts/run-autofill-password-smoke.cjs'], browser],
    ['node', ['.erb/scripts/run-window-drag-region-smoke.cjs'], browser],
    ['node', ['.erb/scripts/run-ai-working-tabs-layout-smoke.cjs'], browser],
    ['node', ['.erb/scripts/run-ai-chat-ui-smoke.cjs'], browser],
  ];
  for (const arch of ['arm64', 'x64']) {
    const build = path.join(artifacts, 'builds', arch);
    steps.push(
      ['npx', ['electron-builder', 'build', '--config', '.erb/configs/electron-builder.web.cjs', '--publish', 'never', '--dir', '--mac', `--${arch}`, `-c.directories.output=${build}`], browser, { RELEASE_DEFER_NOTARIZATION: 'true' }],
    );
  }
  // Submit both architectures before waiting for Apple's asynchronous review.
  for (const arch of ['arm64', 'x64']) {
    const build = path.join(artifacts, 'builds', arch);
    const application = path.join(build, arch === 'arm64' ? 'mac-arm64' : 'mac', 'Kudium Browser.app');
    steps.push(
      ['node', ['.erb/scripts/notarize.js', application], browser],
      ['npx', ['electron-builder', 'build', '--config', '.erb/configs/electron-builder.web.cjs', '--publish', 'never', '--prepackaged', application, '--mac', `--${arch}`, `-c.directories.output=${build}`], browser],
      ['node', ['scripts/ci/verify-macos-release.mjs', build], checkout],
      ['node', ['scripts/ci/collect-browser-release.mjs', 'darwin', arch, tag.includes('-beta.') ? 'beta' : 'stable'], checkout, { RELEASE_BUILD_DIR: build, RELEASE_ARTIFACTS_DIR: path.join(artifacts, 'installers') }],
      ['node', ['scripts/ci/prune-release-application.mjs', build, path.join(artifacts, 'installers', `darwin-${arch}`)], checkout],
    );
  }
  return steps;
}

export function run(command, args, cwd = root, env = process.env, log, timingFile) {
  const label = `${command} ${args.join(' ')}`;
  console.log(`→ ${label}`);
  const started = Date.now();
  const record = (event) => {
    if (timingFile) fs.appendFileSync(timingFile, `${JSON.stringify(event)}\n`, { mode: 0o600 });
  };
  record({ event: 'start', command, args, startedAt: new Date(started).toISOString() });
  if (log !== undefined) fs.writeSync(log, `\n→ ${label}\n`);
  const result = spawnSync(command, args, { cwd, env, stdio: log !== undefined ? ['inherit', log, log] : 'inherit' });
  const durationMs = Date.now() - started;
  const message = `  ${result.status === 0 ? 'Completed' : 'Failed'} in ${(durationMs / 1000).toFixed(1)}s`;
  record({ event: 'finish', command, args, startedAt: new Date(started).toISOString(), durationMs, status: result.status, signal: result.signal });
  console.log(message);
  if (log !== undefined) fs.writeSync(log, `${message}\n`);
  if (result.error || result.status !== 0) throw new Error(`${command} failed${log ? '; see the retained build.log' : ''}`);
}
function git(...args) {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr.trim() || 'Git command failed');
  return result.stdout.trim();
}
function pushRelease(commit, tag, execute = run) {
  const alreadyOnMain = spawnSync('git', ['merge-base', '--is-ancestor', commit, 'origin/main'], { cwd: root }).status === 0;
  if (!alreadyOnMain) git('merge-base', '--is-ancestor', 'origin/main', commit);
  execute('git', ['push', '--atomic', 'origin', ...(!alreadyOnMain ? [`${commit}:refs/heads/main`] : []), `refs/tags/${tag}`]);
}
export function releaseEnvironment(config, baseEnv, publicationOnly = false) {
  const env = { ...baseEnv, RELEASE_SIGNING_REQUIRED: 'true', CSC_NAME: identity, CSC_IDENTITY_AUTO_DISCOVERY: 'true' };
  if (!publicationOnly) {
    if (config.appleApiKeyPath && !env.APPLE_API_KEY) env.APPLE_API_KEY = fs.readFileSync(config.appleApiKeyPath, 'utf8');
    env.APPLE_API_KEY_ID ||= config.appleApiKeyId;
    env.APPLE_API_ISSUER ||= config.appleApiIssuer;
    env.KUDIUM_LOCAL_PASSKEY_PROVISIONING_PROFILE ||= config.localPasskeyProvisioningProfile;
  }
  env.RELEASE_PUBLISH_TOKEN ||= config.publishToken;
  const required = publicationOnly ? ['RELEASE_PUBLISH_TOKEN'] : env.APPLE_API_KEY?.trim()
    ? ['APPLE_API_KEY_ID', 'APPLE_API_ISSUER', 'RELEASE_PUBLISH_TOKEN']
    : ['APPLE_ID', 'APPLE_ID_PASS', 'APPLE_TEAM_ID', 'RELEASE_PUBLISH_TOKEN'];
  for (const name of required) if (!env[name]?.trim()) throw new Error(`Missing ${name}. Configure the private release config or your shell environment; never commit secrets.`);
  return env;
}
function credentials(publicationOnly = false) {
  const configPath = process.env.KUDIUM_RELEASE_CONFIG || path.join(os.homedir(), 'Library/Application Support/Kudium/release.json');
  const config = fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, 'utf8')) : {};
  const env = releaseEnvironment(config, process.env, publicationOnly);
  if (!publicationOnly && env.KUDIUM_LOCAL_PASSKEY_PROVISIONING_PROFILE)
    localPasskeyProfiles.readLocalPasskeyProfile(env.KUDIUM_LOCAL_PASSKEY_PROVISIONING_PROFILE);
  const github = spawnSync('gh', ['auth', 'status'], { encoding: 'utf8' });
  if (github.error || github.status !== 0) throw new Error('Authenticate GitHub CLI with release write access before building');
  const identities = spawnSync('security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' });
  if (!identities.stdout?.includes(identity)) throw new Error('Install the Kudium Developer ID certificate and private key in Keychain first');
  return env;
}

export function verifyArtifacts(directory, tag, channel) {
  const manifests = ['arm64', 'x64'].map((arch) => {
    const target = path.join(directory, 'installers', `darwin-${arch}`);
    const manifest = JSON.parse(fs.readFileSync(path.join(target, 'manifest.json'), 'utf8'));
    if (manifest.version !== tag.slice(1) || manifest.channel !== channel || manifest.platform !== 'darwin' || manifest.arch !== arch) throw new Error('Artifacts do not match the requested release');
    if (!Array.isArray(manifest.files) || !['.zip', '.dmg'].every((suffix) => manifest.files.some((file) => new URL(file.url).pathname.endsWith(suffix)))) throw new Error('Release requires both the update ZIP and DMG installer');
    for (const file of manifest.files) {
      const digest = releaseFileDigests(path.join(target, path.basename(new URL(file.url).pathname)));
      if (digest.size !== file.size || digest.sha512 !== file.sha512) throw new Error('Artifact checksum mismatch; publication blocked');
    }
    return manifest;
  });
  validateManifests(manifests, 'macos');
}

export function cleanupPublishedArtifacts(directory, tag, channel) {
  const record = JSON.parse(fs.readFileSync(path.join(directory, 'release.json'), 'utf8'));
  const publication = JSON.parse(fs.readFileSync(path.join(directory, 'publication.json'), 'utf8'));
  if (!record.verified || record.tag !== tag || record.channel !== channel ||
    publication.version !== tag.slice(1) || publication.channel !== channel || !publication.verifiedAt)
    throw new Error('Only a verified, published release can discard rebuildable files');
  // Installer pairs remain available for the full signature/metadata retry gate.
  verifyArtifacts(directory, tag, channel);
  for (const arch of ['arm64', 'x64']) {
    const retained = path.join(directory, 'builds', arch, 'notarization.json');
    const record = fs.existsSync(retained) ? retained : path.join(directory, 'builds', arch, arch === 'arm64' ? 'mac-arm64' : 'mac', 'notarization.json');
    if (fs.existsSync(record)) fs.copyFileSync(record, path.join(directory, `notarization-${arch}.json`));
  }
  for (const relative of ['builds', 'source/apps/browser/node_modules', 'source/apps/browser/release/app/node_modules'])
    fs.rmSync(path.join(directory, relative), { recursive: true, force: true });
}

export function main(args = process.argv.slice(2)) {
  const opt = options([...args]);
  if (process.platform !== 'darwin') throw new Error('These commands build macOS installers and must run on a Mac');
  if (opt.mode === 'test') {
    const output = path.join(root, 'apps/browser/release', `local-test-${Date.now()}`);
    console.log(`Local test build (${process.arch}), no push or publication. Output: ${output}`);
    if (opt.dryRun) return;
    const env = { ...process.env, CI: 'false', RELEASE_SIGNING_REQUIRED: 'false' };
    run('npm', ['run', 'build'], path.join(root, 'apps/browser'), env);
    run('npx', ['electron-builder', 'build', '--config', '.erb/configs/electron-builder.web.cjs', '--publish', 'never', '--mac', `--${process.arch}`, `-c.directories.output=${output}`], path.join(root, 'apps/browser'), env);
    console.log(`Test installer ready: ${output}`);
    return;
  }
  if (!opt.dryRun) {
    if (git('branch', '--show-current') !== 'main') throw new Error('Run beta/stable releases from main');
    if (git('status', '--porcelain')) throw new Error('Commit your changes first. Beta/stable releases require a clean working tree');
  }
  const commit = git('rev-parse', 'HEAD');
  const env = opt.dryRun ? {} : credentials(Boolean(opt.retry));
  if (!opt.dryRun) {
    run('git', ['fetch', 'origin', 'main', '--tags']);
    git('merge-base', '--is-ancestor', 'origin/main', commit);
  }
  const tag = opt.retry || selectRelease(opt.bump, opt.mode, git('tag', '--list').split('\n'));
  const artifacts = path.join(root, 'release-artifacts', 'local', tag);
  const checkout = path.join(artifacts, 'source');
  const steps = buildSteps(checkout, artifacts, tag);
  console.log(`${opt.retry ? 'Retrying publication of' : 'Building'} ${tag} (${opt.mode}) from ${commit}`);
  if (opt.dryRun) {
    console.log(JSON.stringify({ tag, channel: opt.mode, artifacts, steps: steps.map(([command, args]) => [command, ...args]), finalSteps: ['Push main and version tag atomically', `Publish ${opt.mode} feed after both architectures pass`] }, null, 2));
    return;
  }
  env.RELEASE_CHANNEL = opt.mode;
  env.RELEASE_VERSION = tag;
  // Shared unsigned helpers are re-signed and fully verified in each release.
  env.KUDIUM_NATIVE_BUILD_CACHE ||= path.join(os.homedir(), 'Library/Caches/Kudium/release-native');
  const timingFile = path.join(artifacts, 'stage-timings.jsonl');
  const execute = (command, args, cwd = root, stepEnv = env, log) =>
    run(command, args, cwd, stepEnv, log, timingFile);
  if (!opt.retry) {
    if (fs.existsSync(artifacts)) throw new Error(`Artifacts already exist at ${artifacts}. Inspect them; use --retry ${tag} only for a completed build`);
    fs.mkdirSync(path.dirname(artifacts), { recursive: true });
    fs.mkdirSync(artifacts);
    const log = fs.openSync(path.join(artifacts, 'build.log'), 'a', 0o600);
    try {
      execute('git', ['clone', '--shared', '--no-checkout', root, checkout]);
      execute('git', ['checkout', '--detach', commit], checkout);
      for (const [command, args, cwd, extra] of steps) execute(command, args, cwd, { ...env, ...extra }, log);
      verifyArtifacts(artifacts, tag, opt.mode);
      fs.writeFileSync(path.join(artifacts, 'release.json'), JSON.stringify({ tag, channel: opt.mode, commit, verified: true }, null, 2));
    } finally { fs.closeSync(log); }
    // Both verified artifacts exist before any push or publication.
    execute('git', ['tag', tag, commit]);
    pushRelease(commit, tag, execute);
  } else {
    const record = JSON.parse(fs.readFileSync(path.join(artifacts, 'release.json'), 'utf8'));
    if (!record.verified || record.tag !== tag || record.channel !== opt.mode || git('rev-parse', `${tag}^{commit}`) !== record.commit) throw new Error('Retry requires retained verified artifacts matching the release tag');
    for (const arch of ['arm64', 'x64']) execute('node', ['scripts/ci/verify-macos-release.mjs', path.join(artifacts, 'installers', `darwin-${arch}`)], root, env);
    verifyArtifacts(artifacts, tag, opt.mode);
    pushRelease(record.commit, tag, execute);
  }
  execute('node', ['scripts/ci/publish-browser-release.mjs', path.join(artifacts, 'installers'), 'macos'], root, env);
  try { cleanupPublishedArtifacts(artifacts, tag, opt.mode); }
  catch (error) { console.warn(`Published installers retained; rebuildable-file cleanup failed: ${error.message}`); }
  console.log(`Published ${tag} to ${opt.mode}. Artifacts and build log: ${artifacts}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let awake;
  try {
    if (process.platform === 'darwin' && !process.argv.includes('--dry-run')) {
      awake = spawn('/usr/bin/caffeinate', ['-ims', '-w', String(process.pid)], { stdio: 'ignore' });
      awake.on('error', error => console.error(`Could not prevent idle sleep: ${error.message}`));
      console.log('Preventing idle sleep during release. Keep the lid open and connect power; lid closure can still interrupt uploads.');
    }
    main();
  } catch (error) { console.error(error.message); process.exitCode = 1; }
  finally { awake?.kill(); }
}
