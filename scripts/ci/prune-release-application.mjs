import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { releaseFileDigests } from './release-file-digests.mjs';

/** Called only after signed ZIP/DMG verification and installer collection. */
export function pruneReleaseApplication(build, installers) {
  const manifest = JSON.parse(fs.readFileSync(path.join(installers, 'manifest.json'), 'utf8'));
  if (manifest.platform !== 'darwin' || !['arm64', 'x64'].includes(manifest.arch)) throw new Error('Expected verified macOS installers');
  for (const suffix of ['zip', 'dmg']) {
    const file = manifest.files.find(file => new URL(file.url).pathname.endsWith(`.${suffix}`));
    if (!file) throw new Error('Both installers are required before pruning');
    const name = path.basename(new URL(file.url).pathname);
    if (name !== `Kudium-Browser-${manifest.version}-${manifest.arch}.${suffix}`) throw new Error('Installer target mismatch');
    for (const directory of [build, installers]) {
      const digest = releaseFileDigests(path.join(directory, name));
      if (digest.size !== file.size || digest.sha512 !== file.sha512) throw new Error('Installer checksum mismatch; application retained');
    }
  }
  const runtime = path.join(build, manifest.arch === 'arm64' ? 'mac-arm64' : 'mac');
  const record = path.join(runtime, 'notarization.json');
  if (fs.existsSync(record)) fs.copyFileSync(record, path.join(build, 'notarization.json'));
  fs.rmSync(runtime, { recursive: true, force: true });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  pruneReleaseApplication(path.resolve(process.argv[2]), path.resolve(process.argv[3]));
  console.log('Verified installers retained; unpacked application and notarization upload archive removed.');
}
