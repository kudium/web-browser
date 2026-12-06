// Cache only unsigned native helpers. Release packaging still signs each copy.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');

function hashFile(file) {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function nativeBuildCacheKey({ root, files, inputs }, toolchain) {
  const hash = createHash('sha256');
  hash.update(
    JSON.stringify({
      revision: 1,
      platform: process.platform,
      inputs,
      toolchain,
    }),
  );
  const add = (file, label) => {
    if (fs.statSync(file).isDirectory()) {
      for (const name of fs.readdirSync(file).sort())
        add(path.join(file, name), `${label}/${name}`);
    } else {
      hash.update(JSON.stringify([label, hashFile(file)]));
    }
  };
  for (const file of [...files, __filename]) {
    const relative = path.relative(root, file);
    add(file, relative.startsWith('..') ? path.basename(file) : relative);
  }
  return hash.digest('hex');
}

function toolchainFingerprint(tools) {
  const commands = [
    ['xcodebuild', ['-version']],
    ['xcrun', ['--show-sdk-path']],
    ['xcrun', ['--show-sdk-version']],
    ['xcrun', ['--show-sdk-build-version']],
    ...tools.map((tool) => ['xcrun', [tool, '--version']]),
  ];
  return commands.map(([command, args]) => {
    const result = spawnSync(command, args, { encoding: 'utf8' });
    if (result.error || result.status !== 0)
      throw new Error('Native compiler fingerprint unavailable');
    return `${command} ${args.join(' ')}\n${result.stdout}\n${result.stderr}`;
  });
}

function cachedNativeBuild(
  options,
  build,
  env = process.env,
  fingerprint = toolchainFingerprint,
) {
  const cacheRoot = env.KUDIUM_NATIVE_BUILD_CACHE;
  if (!cacheRoot) {
    build();
    return false;
  }
  let directory;
  try {
    if (!/^[a-z0-9-]+$/.test(options.name))
      throw new Error('Invalid native cache name');
    const key = nativeBuildCacheKey(options, fingerprint(options.tools));
    directory = path.join(cacheRoot, options.name, key);
    const binary = path.join(directory, 'helper');
    try {
      const record = JSON.parse(
        fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8'),
      );
      if (record.key === key && record.sha256 === hashFile(binary)) {
        fs.mkdirSync(path.dirname(options.output), { recursive: true });
        fs.copyFileSync(binary, options.output, fs.constants.COPYFILE_FICLONE);
        fs.chmodSync(options.output, record.mode);
        console.log(`Reused unchanged native helper: ${options.name}`);
        return true;
      }
    } catch {
      /* Missing or damaged cache entries are rebuilt. */
    }
  } catch {
    console.warn(`Native cache unavailable for ${options.name}; rebuilding.`);
  }
  build(); // Never cache a failed or partial compilation.
  if (directory) {
    let staging;
    try {
      const parent = path.dirname(directory);
      fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
      staging = fs.mkdtempSync(path.join(parent, '.pending-'));
      const binary = path.join(staging, 'helper');
      fs.copyFileSync(options.output, binary, fs.constants.COPYFILE_FICLONE);
      const key = path.basename(directory);
      fs.writeFileSync(
        path.join(staging, 'manifest.json'),
        JSON.stringify({
          key,
          sha256: hashFile(binary),
          mode: fs.statSync(options.output).mode & 0o777,
        }),
        { mode: 0o600 },
      );
      // Publish complete entries atomically after rebuilding a missing/damaged one.
      fs.rmSync(directory, { recursive: true, force: true });
      fs.renameSync(staging, directory);
      staging = undefined;
    } catch {
      console.warn(
        `Could not save native cache for ${options.name}; build remains valid.`,
      );
    } finally {
      if (staging) {
        try { fs.rmSync(staging, { recursive: true, force: true }); }
        catch { /* Cache cleanup must not invalidate a successful build. */ }
      }
    }
  }
  return false;
}

module.exports = { cachedNativeBuild, nativeBuildCacheKey };
