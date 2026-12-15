const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const runtime = require('../apps/browser/.erb/scripts/browser-runtime.cjs');
const signing = require('../apps/browser/.erb/scripts/drm-signing.cjs');

test('runtime archives reject corruption and unlisted architectures before download', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-runtime-check-'));
  try {
    const archive = path.join(root, 'fixture.zip');
    fs.writeFileSync(archive, 'verified fixture');
    const hash = createHash('sha256').update('verified fixture').digest('hex');
    await runtime.verifyArchive(archive, hash);
    fs.appendFileSync(archive, 'corrupted');
    await assert.rejects(
      runtime.verifyArchive(archive, hash),
      /checksum mismatch/,
    );
    await assert.rejects(runtime.runtimeArchive('untrusted'), /Unsupported/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('packaging rejects a stock-runtime fallback and records the verified target before signing', () => {
  const root = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudium-extracted-runtime-'),
  );
  const resources = path.join(root, 'Electron.app/Contents/Resources');
  const context = { electronPlatformName: 'darwin', appOutDir: root, arch: 3 };
  try {
    fs.mkdirSync(resources, { recursive: true });
    fs.writeFileSync(path.join(root, 'version'), '45.5.0');
    assert.throws(() => runtime.afterExtract(context), /requires the verified/);
    fs.writeFileSync(path.join(root, 'version'), runtime.version);
    fs.writeFileSync(
      path.join(resources, 'default_app.asar'),
      'default application',
    );
    runtime.afterExtract(context);
    assert.deepEqual(
      JSON.parse(fs.readFileSync(path.join(resources, 'kudium-runtime.json'))),
      {
        distribution: 'castlabs-ecs',
        version: runtime.version,
        arch: 'arm64',
        sha256: runtime.checksums.arm64,
      },
    );
    assert(!fs.existsSync(path.join(resources, 'default_app.asar')));
    assert(!fs.existsSync(path.join(root, 'version')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('VMP signing is noninteractive and verifies the actual package before Apple signing', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium vmp fixture '));
  const app = path.join(root, 'Kudium Browser.app');
  const signature = path.join(
    app,
    'Contents/Frameworks/Electron Framework.framework/Versions/A/Resources/Electron Framework.sig',
  );
  const calls = [];
  const execute = (command, args, options) => {
    calls.push({ command, args, options });
    if (args.includes('sign-pkg')) {
      fs.mkdirSync(path.dirname(signature), { recursive: true });
      fs.writeFileSync(signature, 'fixture');
      const resources = path.join(app, 'Contents/Resources');
      fs.mkdirSync(resources, { recursive: true });
      fs.writeFileSync(
        path.join(resources, 'kudium-runtime.json'),
        JSON.stringify({
          distribution: 'castlabs-ecs',
          version: runtime.version,
          arch: 'arm64',
          sha256: runtime.checksums.arm64,
        }),
      );
    }
    return { status: 0 };
  };
  try {
    assert.throws(
      () => signing.verifyApp(app, execute),
      /signature is missing/,
    );
    signing.signApp(app, execute);
    assert.deepEqual(
      calls.map((call) => call.args.slice(0, 4)),
      [
        ['-m', 'castlabs_evs.vmp', '--no-ask', 'sign-pkg'],
        ['-m', 'castlabs_evs.vmp', '--no-ask', 'verify-pkg'],
      ],
    );
    assert(
      calls.every(
        (call) =>
          call.args.at(-1) === root &&
          call.options.timeout ===
            (call.args.includes('sign-pkg') ? 600000 : 120000),
      ),
    );
    assert.throws(
      () =>
        signing.verifyApp(app, () => ({
          status: 1,
          stderr: 'private credentials',
        })),
      /EVS verify-pkg failed/,
    );
    assert.throws(
      () => signing.verifyApp(app, execute, 'x64'),
      /metadata is invalid/,
    );
    assert.throws(
      () => signing.preflight(() => ({ status: 1 })),
      /EVS refresh failed/,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('both packaging configurations select verified ECS archives and retain release metadata gates', () => {
  const ordinary = require('../apps/browser/.erb/configs/electron-builder.cjs');
  const release = require('../apps/browser/.erb/configs/electron-builder.web.cjs');
  assert.equal(ordinary.electronDist, runtime.electronDist);
  assert.equal(release.electronDist, runtime.electronDist);
  assert.equal(release.electronVersion, runtime.baseVersion);
  assert.equal(release.afterPack, '.erb/scripts/release-update-metadata.cjs');
});

test('service denial is reported separately from account authentication without exposing credentials', () => {
  assert.throws(
    () =>
      signing.evs('vmp', ['sign-pkg', '/test'], () => ({
        status: 1,
        stderr: 'ValidityError: Binary signature denied\nprivate credentials',
      })),
    (error) => {
      assert(error.message.includes('Binary signature denied'));
      assert(!error.message.includes('private credentials'));
      assert(!error.message.includes('authenticate'));
      return true;
    },
  );
});
