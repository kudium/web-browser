import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

function safeDetail(text) {
  for (const name of ['GH_TOKEN', 'GITHUB_TOKEN', 'RELEASE_PUBLISH_TOKEN']) {
    const secret = process.env[name];
    if (secret) text = text.replaceAll(secret, '[redacted]');
  }
  return text.replace(/Bearer\s+\S+/gi, 'Bearer [redacted]').trim();
}

// gh owns authentication. No token extraction, command-line secrets or curl config.
export function runGitHubCommand(args, { timeoutMs = 60000, onProgress, progressIntervalMs = 20000 } = {}) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const child = spawn('gh', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, GH_DEBUG: '', GH_PROMPT_DISABLED: '1', GH_FORCE_TTY: '' },
    });
    let output = '', detail = '', failure;
    child.stdout.on('data', bytes => {
      if (failure) return;
      output += bytes.toString();
      if (output.length > 8 * 1024 * 1024) {
        failure = new Error('GitHub response exceeded the output limit');
        child.kill('SIGKILL');
      }
    });
    child.stderr.on('data', bytes => { detail = (detail + bytes.toString()).slice(-8192); });
    const deadline = setTimeout(() => {
      failure = new Error(`GitHub command timed out after ${Math.round(timeoutMs / 1000)}s`);
      child.kill('SIGKILL');
    }, timeoutMs);
    const progress = onProgress && setInterval(() => onProgress(Date.now() - started), progressIntervalMs);
    const cleanup = () => { clearTimeout(deadline); if (progress) clearInterval(progress); };
    child.once('error', error => { cleanup(); reject(error); });
    child.once('close', code => {
      cleanup();
      if (failure || code !== 0) reject(failure || new Error(`GitHub command failed: ${safeDetail(detail) || `exit ${code}`}`));
      else resolve(output);
    });
  });
}

function matches(actual, asset) {
  return actual.state === 'uploaded' && actual.size === asset.size && actual.digest === `sha256:${asset.sha256}`;
}

function checkRelease(current, original, assets) {
  if (current.id !== original.id || current.tag_name !== original.tag_name || current.prerelease !== original.prerelease)
    throw new Error('GitHub release identity or channel changed; publication blocked');
  for (const asset of assets) {
    const actual = current.assets.find(a => a.name === asset.name);
    // GitHub can leave an empty starter after an interrupted request. Only an
    // explicitly incomplete draft asset may be removed, never an uploaded asset.
    const starter = actual?.state === 'starter' && actual.size === 0 && !actual.digest;
    if (actual && !matches(actual, asset) && !(current.draft && starter))
      throw new Error(`Immutable GitHub asset differs: ${asset.name}`);
    if (!current.draft && !actual) throw new Error('Never add or replace assets in an already published release');
  }
}

export async function uploadGitHubAssets({ assets, release, tag, repository, run = runGitHubCommand, wait = delay, log = console.log }) {
  if (release.tag_name !== tag) throw new Error('GitHub release tag differs from requested upload');
  checkRelease(release, release, assets);
  const endpoint = `repos/${repository}/releases/${release.id}`;
  const readRelease = async () => {
    let current;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        current = JSON.parse(await run(['api', endpoint]));
        break;
      } catch (error) {
        if (attempt === 3) throw new Error('Cannot verify GitHub release state; upload stopped', { cause: error });
        log(`Retrying GitHub state check (${attempt}/3)`);
        await wait(attempt * 2000);
      }
    }
    checkRelease(current, release, assets);
    return current;
  };
  let completed = 0;
  const totalMiB = (assets.reduce((sum, asset) => sum + asset.size, 0) / 1024 ** 2).toFixed(1);
  log(`GitHub uploads: ${assets.length} files, ${totalMiB} MiB; one file at a time`);
  for (const asset of assets) {
    const sizeMiB = (asset.size / 1024 ** 2).toFixed(1);
    let verified = false;
    for (let attempt = 1; attempt <= 3; attempt++) {
      let current = await readRelease();
      const actual = current.assets.find(a => a.name === asset.name);
      if (actual && matches(actual, asset)) {
        log(`Verified existing GitHub asset: ${asset.name}`);
        verified = true;
        break;
      }
      if (actual) {
        // Fresh checkRelease above permits only empty starters in a draft.
        log(`Removing incomplete draft upload: ${asset.name}`);
        await run(['api', '--method', 'DELETE', `repos/${repository}/releases/assets/${actual.id}`]);
        current = await readRelease();
        if (current.assets.some(a => a.name === asset.name))
          throw new Error(`Incomplete asset still exists: ${asset.name}`);
      }
      log(`Uploading ${completed + 1}/${assets.length}: ${asset.name} (${sizeMiB} MiB), attempt ${attempt}/3`);
      const started = Date.now();
      let failure;
      try {
        await run(['release', 'upload', tag, asset.file, '--repo', repository], {
          timeoutMs: 30 * 60 * 1000,
          onProgress: elapsedMs => log(`Uploading ${asset.name}: ${Math.round(elapsedMs / 1000)}s elapsed (${sizeMiB} MiB file, ${completed}/${assets.length} verified)`),
        });
      } catch (error) { failure = error; }
      // An error can mean the response was lost after GitHub stored the file.
      // Verify before retrying to avoid replacing or re-uploading completed bytes.
      current = await readRelease();
      const uploaded = current.assets.find(a => a.name === asset.name);
      if (uploaded && matches(uploaded, asset)) {
        log(`Verified upload: ${asset.name} in ${((Date.now() - started) / 1000).toFixed(1)}s`);
        verified = true;
        break;
      }
      if (attempt === 3)
        throw new Error(`GitHub uploads incomplete (${asset.name}); retry the retained draft`, { cause: failure });
      log(`Upload not complete: ${asset.name}; retrying in ${attempt * 2}s`);
      await wait(attempt * 2000);
    }
    if (!verified) throw new Error(`GitHub upload not verified: ${asset.name}`);
    completed++;
  }
  return readRelease();
}
