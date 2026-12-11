const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { verifyOptionalCanvas, verifyBinaryArchitecture } = require('../apps/browser/.erb/scripts/verify-native-architecture.cjs');

test('native verification accepts target and universal binaries and rejects a host-only Intel binary', () => {
  verifyBinaryArchitecture('fixture.node', 'x64', () => ['arm64', 'x86_64']);
  verifyBinaryArchitecture('fixture.node', 'arm64', () => ['arm64']);
  assert.throws(() => verifyBinaryArchitecture('fixture.node', 'x64', () => ['arm64']), /does not support x64/);
  assert.throws(() => verifyBinaryArchitecture('fixture.node', 'bad', () => ['arm64']), /Unsupported/);
});

test('PDF canvas requires an unpacked target-native package whenever its loader is packaged', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-architecture-'));
  try {
    verifyOptionalCanvas(tmp, 'darwin', 'x64', { canvasPresent: false });
    assert.throws(() => verifyOptionalCanvas(tmp, 'darwin', 'x64', { canvasPresent: true }), /missing for x64/);
    const directory = path.join(tmp, 'app.asar.unpacked/node_modules/@napi-rs/canvas-darwin-x64');
    fs.mkdirSync(directory, { recursive: true });
    assert.throws(() => verifyOptionalCanvas(tmp, 'darwin', 'x64', { canvasPresent: true }), /native binary is missing/);
    fs.writeFileSync(path.join(directory, 'skia.darwin-x64.node'), 'fixture');
    verifyOptionalCanvas(tmp, 'darwin', 'x64', { canvasPresent: true, architectures: () => ['x86_64'] });
    assert.throws(() => verifyOptionalCanvas(tmp, 'darwin', 'x64', { canvasPresent: true, architectures: () => ['arm64'] }), /does not support x64/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
