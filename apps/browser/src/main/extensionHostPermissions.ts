// Chrome treats host permissions as match patterns, not literal URL strings.
// Only answer the read-only contains query. Requests and grants are unchanged.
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
