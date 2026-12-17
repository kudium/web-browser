import { SiteDeveloperConfig, validDeveloperConfig } from './siteDeveloper';

export interface SyncedCustomization {
  spaceId: string;
  sessionId: string;
  origin: string;
  config: SiteDeveloperConfig;
}
/**
 * The website only displays these, so fields from newer browsers are kept and
 * the page they belong to may already have been removed from the backup.
 */
export function validateSyncCustomizations(
  value: unknown
): SyncedCustomization[] {
  if (!Array.isArray(value) || value.length > 1000)
    throw new Error('Invalid synced customizations');
  const seen = new Set<string>();
  return value.map((entry) => {
    if (
      !entry ||
      typeof entry !== 'object' ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(entry.spaceId) ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(entry.sessionId) ||
      typeof entry.origin !== 'string' ||
      entry.origin.length > 8192
    )
      throw new Error('Invalid synced customization');
    const origin = new URL(entry.origin);
    const key = JSON.stringify([entry.spaceId, entry.sessionId, entry.origin]);
    if (
      !['http:', 'https:'].includes(origin.protocol) ||
      origin.origin !== entry.origin ||
      origin.username ||
      origin.password ||
      seen.has(key)
    )
      throw new Error('Invalid customization scope');
    const config = entry.config;
    if (!validDeveloperConfig(config))
      throw new Error('Invalid customization source');
    seen.add(key);
    return entry as SyncedCustomization;
  });
}
export function restoredCustomization(
  config: SiteDeveloperConfig
): SiteDeveloperConfig {
  return {
    ...config,
    enabled: false,
    hooks: config.hooks?.map((hook) => ({ ...hook, enabled: false })),
  };
}
