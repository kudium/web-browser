import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { uploadGitHubAssets, runGitHubCommand } from './github-release-uploads.mjs';

const assets = ['one.zip', 'two.dmg'].map(name => ({ name, file: `/installers/${name}`, size: 1024, sha256: name + '-hash' }));
const actual = asset => ({ id: asset.name, name: asset.name, size: asset.size, state: 'uploaded', digest: `sha256:${asset.sha256}` });

function fixture({ stored = [], draft = true, intercept } = {}) {
  const current = { id: 123, tag_name: 'v1.2.3', prerelease: false, draft, assets: structuredClone(stored) };
  const original = structuredClone(current), calls = [], logs = [], waits = [];
  const run = async (args, options) => {
    calls.push(args);
    const result = await intercept?.(args, current, calls, options);
    if (result !== undefined) return result;
    if (args[0] === 'api' && !args.includes('DELETE')) return JSON.stringify(current);
    if (args.includes('DELETE')) {
      assert(current.draft);
      const id = args.at(-1).split('/').at(-1);
      const existing = current.assets.find(a => String(a.id) === id);
      assert.equal(existing.state, 'starter');
      current.assets = current.assets.filter(a => a !== existing);
      return '';
    }
    assert.deepEqual(args.slice(0, 3), ['release', 'upload', 'v1.2.3']);
    assert.deepEqual(args.slice(4), ['--repo', 'kudium/web-browser']);
    assert(!args.includes('--clobber'));
    assert(current.draft);
    const asset = assets.find(a => a.file === args[3]);
    assert(!current.assets.some(a => a.name === asset.name));
    options.onProgress(20000);
    current.assets.push(actual(asset));
    return '';
  };
  return { current, calls, logs, waits, upload: () => uploadGitHubAssets({ assets, release: original, tag: original.tag_name,
    repository: 'kudium/web-browser', run, wait: async ms => { waits.push(ms); }, log: message => logs.push(message) }) };
}

test('uploads only missing files, sequentially, with elapsed progress and verified sizes', async () => {
  const f = fixture({ stored: [actual(assets[0])] });
  await f.upload();
  assert.deepEqual(f.calls.filter(a => a[0] === 'release').map(a => a[3]), [assets[1].file]);
  assert(f.logs.some(line => line.includes('20s elapsed') && line.includes('1/2 verified')));
  assert(f.logs.some(line => line.includes('Verified existing')));
  assert.deepEqual(f.current.assets, assets.map(actual));
});

test('retries an interrupted transfer and removes only its empty starter in a draft', async () => {
  let attempts = 0;
  const f = fixture({ intercept: async (args, current) => {
    if (args[0] === 'release' && args[3] === assets[0].file && ++attempts === 1) {
      current.assets.push({ id: 456, name: assets[0].name, state: 'starter', size: 0, digest: null });
      throw new Error('connection reset');
    }
  } });
  await f.upload();
  assert.equal(attempts, 2);
  assert.deepEqual(f.waits, [2000]);
  assert.equal(f.calls.filter(a => a.includes('DELETE')).length, 1);
  assert.equal(f.current.assets.length, 2);
});

test('a lost success response is verified without retrying the stored file', async () => {
  const f = fixture({ intercept: async (args, current) => {
    if (args[0] === 'release') {
      current.assets.push(actual(assets.find(a => a.file === args[3])));
      throw new Error('response lost');
    }
  } });
  await f.upload();
  assert.equal(f.calls.filter(a => a[0] === 'release').length, 2);
  assert.deepEqual(f.waits, []);
});

test('exhausted retries retain verified files and stop before further uploads or publication', async () => {
  const f = fixture({ stored: [actual(assets[0])], intercept: async args => {
    if (args[0] === 'release') throw new Error('connection reset');
  } });
  await assert.rejects(f.upload(), /uploads incomplete.*two.dmg/);
  assert.equal(f.calls.filter(a => a[0] === 'release').length, 3);
  assert.deepEqual(f.waits, [2000, 4000]);
  assert.deepEqual(f.current.assets, [actual(assets[0])]);
  assert.equal(f.current.draft, true);
});

test('successful command exit does not permit a missing or corrupt GitHub asset', async () => {
  const missing = fixture({ intercept: async args => args[0] === 'release' ? '' : undefined });
  await assert.rejects(missing.upload(), /uploads incomplete/);
  const corrupt = fixture({ intercept: async (args, current) => {
    if (args[0] === 'release') {
      current.assets.push({ ...actual(assets[0]), digest: 'sha256:corrupt' });
      return '';
    }
  } });
  await assert.rejects(corrupt.upload(), /Immutable GitHub asset differs/);
  assert.equal(corrupt.calls.filter(a => a[0] === 'release').length, 1);
  assert(!corrupt.calls.some(a => a.includes('DELETE')));
});

test('all uploaded mismatches and unfamiliar partial assets block mutations', async () => {
  for (const changes of [{ digest: 'sha256:wrong' }, { size: 2 }, { state: 'starter', size: 0 }, { state: 'starter', size: 10, digest: null }]) {
    const f = fixture({ stored: [{ ...actual(assets[0]), ...changes }] });
    await assert.rejects(f.upload(), /Immutable GitHub asset differs/);
    assert.equal(f.calls.length, 0);
  }
});

test('published releases allow exact reuse and reject additions or starter deletion', async () => {
  const f = fixture({ draft: false, stored: assets.map(actual) });
  await f.upload();
  assert(f.calls.every(a => a[0] === 'api' && !a.includes('DELETE')));
  for (const stored of [[actual(assets[0])], [{ id: 456, name: assets[0].name, state: 'starter', size: 0, digest: null }]]) {
    const denied = fixture({ draft: false, stored });
    await assert.rejects(denied.upload(), /Never add|Immutable/);
    assert.equal(denied.calls.length, 0);
  }
});

test('unavailable metadata is retried within a bound and never permits an upload', async () => {
  const f = fixture({ intercept: async () => { throw new Error('API unavailable'); } });
  await assert.rejects(f.upload(), /Cannot verify GitHub release state/);
  assert.equal(f.calls.length, 3);
  assert.deepEqual(f.waits, [2000, 4000]);
  assert(f.calls.every(a => a[0] === 'api'));
});

test('a changed release identity, channel or publication state stops further mutations', async () => {
  for (const changes of [{ id: 321 }, { tag_name: 'v1.2.4' }, { prerelease: true }, { draft: false }]) {
    const f = fixture({ intercept: async (args, current) => {
      if (args[0] === 'api') Object.assign(current, changes);
    } });
    await assert.rejects(f.upload(), /identity or channel changed|Never add/);
    assert.equal(f.calls.length, 1);
  }
});

test('CLI transport disables debugging, redacts errors, reports elapsed time and kills timed out uploads', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'release-cli-test-'));
  const previous = { PATH: process.env.PATH, GH_TOKEN: process.env.GH_TOKEN, GH_DEBUG: process.env.GH_DEBUG };
  try {
    fs.writeFileSync(path.join(tmp, 'gh'), `#!${process.execPath}
if(process.env.GH_DEBUG||process.env.GH_PROMPT_DISABLED!=='1')throw Error('unsafe CLI environment');
if(process.argv[2]==='fail'){console.error(process.env.GH_TOKEN);console.error('Bearer other-secret');process.exit(1);}
setInterval(()=>{},1000);
`, { mode: 0o755 });
    process.env.PATH = `${tmp}:${previous.PATH}`;
    process.env.GH_TOKEN = 'fixture-secret';
    process.env.GH_DEBUG = 'api';
    await assert.rejects(runGitHubCommand(['fail']), error => {
      assert(!error.message.includes('fixture-secret') && !error.message.includes('other-secret'));
      assert(error.message.includes('[redacted]'));
      return true;
    });
    const progress = [];
    await assert.rejects(runGitHubCommand(['hang'], { timeoutMs: 100, progressIntervalMs: 20, onProgress: ms => progress.push(ms) }), /timed out/);
    const count = progress.length;
    assert(count > 0);
    await new Promise(resolve => setTimeout(resolve, 50));
    assert.equal(progress.length, count, 'progress timer must stop with the child');
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
