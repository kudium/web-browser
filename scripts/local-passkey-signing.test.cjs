const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { validateLocalPasskeyProfile, localPasskeySigning } = require('../apps/browser/.erb/scripts/local-passkey-signing.cjs');
const valid = () => ({
  Platform: ['OSX'], TeamIdentifier: ['79VCL28M9P'], ProvisionsAllDevices: true,
  ExpirationDate: new Date('2040-01-01'), DeveloperCertificates: [Buffer.from('fixture')],
  Entitlements: {
    'com.apple.application-identifier': '79VCL28M9P.com.kudium.kudiumbrowser',
    'com.apple.developer.team-identifier': '79VCL28M9P',
    'keychain-access-groups': ['79VCL28M9P.*'],
  },
});
test('a normal Developer ID profile authorizes local passkeys without browser capability approval', () => {
  assert.equal(validateLocalPasskeyProfile(valid()).Entitlements['com.apple.developer.web-browser.public-key-credential'], undefined);
  const profile = valid(); profile.Entitlements['keychain-access-groups'] = ['79VCL28M9P.com.kudium.kudiumbrowser.webauthn'];
  assert.equal(validateLocalPasskeyProfile(profile), profile);
});
for (const [name, mutate] of [
  ['wrong app', p => p.Entitlements['com.apple.application-identifier'] = '79VCL28M9P.com.kudium.kuditrust'],
  ['wrong team', p => p.TeamIdentifier = ['OTHER']],
  ['wrong platform', p => p.Platform = ['iOS']],
  ['development profile', p => p.ProvisionsAllDevices = false],
  ['expired profile', p => p.ExpirationDate = new Date('2000-01-01')],
  ['missing Keychain group', p => p.Entitlements['keychain-access-groups'] = []],
  ['other team wildcard', p => p.Entitlements['keychain-access-groups'] = ['OTHER.*']],
  ['missing certificate', p => p.DeveloperCertificates = []],
]) test(`rejects ${name} before signing`, () => { const p = valid(); mutate(p); assert.throws(() => validateLocalPasskeyProfile(p)); });
test('missing optional profile retains ordinary signing', () => { assert.deepEqual(localPasskeySigning(undefined), {}); });
test('unsigned packaging ignores a profile path and avoids restricted entitlements', () => {
  const config = path.resolve(__dirname, '../apps/browser/.erb/configs/electron-builder.web.cjs');
  const result = spawnSync(process.execPath, ['-e', `const config=require(${JSON.stringify(config)});console.log(JSON.stringify({entitlements:config.mac.entitlements,profile:config.mac.provisioningProfile}));`], {
    encoding:'utf8', env: { ...process.env, RELEASE_SIGNING_REQUIRED: 'false', KUDIUM_LOCAL_PASSKEY_PROVISIONING_PROFILE: '/missing/profile' },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {entitlements:'assets/entitlements.mac.plist'});
});
test('signed packaging fails early if the configured profile is missing', () => {
  const config = path.resolve(__dirname, '../apps/browser/.erb/configs/electron-builder.web.cjs');
  const result = spawnSync(process.execPath, ['-e', `require(${JSON.stringify(config)})`], {
    encoding:'utf8', env: { ...process.env, RELEASE_SIGNING_REQUIRED: 'true', KUDIUM_LOCAL_PASSKEY_PROVISIONING_PROFILE: '/missing/profile' },
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /ENOENT/);
});
