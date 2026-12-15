const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

function evs(module, args, execute = spawnSync) {
  const localPython = path.join(
    os.homedir(),
    'Library/Application Support/Kudium/evs/bin/python3',
  );
  const python =
    process.env.KUDIUM_EVS_PYTHON ||
    (fs.existsSync(localPython) ? localPython : 'python3');
  const result = execute(
    python,
    ['-m', `castlabs_evs.${module}`, '--no-ask', ...args],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
      // EVS allows 300 seconds for uploads, followed by a signing request.
      timeout: args[0] === 'sign-pkg' ? 600000 : 120000,
    },
  );
  // Never echo account or credential output into release logs.
  if (result.error || result.status !== 0) {
    const output = `${result.stdout || ''}\n${result.stderr || ''}`;
    // Report only recognized public errors, never arbitrary credential output.
    const detail =
      result.error?.code === 'ETIMEDOUT'
        ? 'The operation exceeded its deadline.'
        : output.includes('Binary signature denied')
          ? 'The signing service rejected this runtime: Binary signature denied.'
          : module === 'account'
            ? 'Configure the EVS client and authenticate the account locally.'
            : 'Check EVS client configuration and signing eligibility for this runtime.';
    throw new Error(`Widevine EVS ${args[0]} failed. ${detail}`);
  }
}
function preflight(execute) {
  evs('account', ['refresh'], execute);
}
function verifyApp(app, execute, expectedArch) {
  const signature = path.join(
    app,
    'Contents/Frameworks/Electron Framework.framework/Versions/A/Resources/Electron Framework.sig',
  );
  if (!fs.existsSync(signature))
    throw new Error('Packaged Widevine VMP signature is missing');
  const runtime = require('./browser-runtime.cjs');
  const marker = JSON.parse(
    fs.readFileSync(
      path.join(app, 'Contents/Resources/kudium-runtime.json'),
      'utf8',
    ),
  );
  if (
    marker.distribution !== 'castlabs-ecs' ||
    marker.version !== runtime.version ||
    !Object.hasOwn(runtime.checksums, marker.arch) ||
    marker.sha256 !== runtime.checksums[marker.arch] ||
    (expectedArch && marker.arch !== expectedArch)
  )
    throw new Error('Packaged ECS runtime metadata is invalid');
  evs('vmp', ['verify-pkg', path.dirname(app)], execute);
}
function signApp(app, execute) {
  evs('vmp', ['sign-pkg', '--gz', path.dirname(app)], execute);
  verifyApp(app, execute);
}
async function verifySupportedFuses(app) {
  const { getCurrentFuseWire } = require('@electron/fuses');
  const wire = await getCurrentFuseWire(app);
  const expected = [48, 49, 48, 48, 49, 49, 48, 49, 49];
  if (
    wire.version !== '1' ||
    expected.some((value, index) => wire[index] !== value)
  )
    throw new Error('Kudium must use the EVS-supported security fuse preset');
}
async function afterPack(context) {
  if (
    context.electronPlatformName !== 'darwin' ||
    process.env.RELEASE_SIGNING_REQUIRED !== 'true'
  )
    return;
  // Builder normally flips fuses after afterPack. Apply its own implementation
  // now so VMP signs the final fuse wire. Its later identical flip is idempotent.
  await context.packager.doAddElectronFuses(context);
  const app = path.join(
    context.appOutDir,
    `${context.packager.appInfo.productFilename}.app`,
  );
  await verifySupportedFuses(app);
  signApp(app);
}
module.exports = {
  evs,
  preflight,
  verifyApp,
  signApp,
  verifySupportedFuses,
  afterPack,
};
