import type { Extension } from 'electron';

export function hasRequestRules(extension: Extension) {
  const permissions = extension.manifest.permissions;
  return (
    extension.manifest.manifest_version === 3 &&
    Array.isArray(permissions) &&
    (permissions.includes('declarativeNetRequest') ||
      permissions.includes('declarativeNetRequestWithHostAccess'))
  );
}

// Chrome treats host permissions as match patterns, not literal URL strings.
// Comparing granted patterns does not request or grant additional access.
export function coversHostPattern(granted: string, requested: string) {
  if (granted === requested) return true;
  const pattern = /^(https?|\*):\/\/(\*|(?:\*\.)?[a-z0-9.-]+)\/[^?#]*$/i;
  const match = pattern.exec(requested);
  if (!match) return false;
  if (granted === '<all_urls>') return true;
  const grant = pattern.exec(granted);
  if (!grant || (grant[1] !== '*' && grant[1] !== match[1])) return false;
  const host = match[2].toLowerCase();
  const allowed = grant[2].toLowerCase();
  return (
    allowed === '*' ||
    host === allowed ||
    (allowed.startsWith('*.') &&
      (host === allowed.slice(2) || host.endsWith(allowed.slice(1))))
  );
}
