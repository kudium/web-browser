/* Shared portable source contract; both apps build this module directly. */
/* eslint-disable import/no-relative-packages */
import type {
  HookPackage,
  PublishedHookPackage,
} from '../../../../packages/hooks/package';
// eslint-disable-next-line import/no-relative-packages
import { parseHookPackage } from '../../../../packages/hooks/package';
import { hookWebsiteExclusions, type SiteHook } from './siteDeveloper';
import { parseHookAuthor, type HookAuthor } from '../../../../packages/hooks/manifest';

export const CURRENT_HOOK_PAGE = '@current-page';

export type {
  HookPackage,
  PublishedHookPackage,
} from '../../../../packages/hooks/package';
export { validTestWebsiteUrl } from '../../../../packages/hooks/package';
export interface InstalledHookSource {
  url: string;
  packageId?: string;
  version?: number;
  contentHash: string;
  package: HookPackage;
  author?: HookAuthor;
}
export interface GlobalHook extends SiteHook {
  exclusions: string[];
  autoMode?: boolean;
  enabledSites?: string[];
}
export function globalHookEnabledOnWebsite(hook: GlobalHook, url: string) {
  return !hookWebsiteExclusions(hook.exclusions, url).length &&
    (!hook.autoMode || !!hook.enabledSites?.includes(new URL(url).hostname));
}
export interface GlobalHookConfig {
  enabled: boolean;
  hooks: GlobalHook[];
}
export interface HookDestination {
  id: string;
  name: string;
  groupName: string;
  groupId: string;
  profile: string;
  url: string;
}
export interface HookImportPreview {
  receipt: string;
  source: string;
  verified: boolean;
  publication?: Omit<PublishedHookPackage, 'package'>;
  package: HookPackage;
  author?: HookAuthor;
  version?: number;
}
export const ALL_GROUPS_HOOK_SCOPE = '@all-groups';
export interface PanelHookChoice {
  id: string;
  hookId: string;
  name: string;
  allGroups: boolean;
  enabled: boolean;
  manageOnly?: string;
  preferences?: boolean;
}
export interface PanelHookList {
  tabId: string;
  url: string;
  choices: PanelHookChoice[];
}
type ScopedHookMarketplaceRequest =
  | { action: 'destinations' }
  | { action: 'browse' }
  | { action: 'open-install'; url: string }
  | { action: 'preview'; url: string }
  | { action: 'state'; id?: string }
  | { action: 'panel-hooks'; id: string }
  | { action: 'global-run'; id: string; hookId: string; expectedTabId?: string; expectedURL?: string }
  | { action: 'global-editor-open'; id?: string; hookId?: string; workspace?: boolean }
  | { action: 'site-editor-open'; id: string; hookId: string }
  | { action: 'global-test-run'; url: string; hook: GlobalHook }
  | { action: 'global-test-stop' }
  | {
      action: 'install';
      id?: string;
      receipt: string;
      global: boolean;
      autoMode?: boolean;
      replaceId?: string;
      expectedHash?: string;
    }
  | {
      action: 'global-save';
      id?: string;
      config: GlobalHookConfig;
      expectedHash: string;
    }
  | {
      action: 'publish';
      id?: string;
      hookId: string;
      description: string;
      testUrl?: string;
      name?: string;
      license: HookPackage['license'];
      general: boolean;
      listingId?: string;
      expectedVersion?: number;
    }
  | { action: 'updates'; id?: string; hookId?: string }
  | { action: 'account-status' }
  | { action: 'account-preferences' }
  | { action: 'global-preferences' };
export type HookMarketplaceRequest = ScopedHookMarketplaceRequest & {
  allGroups?: boolean;
};
export interface HookMarketplaceState {
  scopeAllGroups?: boolean;
  installedHook?: { id: string; name: string; global: boolean; enabled?: boolean; scopeEnabled?: boolean };
  material?: { translucentChrome: boolean; translucentAI: boolean };
  editorHook?: GlobalHook;
  destination: HookDestination;
  global: GlobalHookConfig;
  globalHash: string;
  siteHooks: SiteHook[];
  defaultHook?: SiteHook;
}
export interface HookUpdate {
  hookId: string;
  global: boolean;
  modified: boolean;
  localHash: string;
  localPackage: HookPackage;
  preview?: HookImportPreview;
  current: InstalledHookSource;
  error?: string;
}

/**
 * Validate provenance separately; it is metadata, never an execution
 * permission.
 */
export function validInstalledHookSource(
  value: unknown
): value is InstalledHookSource {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const item = value as InstalledHookSource;
  try {
    if (
      Object.keys(item).some(
        (key) =>
          !['url', 'packageId', 'version', 'contentHash', 'package', 'author'].includes(
            key
          )
      )
    )
      return false;
    const source = new URL(item.url);
    if (
      source.protocol !== 'https:' ||
      source.username ||
      source.password ||
      item.url.length > 4096 ||
      !/^[a-f0-9]{64}$/.test(item.contentHash)
    )
      return false;
    if (
      item.packageId !== undefined &&
      (typeof item.packageId !== 'string' ||
        !item.packageId ||
        item.packageId.length > 100)
    )
      return false;
    if (
      item.version !== undefined &&
      (!Number.isSafeInteger(item.version) || item.version < 1)
    )
      return false;
    parseHookPackage(item.package);
    if (item.author !== undefined) parseHookAuthor(item.author);
    return true;
  } catch {
    return false;
  }
}

export interface HookTestState {
  url: string;
  status: 'loading' | 'waiting' | 'running' | 'success' | 'error' | 'stopped';
  logs: { time: number; level: 'info' | 'error'; message: string }[];
}
