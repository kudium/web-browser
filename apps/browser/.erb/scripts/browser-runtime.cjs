// Keep npm's Electron tooling/headers; select a verified ECS binary distribution.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash, randomUUID } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { pipeline } = require('node:stream/promises');
const { Readable } = require('node:stream');

const version = '45.5.0+wvcus';
const baseVersion = '45.5.0';
const checksums = {
  arm64: '5c711801edb571493a88c7810496b7c0fbf7b17d190abfc473fd60ca19e6134e',
  x64: '6e864854a9690ff4f21af9592f70ba7fa87ac9e1e9110bffa6eab18ace78ab3f',
};
const browserRoot = path.resolve(__dirname, '../..');
async function verifyArchive(file, expected) {
  const hash = createHash('sha256');
  for await (const bytes of fs.createReadStream(file)) hash.update(bytes);
  if (hash.digest('hex') !== expected)
    throw new Error('ECS archive checksum mismatch');
}
async function runtimeArchive(arch) {
  if (!Object.hasOwn(checksums, arch))
    throw new Error('Unsupported ECS Mac architecture');
  const cache = path.join(
    os.homedir(),
    'Library/Caches/Kudium/electron-runtime',
    version,
  );
  fs.mkdirSync(cache, { recursive: true, mode: 0o700 });
  const archive = path.join(cache, `electron-${version}-darwin-${arch}.zip`);
  if (!fs.existsSync(archive)) {
    const temporary = `${archive}.${randomUUID()}.download`;
    try {
      const tag = encodeURIComponent(`v${version}`);
      const filename = encodeURIComponent(
        `electron-v${version}-darwin-${arch}.zip`,
      );
      const response = await fetch(
        `https://github.com/castlabs/electron-releases/releases/download/${tag}/${filename}`,
        {
          signal: AbortSignal.timeout(120000),
        },
      );
      if (!response.ok || !response.body)
        throw new Error(`ECS download failed (${response.status})`);
      await pipeline(
        Readable.fromWeb(response.body),
        fs.createWriteStream(temporary, { mode: 0o600 }),
      );
      await verifyArchive(temporary, checksums[arch]);
      fs.renameSync(temporary, archive);
    } finally {
      fs.rmSync(temporary, { force: true });
    }
  }
  await verifyArchive(archive, checksums[arch]);
  return archive;
}
async function installRuntime(arch = process.arch) {
  if (process.platform !== 'darwin') {
    execFileSync(
      process.execPath,
      [path.join(browserRoot, 'node_modules/electron/install.js')],
      { stdio: 'inherit' },
    );
    return;
  }
  const archive = await runtimeArchive(arch);
  const electronRoot = path.dirname(
    require.resolve('electron/package.json', { paths: [browserRoot] }),
  );
  if (require(path.join(electronRoot, 'package.json')).version !== baseVersion)
    throw new Error('Electron tooling must match the pinned ECS base version');
  const dist = path.join(electronRoot, 'dist');
  const marker = {
    distribution: 'castlabs-ecs',
    version,
    arch,
    sha256: checksums[arch],
  };
  const executable = 'Electron.app/Contents/MacOS/Electron';
  try {
    const installed = JSON.parse(
      fs.readFileSync(path.join(dist, 'kudium-runtime.json'), 'utf8'),
    );
    if (
      JSON.stringify(installed) === JSON.stringify(marker) &&
      fs.existsSync(path.join(dist, executable))
    )
      return;
  } catch {
    /* A stock or incomplete installation needs replacement. */
  }
  const staging = fs.mkdtempSync(path.join(electronRoot, 'ecs-staging-'));
  const backup = `${dist}.${randomUUID()}.backup`;
  try {
    execFileSync('/usr/bin/ditto', ['-x', '-k', archive, staging]);
    fs.accessSync(path.join(staging, executable), fs.constants.X_OK);
    fs.writeFileSync(
      path.join(staging, 'kudium-runtime.json'),
      JSON.stringify(marker),
    );
    if (fs.existsSync(dist)) fs.renameSync(dist, backup);
    try {
      fs.renameSync(staging, dist);
    } catch (error) {
      if (fs.existsSync(backup)) fs.renameSync(backup, dist);
      throw error;
    }
    fs.writeFileSync(path.join(electronRoot, 'path.txt'), executable);
    fs.rmSync(backup, { recursive: true, force: true });
  } finally {
    fs.rmSync(staging, { recursive: true, force: true });
  }
  console.log(`Installed checksum-verified Castlabs ECS ${version} (${arch})`);
}
async function electronDist(options) {
  // Builder uses the stock base version for ABI-compatible native headers.
  // The archive returned here supplies the actual ECS runtime for each target.
  if (options.platformName !== 'darwin') return null;
  const arch =
    typeof options.arch === 'string'
      ? options.arch
      : require('builder-util').Arch[options.arch];
  return runtimeArchive(arch);
}
function afterExtract(context) {
  if (context.electronPlatformName !== 'darwin') return;
  // Builder catches electronDist hook failures and falls back to stock Electron.
  // Reject that fallback before packaging or signing any Kudium application.
  if (
    fs.readFileSync(path.join(context.appOutDir, 'version'), 'utf8').trim() !==
    version
  )
    throw new Error('Packaging requires the verified Castlabs ECS runtime');
  const arch = require('builder-util').Arch[context.arch];
  if (!Object.hasOwn(checksums, arch))
    throw new Error('Unsupported packaged ECS architecture');
  const resources = path.join(
    context.appOutDir,
    'Electron.app/Contents/Resources',
  );
  fs.rmSync(path.join(resources, 'default_app.asar'), { force: true });
  fs.writeFileSync(
    path.join(resources, 'kudium-runtime.json'),
    JSON.stringify({
      distribution: 'castlabs-ecs',
      version,
      arch,
      sha256: checksums[arch],
    }),
  );
  fs.rmSync(path.join(context.appOutDir, 'version'));
}
module.exports = {
  version,
  baseVersion,
  checksums,
  verifyArchive,
  runtimeArchive,
  installRuntime,
  electronDist,
  afterExtract,
};
if (require.main === module)
  installRuntime(process.env.KUDIUM_RELEASE_ARCH || process.arch).catch(
    (error) => {
      console.error(error.message);
      process.exitCode = 1;
    },
  );
