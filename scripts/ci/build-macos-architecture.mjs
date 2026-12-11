import fs from 'node:fs';
import path from 'node:path';
import { run } from '../local-release.mjs';
import { architectureSteps, copyArchitectureSource } from './macos-architecture-jobs.mjs';

const [common, artifacts, tag, arch] = process.argv.slice(2);
if (!common || !artifacts || !/^v\d+\.\d+\.\d+(?:-beta\.[1-9]\d*)?$/.test(tag) || !['arm64', 'x64'].includes(arch))
  throw new Error('Supply common source, artifacts, release tag and architecture');
const checkout = path.join(artifacts, 'architecture-source', arch);
const timingFile = path.join(artifacts, 'stage-timings.jsonl');
const log = fs.openSync(path.join(artifacts, `build-${arch}.log`), 'a', 0o600);
try {
  copyArchitectureSource(common, checkout);
  const env = { ...process.env, KUDIUM_RELEASE_ARCH: arch, KUDIUM_RELEASE_TIMING_FILE: path.join(artifacts, `phases-${arch}.jsonl`) };
  for (const [command, args, cwd, extra] of architectureSteps(checkout, artifacts, tag, arch))
    run(command, args, cwd, { ...env, ...extra }, log, timingFile);
  // Only discard target dependencies after verification and collection succeeded.
  for (const relative of ['apps/browser/node_modules', 'apps/browser/release/app/node_modules'])
    fs.rmSync(path.join(checkout, relative), { recursive: true, force: true });
} finally { fs.closeSync(log); }
