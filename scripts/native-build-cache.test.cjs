const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { cachedNativeBuild, nativeBuildCacheKey } = require('../apps/browser/.erb/scripts/native-build-cache.cjs');

test('reuses helpers across isolated checkouts and invalidates source, recipe, headers and toolchain changes', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-native-cache-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const env = { KUDIUM_NATIVE_BUILD_CACHE: path.join(directory, 'cache') };
  let compiled = 0;
  const options = root => {
    fs.mkdirSync(path.join(root, 'headers'), { recursive: true });
    fs.writeFileSync(path.join(root, 'helper.swift'), 'original source');
    fs.writeFileSync(path.join(root, 'build.cjs'), 'original recipe');
    fs.writeFileSync(path.join(root, 'headers/api.h'), 'original header');
    return { name: 'fixture', root, output: path.join(root, 'out/helper'), tools: [],
      files: [path.join(root, 'helper.swift'), path.join(root, 'build.cjs'), path.join(root, 'headers')], inputs: { electron: '45' } };
  };
  const build = option => () => {
    compiled += 1;
    fs.mkdirSync(path.dirname(option.output), { recursive: true });
    fs.writeFileSync(option.output, `compiled ${compiled}`, { mode: 0o755 });
  };
  const first = options(path.join(directory, 'release-one'));
  const second = options(path.join(directory, 'release-two'));
  assert.equal(nativeBuildCacheKey(first, 'SDK one'), nativeBuildCacheKey(second, 'SDK one'));
  assert.equal(cachedNativeBuild(first, build(first), env, () => 'SDK one'), false);
  assert.equal(cachedNativeBuild(second, build(second), env, () => 'SDK one'), true);
  assert.equal(compiled, 1);
  assert.equal(fs.readFileSync(second.output, 'utf8'), 'compiled 1');
  assert.equal(fs.statSync(second.output).mode & 0o777, 0o755);
  for (const file of second.files.slice(0, 2).concat(path.join(second.root, 'headers/api.h'))) {
    fs.appendFileSync(file, ' changed');
    assert.equal(cachedNativeBuild(second, build(second), env, () => 'SDK one'), false);
  }
  assert.equal(cachedNativeBuild(second, build(second), env, () => 'SDK two'), false);
  assert.equal(cachedNativeBuild({ ...second, inputs: { electron: '46' } }, build(second), env, () => 'SDK two'), false);
  assert.equal(compiled, 6);
});

test('damaged cache entries rebuild and failed builds never create reusable entries', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-native-damage-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'source'); fs.writeFileSync(file, 'source');
  const option = { name: 'fixture', root: directory, output: path.join(directory, 'helper'), files: [file], tools: [] };
  const env = { KUDIUM_NATIVE_BUILD_CACHE: path.join(directory, 'cache') };
  const entry = path.join(env.KUDIUM_NATIVE_BUILD_CACHE, option.name, nativeBuildCacheKey(option, 'SDK'));
  const build = () => fs.writeFileSync(option.output, 'complete');
  assert.throws(() => cachedNativeBuild(option, () => { throw new Error('compile failed'); }, env, () => 'SDK'), /compile failed/);
  assert.equal(fs.existsSync(entry), false);
  cachedNativeBuild(option, build, env, () => 'SDK');
  fs.writeFileSync(path.join(entry, 'helper'), 'damaged');
  assert.equal(cachedNativeBuild(option, build, env, () => 'SDK'), false);
  assert.equal(fs.readFileSync(option.output, 'utf8'), 'complete');
  assert.equal(cachedNativeBuild(option, build, env, () => 'SDK'), true);
  assert.equal(cachedNativeBuild(option, build, env, () => { throw new Error('SDK unavailable'); }), false);
  assert.equal(cachedNativeBuild(option, build, {}), false);
});
