// Ordinary Developer ID Keychain provisioning, independent of browser approval.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const GROUP = '79VCL28M9P.com.kudium.kudiumbrowser.webauthn';
const APP_ID = '79VCL28M9P.com.kudium.kudiumbrowser';

function validateLocalPasskeyProfile(profile, now = Date.now()) {
  const entitlements = profile?.Entitlements;
  if (profile?.ProvisionsAllDevices !== true || !Array.isArray(profile.Platform) || !profile.Platform.includes('OSX') ||
      !Array.isArray(profile.TeamIdentifier) || !profile.TeamIdentifier.includes('79VCL28M9P') ||
      entitlements?.['com.apple.application-identifier'] !== APP_ID ||
      entitlements?.['com.apple.developer.team-identifier'] !== '79VCL28M9P')
    throw new Error('Local passkeys require a Kudium Browser Developer ID macOS provisioning profile');
  if (!Number.isFinite(new Date(profile.ExpirationDate).getTime()) || new Date(profile.ExpirationDate).getTime() <= now)
    throw new Error('Local passkey provisioning profile has expired');
  if (!entitlements['keychain-access-groups']?.some(group => group === GROUP || group === '79VCL28M9P.*'))
    throw new Error('Provisioning profile does not authorize the local passkey Keychain group');
  if (!Array.isArray(profile.DeveloperCertificates) || !profile.DeveloperCertificates.length ||
      !profile.DeveloperCertificates.every(certificate => Buffer.isBuffer(certificate) && certificate.length > 0))
    throw new Error('Provisioning profile has no signing certificates');
  return profile;
}

function readLocalPasskeyProfile(file) {
  const stat = fs.statSync(file);
  if (!stat.isFile() || stat.size > 1024 * 1024)
    throw new Error('Invalid local passkey provisioning profile file');
  const xml = execFileSync('/usr/bin/security', ['cms', '-D', '-i', file], {
    encoding: 'utf8', timeout: 5000, maxBuffer: 2 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // plist is supplied by the pinned @electron/osx-sign build dependency.
  return validateLocalPasskeyProfile(require('plist').parse(xml));
}

function localPasskeySigning(file) {
  if (!file) return {};
  readLocalPasskeyProfile(file);
  return {
    entitlements: 'assets/entitlements.main.mac.plist',
    entitlementsInherit: 'assets/entitlements.mac.plist',
    provisioningProfile: file,
  };
}

function verifyLocalPasskeyApp(app) {
  const xml = execFileSync('/usr/bin/codesign', ['-d', '--entitlements', ':-', app], {
    encoding: 'utf8', timeout: 5000, maxBuffer: 65536,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const entitlements = require('plist').parse(xml);
  const groups = entitlements['keychain-access-groups'] || [];
  // Retained installers from before local passkeys remain valid for retry.
  if (!groups.includes(GROUP)) return false;
  if (entitlements['com.apple.application-identifier'] !== APP_ID ||
      entitlements['com.apple.developer.team-identifier'] !== '79VCL28M9P')
    throw new Error('Local passkey app has the wrong application identity');
  const profile = path.join(app, 'Contents/embedded.provisionprofile');
  if (!fs.existsSync(profile)) throw new Error('Local passkey app is missing its provisioning profile');
  readLocalPasskeyProfile(profile);
  return true;
}
module.exports = { validateLocalPasskeyProfile, readLocalPasskeyProfile, localPasskeySigning, verifyLocalPasskeyApp };
