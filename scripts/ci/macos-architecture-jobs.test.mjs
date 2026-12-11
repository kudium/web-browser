import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { architectureConcurrency, copyArchitectureSource, runArchitectureJobs } from './macos-architecture-jobs.mjs';

const GiB = 1024 ** 3;
test('resources bound parallelism and never silently force unsafe concurrency', () => {
  assert.equal(architectureConcurrency({ freeBytes: 30 * GiB, memoryBytes: 64 * GiB }), 1);
  assert.equal(architectureConcurrency({ freeBytes: 30 * GiB, memoryBytes: 64 * GiB, requested: '2' }), 2);
  assert.equal(architectureConcurrency({ freeBytes: 10 * GiB, memoryBytes: 64 * GiB }), 1);
  assert.equal(architectureConcurrency({ freeBytes: 30 * GiB, memoryBytes: 8 * GiB }), 1);
  assert.equal(architectureConcurrency({ freeBytes: 30 * GiB, memoryBytes: 64 * GiB, requested: '1' }), 1);
  assert.throws(() => architectureConcurrency({ freeBytes: 5 * GiB }), /8 GiB/);
  assert.throws(() => architectureConcurrency({ freeBytes: 10 * GiB, memoryBytes: 64 * GiB, requested: '2' }), /20 GiB/);
  assert.throws(() => architectureConcurrency({ freeBytes: 30 * GiB, requested: '3' }), /1 or 2/);
});

test('architecture copies preserve built assets and isolate mutable files without sharing dependencies', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mac-architecture-copy-'));
  try {
    const source = path.join(tmp, 'source');
    for (const file of ['.git/index', 'apps/browser/node_modules/node-pty/build/Release/pty.node', 'apps/browser/release/app/node_modules/node-pty/build/Release/pty.node', 'apps/browser/release/app/dist/main/main.js', 'apps/browser/assets/native/helper', 'apps/browser/package.json']) {
      fs.mkdirSync(path.dirname(path.join(source, file)), { recursive: true });
      fs.writeFileSync(path.join(source, file), 'common');
    }
    const first = path.join(tmp, 'arm64'), second = path.join(tmp, 'x64');
    copyArchitectureSource(source, first); copyArchitectureSource(source, second);
    const relative = 'apps/browser/release/app/dist/main/main.js';
    fs.writeFileSync(path.join(first, relative), 'arm');
    assert.equal(fs.readFileSync(path.join(second, relative), 'utf8'), 'common');
    assert.equal(fs.readFileSync(path.join(source, relative), 'utf8'), 'common');
    assert(fs.existsSync(path.join(first, 'apps/browser/assets/native/helper')));
    assert(!fs.existsSync(path.join(first, '.git')));
    assert(!fs.existsSync(path.join(first, 'apps/browser/node_modules')));
    assert(!fs.existsSync(path.join(first, 'apps/browser/release/app/node_modules')));
    assert.throws(() => copyArchitectureSource(source, first), /already exists/);
    assert.throws(() => copyArchitectureSource(source, path.join(source, 'nested')), /outside common/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('two real workers overlap and both settle before the build stage succeeds', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mac-workers-'));
  try {
    const jobs = ['arm64', 'x64'].map(name => ({ name, command: process.execPath, args: ['-e', `const fs=require('fs');fs.writeFileSync(${JSON.stringify(path.join(tmp, name+'-start'))},String(Date.now()));setTimeout(()=>{fs.writeFileSync(${JSON.stringify(path.join(tmp, name+'-end'))},String(Date.now()));},150);`] }));
    await runArchitectureJobs(jobs, { concurrency: 2, log: () => {} });
    const times = name => ['start', 'end'].map(event => Number(fs.readFileSync(path.join(tmp, name+'-'+event), 'utf8')));
    const [aStart, aEnd] = times('arm64'), [bStart, bEnd] = times('x64');
    assert(aStart < bEnd && bStart < aEnd, 'workers must overlap');
    const results = jobs.map(job => fs.existsSync(path.join(tmp, job.name+'-end')));
    assert.deepEqual(results, [true, true]);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('sequential fallback finishes each worker before starting the next', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mac-workers-serial-'));
  try {
    const marker = path.join(tmp, 'first');
    await runArchitectureJobs([
      { name: 'first', command: process.execPath, args: ['-e', `setTimeout(()=>require('fs').writeFileSync(${JSON.stringify(marker)},'done'),50)`] },
      { name: 'second', command: process.execPath, args: ['-e', `if(!require('fs').existsSync(${JSON.stringify(marker)}))process.exit(9)`] },
    ], { concurrency: 1, log: () => {} });
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('a failed worker cancels its sibling and descendants and prevents starting more jobs', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mac-workers-cancel-'));
  const pidFile = path.join(tmp, 'pid');
  const failedPidFile = path.join(tmp, 'failed-pid');
  try {
    const sibling = { name: 'sibling', command: process.execPath, args: ['-e', `const c=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)']);require('fs').writeFileSync(${JSON.stringify(pidFile)},String(c.pid));setInterval(()=>{},1000);`] };
    const failure = { name: 'failure', command: process.execPath, args: ['-e', `const c=require('child_process').spawn(process.execPath,['-e','setInterval(()=>{},1000)']);require('fs').writeFileSync(${JSON.stringify(failedPidFile)},String(c.pid));setTimeout(()=>process.exit(7),150)`] };
    const forbidden = { name: 'never', command: process.execPath, args: ['-e', `require('fs').writeFileSync(${JSON.stringify(path.join(tmp,'forbidden'))},'bad')`] };
    await assert.rejects(runArchitectureJobs([sibling, failure, forbidden], { concurrency: 2, killDelayMs: 50, log: () => {} }), /failure failed/);
    assert(!fs.existsSync(path.join(tmp, 'forbidden')));
    const pids = [pidFile, failedPidFile].map(file => Number(fs.readFileSync(file, 'utf8')));
    // SIGKILL has been sent before settlement; allow the OS to reap the child.
    for (let attempt = 0; attempt < 20; attempt++) {
      const alive = pids.filter(pid => {
        try { process.kill(pid, 0); return true; }
        catch (error) { assert.equal(error.code, 'ESRCH'); return false; }
      });
      if (!alive.length) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.fail('cancelled descendant remains alive');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
