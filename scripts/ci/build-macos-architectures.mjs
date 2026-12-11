import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { architectureConcurrency, runArchitectureJobs } from './macos-architecture-jobs.mjs';

export async function buildMacArchitectures(checkout, artifacts, tag) {
  const disk = fs.statfsSync(artifacts);
  const concurrency = architectureConcurrency({ freeBytes: disk.bavail * disk.bsize, memoryBytes: os.totalmem(), requested: process.env.KUDIUM_RELEASE_ARCH_CONCURRENCY });
  console.log(`Mac architectures: ${concurrency} job(s), independent source and dependencies`);
  const worker = fileURLToPath(new URL('./build-macos-architecture.mjs', import.meta.url));
  const jobs = ['arm64', 'x64'].map(arch => ({ name: arch, command: process.execPath,
    args: [worker, checkout, artifacts, tag, arch], env: process.env }));
  await runArchitectureJobs(jobs, { concurrency });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { await buildMacArchitectures(...process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
