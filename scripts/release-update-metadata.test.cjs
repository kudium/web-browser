const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const metadata = require('../apps/browser/.erb/scripts/release-update-metadata.cjs');
const yaml = require('../apps/browser/node_modules/js-yaml');

test('release build configuration uses the updater metadata hook', () => {
  const config = require('../apps/browser/.erb/configs/electron-builder.web.cjs');
  assert.equal(config.afterPack, '.erb/scripts/release-update-metadata.cjs');
});

test('packaged metadata gate rejects corrupted and misconfigured updater settings', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-update-negative-'));
  try {
    const target = path.join(directory, 'app-update.yml');
    const expected = metadata.updateMetadata('darwin', 'arm64', 'stable');
    for (const [key, value] of [
      ['provider', 'github'], ['url', 'https://browser.kudium.com/updates/stable/darwin/${arch}'],
      ['url', 'https://example.com/updates/stable/darwin/arm64'],
      ['channel', 'beta'], ['useMultipleRangeRequest', true],
    ]) {
      fs.writeFileSync(target, yaml.dump({ ...expected, [key]: value }));
      assert.throws(() => metadata.verifyUpdateMetadata(directory, 'darwin', 'arm64', 'stable'), /Invalid packaged update metadata/);
    }
    fs.writeFileSync(target, 'url: [');
    assert.throws(() => metadata.verifyUpdateMetadata(directory, 'darwin', 'arm64', 'stable'));
    fs.writeFileSync(target, '');
    assert.throws(() => metadata.verifyUpdateMetadata(directory, 'darwin', 'arm64', 'stable'), /Invalid packaged update metadata/);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('signed directory builds include usable metadata for both architectures and channels', async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-update-metadata-'));
  const dependencies = require('../apps/browser/.erb/scripts/check-packaged-dependencies.cjs');
  const original = dependencies.default;
  const drm = require('../apps/browser/.erb/scripts/drm-signing.cjs');
  const originalDrm = drm.afterPack;
  const signing = process.env.RELEASE_SIGNING_REQUIRED;
  const releaseChannel = process.env.RELEASE_CHANNEL;
  dependencies.default = async () => {};
  drm.afterPack = async () => {
    assert(fs.existsSync(path.join(directory, 'app-update.yml')), 'Update metadata must be written before VMP signing');
  };
  try {
    process.env.RELEASE_SIGNING_REQUIRED = 'true';
    for (const channel of ['stable', 'beta']) {
      process.env.RELEASE_CHANNEL = channel;
      for (const [arch, builderArch] of [['x64', 1], ['arm64', 3]]) {
        await metadata.default({
          electronPlatformName: 'darwin', arch: builderArch,
          appOutDir: directory, targets: [{ name: 'dir' }],
          packager: { getResourcesDir: () => directory },
        });
        metadata.verifyUpdateMetadata(directory, 'darwin', arch, channel);
        assert.throws(() => metadata.verifyUpdateMetadata(directory, 'darwin', arch === 'x64' ? 'arm64' : 'x64', channel), /url/);
        assert.throws(() => metadata.verifyUpdateMetadata(directory, 'darwin', arch, channel === 'stable' ? 'beta' : 'stable'), /url/);
      }
    }
    fs.unlinkSync(path.join(directory, 'app-update.yml'));
    assert.throws(() => metadata.verifyUpdateMetadata(directory, 'darwin', 'arm64', 'stable'), /ENOENT/);
    process.env.RELEASE_SIGNING_REQUIRED = 'false';
    await metadata.default({});
    assert.equal(fs.existsSync(path.join(directory, 'app-update.yml')), false);
  } finally {
    dependencies.default = original;
    drm.afterPack = originalDrm;
    for (const [key, value] of [['RELEASE_SIGNING_REQUIRED', signing], ['RELEASE_CHANNEL', releaseChannel]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('macOS packages register web links and an HTML viewer without replacing other handlers',
  { skip: process.platform !== 'darwin' }, (t) => {
    const { execFileSync } = require('node:child_process');
    const { prepare } = require('../apps/browser/.erb/scripts/mac-browser-registration.cjs');
    const config = require('../apps/browser/.erb/configs/electron-builder.web.cjs');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-associations-'));
    t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
    const file = path.join(dir, 'Info.plist');
    const fixture = {
      CFBundleURLTypes: config.protocols.map(({ schemes, role }) => ({
        CFBundleURLSchemes: schemes, CFBundleTypeRole: role || 'Editor',
      })),
      CFBundleDocumentTypes: config.fileAssociations.map(({ ext, role }) => ({
        CFBundleTypeExtensions: [ext].flat(), CFBundleTypeRole: role,
      })).reverse(),
    };
    const write = () => {
      fs.writeFileSync(file, JSON.stringify(fixture));
      execFileSync('/usr/bin/plutil', ['-convert', 'xml1', file]);
    };
    write();
    prepare(file);
    prepare(file);
    const actual = JSON.parse(execFileSync('/usr/bin/plutil', ['-convert', 'json', '-o', '-', file]));
    const html = fixture.CFBundleDocumentTypes.find(doc => doc.CFBundleTypeExtensions.includes('html'));
    html.LSItemContentTypes = ['public.html'];
    assert.deepEqual(actual, fixture);
    fixture.CFBundleURLTypes = fixture.CFBundleURLTypes.filter(type => !type.CFBundleURLSchemes.includes('https'));
    write();
    assert.throws(() => prepare(file), /URL schemes/);
  });
