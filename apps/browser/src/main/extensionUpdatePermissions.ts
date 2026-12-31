import { coversHostPattern } from './extensionHostPermissions';

type Manifest = {
  permissions?: string[];
  host_permissions?: string[];
  content_scripts?: Array<{
    matches: string[];
    exclude_matches?: string[];
    include_globs?: string[];
    exclude_globs?: string[];
    all_frames?: boolean;
    match_about_blank?: boolean;
    match_origin_as_fallback?: boolean;
    world?: string;
  }>;
};

type Script = NonNullable<Manifest['content_scripts']>[number];

// These declarations do not grant access to website data or browser history.
// Unknown required APIs go through review. Optional grants have their own
// runtime prompt and never count as previously approved required permissions.
const quiet = new Set([
  'alarms',
  'contextMenus',
  'declarativeContent',
  'sidePanel',
  'storage',
  'unlimitedStorage',
]);

function pathsCovered(before: string, after: string) {
  if (before === after) return true;
  if (!coversHostPattern(before, after)) return false;
  // Unlike host permissions, content scripts can be limited to a page path.
  if (before === '<all_urls>') return true;
  const path = (pattern: string) =>
    pattern.slice(pattern.indexOf('/', pattern.indexOf('://') + 3));
  const prior = path(before);
  return (
    prior === path(after) ||
    (prior.endsWith('*') && path(after).startsWith(prior.slice(0, -1)))
  );
}

function coversScript(before: Script, after: Script, pattern: string) {
  const subset = (a: string[] = [], b: string[] = []) =>
    a.every((value) => b.includes(value));
  return (
    (!after.all_frames || before.all_frames) &&
    (!after.match_about_blank || before.match_about_blank) &&
    (!after.match_origin_as_fallback || before.match_origin_as_fallback) &&
    (after.world !== 'MAIN' || before.world === 'MAIN') &&
    subset(before.exclude_matches, after.exclude_matches) &&
    subset(before.exclude_globs, after.exclude_globs) &&
    (!before.include_globs?.length ||
      (after.include_globs?.length &&
        subset(after.include_globs, before.include_globs))) &&
    before.matches.some((grant) => pathsCovered(grant, pattern))
  );
}

/** Compare only required access from the loaded and verified manifests. */
export function addedExtensionPermissions(before: Manifest, after: Manifest) {
  const existing = new Set(before.permissions || []);
  const hosts = before.host_permissions || [];
  const existingHosts = new Set(hosts);
  const scripts = before.content_scripts || [];
  const added = new Set<string>();
  after.permissions?.forEach((permission) => {
    if (!existing.has(permission) && !quiet.has(permission))
      added.add(permission);
  });
  after.host_permissions?.forEach((host) => {
    if (
      !existingHosts.has(host) &&
      !hosts.some((grant) => coversHostPattern(grant, host))
    )
      added.add(host);
  });
  after.content_scripts?.forEach((script, index) => {
    // Most updates change script files without changing where they run.
    const prior = scripts[index];
    if (prior && JSON.stringify(prior) === JSON.stringify(script)) return;
    script.matches.forEach((pattern) => {
      if (!scripts.some((old) => coversScript(old, script, pattern)))
        added.add(pattern);
    });
  });
  return [...added];
}
