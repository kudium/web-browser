const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { timed, end } = require('../apps/browser/.erb/scripts/release-stage-timing.cjs');

test('phase records retain architecture and failed durations without credentials or operation errors', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'release-phase-'));
  const previous = { KUDIUM_RELEASE_TIMING_FILE: process.env.KUDIUM_RELEASE_TIMING_FILE, KUDIUM_RELEASE_ARCH: process.env.KUDIUM_RELEASE_ARCH };
  try {
    const file = path.join(tmp, 'phases.jsonl');
    process.env.KUDIUM_RELEASE_TIMING_FILE = file;
    process.env.KUDIUM_RELEASE_ARCH = 'x64';
    assert.equal(await timed('archive', async () => 42), 42);
    await assert.rejects(timed('upload', async () => { throw new Error('fixture-secret'); }), /fixture-secret/);
    const content = fs.readFileSync(file, 'utf8');
    const records = content.trim().split('\n').map(JSON.parse);
    assert.deepEqual(records.map(r => r.event), ['start', 'finish', 'start', 'finish']);
    assert.deepEqual(records.filter(r => r.event === 'finish').map(r => r.status), ['ok', 'failed']);
    assert(records.every(r => r.arch === 'x64' && r.pid === process.pid));
    assert(!content.includes('fixture-secret'));
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  } finally {
    for (const [key, value] of Object.entries(previous)) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('production hooks measure native/runtime preparation before app packaging', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'release-hooks-'));
  const previous = process.env.KUDIUM_RELEASE_TIMING_FILE;
  try {
    const file = path.join(tmp, 'phases.jsonl');
    process.env.KUDIUM_RELEASE_TIMING_FILE = file;
    const hooks = require('../apps/browser/.erb/configs/electron-builder.web.cjs');
    const runtime = require('../apps/browser/.erb/scripts/browser-runtime.cjs');
    const resources = path.join(tmp, 'Electron.app/Contents/Resources');
    fs.mkdirSync(resources, { recursive: true });
    fs.writeFileSync(path.join(tmp, 'version'), runtime.version);
    assert.equal(await hooks.beforeBuild(), true, 'native rebuilding remains enabled');
    await hooks.afterExtract({ electronPlatformName: 'darwin', appOutDir: tmp, arch: 3 });
    assert.equal(JSON.parse(fs.readFileSync(path.join(resources, 'kudium-runtime.json'), 'utf8')).distribution, 'castlabs-ecs');
    end('app-packaging');
    const records = fs.readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse);
    assert.deepEqual(records.map(r => [r.event, r.phase]), [
      ['start', 'native-and-runtime-preparation'], ['finish', 'native-and-runtime-preparation'],
      ['start', 'app-packaging'], ['finish', 'app-packaging'],
    ]);
  } finally {
    if (previous === undefined) delete process.env.KUDIUM_RELEASE_TIMING_FILE; else process.env.KUDIUM_RELEASE_TIMING_FILE = previous;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
