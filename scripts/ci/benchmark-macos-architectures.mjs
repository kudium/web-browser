// Disposable unsigned fixture. This never tags, signs, notarizes or publishes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import { run } from '../local-release.mjs';
import { architectureSteps, copyArchitectureSource, runArchitectureJobs } from './macos-architecture-jobs.mjs';

const script = fileURLToPath(import.meta.url);
const root = fileURLToPath(new URL('../../', import.meta.url));
const browser = path.join(root, 'apps/browser');
const tools = path.join(browser, 'node_modules');
const version = JSON.parse(fs.readFileSync(path.join(tools, 'electron/package.json'))).version;

function worker(source, artifacts, arch) {
  const checkout = path.join(artifacts, 'source', arch);
  copyArchitectureSource(source, checkout);
  const env = { ...process.env, KUDIUM_RELEASE_ARCH: arch, KUDIUM_RELEASE_TIMING_FILE: path.join(artifacts, `phases-${arch}.jsonl`) };
  const log = fs.openSync(path.join(artifacts, `build-${arch}.log`), 'a', 0o600);
  const started = Date.now();
  try {
    for (const [command, args, cwd] of architectureSteps(checkout, artifacts, 'v1.0.0', arch).slice(0, 2))
      run(command, args, cwd, env, log);
    const cwd = path.join(checkout, 'apps/browser');
    run(process.execPath, [path.join(tools, 'electron-builder/out/cli/cli.js'), '--config', '.erb/configs/benchmark.cjs',
      '--publish', 'never', '--dir', '--mac', `--${arch}`, `-c.directories.output=${path.join(artifacts, 'builds', arch)}`], cwd, env, log);
    fs.writeFileSync(path.join(artifacts, `result-${arch}.json`), JSON.stringify({ arch, elapsedMs: Date.now() - started, nativeVerified: true }));
  } finally { fs.closeSync(log); }
}

async function benchmark() {
  if (process.platform !== 'darwin') throw new Error('Mac fixture benchmark requires macOS');
  const output = path.join(browser, 'release', `local-architecture-benchmark-${Date.now()}`);
  fs.mkdirSync(output, { recursive: true });
  const disk = fs.statfsSync(output);
  if (disk.bavail * disk.bsize < 2 * 1024 ** 3) throw new Error('Unsigned fixture requires at least 2 GiB free disk');
  const source = path.join(output, 'common');
  const project = path.join(source, 'apps/browser');
  const application = path.join(project, 'release/app');
  fs.mkdirSync(application, { recursive: true });
  fs.mkdirSync(path.join(project, '.erb/configs'), { recursive: true });
  const canvasVersion = JSON.parse(fs.readFileSync(path.join(tools, '@napi-rs/canvas/package.json'))).version;
  const ptyVersion = JSON.parse(fs.readFileSync(path.join(browser, 'release/app/node_modules/node-pty/package.json'))).version;
  const manifest = { name: 'kudium-release-fixture', version: '1.0.0', main: 'main.cjs', description: 'Disposable architecture packaging fixture',
    author: 'Kudium', dependencies: { '@napi-rs/canvas': canvasVersion, 'node-pty': ptyVersion } };
  for (const directory of [project, application]) fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify(manifest));
  fs.writeFileSync(path.join(application, 'main.cjs'), 'require("electron").app.whenReady().then(()=>require("electron").app.quit());');
  const timing = path.join(browser, '.erb/scripts/release-stage-timing.cjs');
  const native = path.join(browser, '.erb/scripts/verify-native-architecture.cjs');
  fs.writeFileSync(path.join(project, '.erb/configs/benchmark.cjs'), `
const path=require('path'),timing=require(${JSON.stringify(timing)}),native=require(${JSON.stringify(native)});
module.exports={productName:'Kudium Release Fixture',appId:'com.kudium.releasefixture',electronVersion:${JSON.stringify(version)},
 directories:{app:'release/app'},files:['main.cjs','package.json','node_modules'],asar:true,asarUnpack:['**/*.node','node_modules/node-pty/**'],
 mac:{identity:null,target:'dir'},
 beforeBuild:async()=>{timing.begin('native-and-runtime-preparation');return true;},
 afterExtract:async()=>{timing.end('native-and-runtime-preparation');timing.begin('app-packaging');},
 afterPack:async ctx=>{timing.end('app-packaging');const arch=process.env.KUDIUM_RELEASE_ARCH;
  const resources=path.join(ctx.appOutDir,'Kudium Release Fixture.app/Contents/Resources');
  native.verifyOptionalCanvas(resources,'darwin',arch);
  native.verifyBinaryArchitecture(path.join(resources,'app.asar.unpacked/node_modules/node-pty/build/Release/pty.node'),arch);
  console.log('Verified fixture canvas and terminal native binaries for '+arch);}
};
`);
  run('npm', ['install', '--package-lock-only', '--ignore-scripts', '--prefer-offline'], project);
  fs.copyFileSync(path.join(project, 'package-lock.json'), path.join(application, 'package-lock.json'));
  const results = [];
  const measurementStart = Date.now();
  try {
    // Warm both architectures' npm/Electron/native caches before comparing.
    const repetitions = { sequential: 0, parallel: 0 };
    for (const mode of ['warmup', 'sequential', 'parallel', 'parallel', 'sequential', 'sequential', 'parallel']) {
      const concurrency = mode === 'parallel' ? 2 : 1;
      const repetition = mode === 'warmup' ? 0 : ++repetitions[mode];
      const directory = path.join(output, mode === 'warmup' ? mode : `${mode}-${repetition}`);
      fs.mkdirSync(directory);
      const started = Date.now();
      let minimumFreeDiskBytes = fs.statfsSync(output).bavail * fs.statfsSync(output).bsize;
      const sample = setInterval(() => {
        const state = fs.statfsSync(output);
        minimumFreeDiskBytes = Math.min(minimumFreeDiskBytes, state.bavail * state.bsize);
      }, 500);
      const jobs = ['arm64', 'x64'].map(arch => ({ name: arch, command: process.execPath, args: [script, '--worker', source, directory, arch] }));
      try { await runArchitectureJobs(jobs, { concurrency }); }
      finally { clearInterval(sample); }
      if (mode !== 'warmup') results.push({ concurrency, repetition, elapsedMs: Date.now() - started, minimumFreeDiskBytes,
        workers: ['arm64', 'x64'].map(arch => JSON.parse(fs.readFileSync(path.join(directory, `result-${arch}.json`)))) });
      // Retain measurements and logs, not disposable dependencies or applications.
      for (const relative of ['source', 'builds']) fs.rmSync(path.join(directory, relative), { recursive: true, force: true });
    }
    const measurementEnd = Date.now();
    let powerCheck;
    try {
      const log = execFileSync('/usr/bin/pmset', ['-g', 'log'], { encoding: 'utf8', maxBuffer: 64 * 1024 ** 2, timeout: 30000 });
      const sleepEvents = log.split('\n').flatMap(line => {
        const match = line.match(/^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) ([+-]\d{4}).*Entering Sleep/);
        if (!match) return [];
        const time = Date.parse(`${match[1].replace(' ', 'T')}${match[2].slice(0, 3)}:${match[2].slice(3)}`);
        return time >= measurementStart && time <= measurementEnd ? [new Date(time).toISOString()] : [];
      });
      powerCheck = { verified: true, sleepEvents, timingValid: sleepEvents.length === 0 };
    } catch { powerCheck = { verified: false, timingValid: false }; }
    const report = { type: 'unsigned-minimal-electron-fixture', electronVersion: version, results, powerCheck,
      cachesWarmedForBothArchitectures: true,
      limits: ['Not a signed production release benchmark', 'Three measured runs per mode; OS cache effects may remain', 'No Apple or GitHub uploads measured'] };
    fs.writeFileSync(path.join(output, 'benchmark.json'), JSON.stringify(report, null, 2));
    console.log(`Unsigned architecture fixture passed. Report: ${path.join(output, 'benchmark.json')}`);
  } finally { fs.rmSync(source, { recursive: true, force: true }); }
}

let awake;
try {
  if (process.argv[2] === '--worker') worker(...process.argv.slice(3));
  else {
    if (process.platform === 'darwin') {
      awake = spawn('/usr/bin/caffeinate', ['-ims', '-w', String(process.pid)], { stdio: 'ignore' });
      awake.on('error', error => console.error(`Idle-sleep guard unavailable: ${error.message}`));
    }
    await benchmark();
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { awake?.kill(); }
