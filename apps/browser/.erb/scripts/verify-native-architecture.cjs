const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function verifyBinaryArchitecture(file, arch, architectures = binary => execFileSync('/usr/bin/lipo', ['-archs', binary], { encoding: 'utf8', timeout: 30000 }).trim().split(/\s+/)) {
  if (!['arm64', 'x64'].includes(arch)) throw new Error('Unsupported native target architecture');
  if (!architectures(file).includes(arch === 'x64' ? 'x86_64' : arch))
    throw new Error(`Packaged native binary ${path.basename(file)} does not support ${arch}`);
}

function verifyOptionalCanvas(resources, platform, arch, { canvasPresent, architectures } = {}) {
  if (platform !== 'darwin') return;
  if (canvasPresent === undefined) {
    const asar = require('@electron/asar');
    const archive = path.join(resources, 'app.asar');
    const entries = asar.listPackage(archive);
    canvasPresent = entries.includes('/node_modules/@napi-rs/canvas/package.json');
  }
  if (!canvasPresent) return;
  const directory = path.join(resources, 'app.asar.unpacked/node_modules/@napi-rs', `canvas-darwin-${arch}`);
  if (!fs.existsSync(directory)) throw new Error(`Packaged PDF canvas dependency is missing for ${arch}`);
  const binaries = fs.readdirSync(directory).filter(file => file.endsWith('.node'));
  if (!binaries.length) throw new Error(`Packaged PDF canvas native binary is missing for ${arch}`);
  for (const binary of binaries) verifyBinaryArchitecture(path.join(directory, binary), arch, architectures);
}
module.exports = { verifyBinaryArchitecture, verifyOptionalCanvas };
