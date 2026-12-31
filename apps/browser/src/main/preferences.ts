import { workspaceInfo, workspaceFolder, sharedFolder, changeWorkspaceOptions } from './kudiumWorkspace';
import { isPrivateSession } from './privateSessions';
import { validAutofillPopupPlacement } from '../browser/autofillPopupPlacement';
import { validateWorkspaceAppearance } from '../browser/workspaceAppearance';
import { recordConfigChange } from './configHistory';
import { reportStorageFailure } from './storagePressureEvents';
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  WebContents,
  IpcMainInvokeEvent,
  Session,
  session,
  shell,
  nativeTheme,
} from 'electron';
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { validActivitySound } from '../browser/activitySound';
import { validateLinkRoutingRules } from '../browser/linkRouting';
import { browserProtection } from './browserProtection';
import { version as projectVersion } from '../../package.json';
import { watchIPCRequest } from './ipcRequestBinding';
import { validateAdvanced, validateProxy, type ProxyPreference } from '../browser/advancedPreferences';
import {
  applyAdvancedContents,
  configureDNS,
  advancedDiagnostic,
  checkConnection,
  waitForBrowserNetwork,
} from './advancedPreferences';
import {
  cloudSyncStatus,
  defaultSyncSettings,
  validateSyncSettings,
} from '../browser/cloudSync';
import { restoreShortcuts, validateShortcuts } from '../browser/shortcuts';
import { normalizeSleepSites } from '../browser/sleepingTabs';
import { validateSearchEngines } from '../browser/searchEngines';
import { clearSessionSiteData } from './siteData';
import { workspaceStorageContext } from './extensionWorkspaceGroups';
import { measureStorage, storageReview, storageMutations, invalidateStorage, measureStorageSite } from './siteStorage';
import { websiteOrigin, type StorageClearRequest, type StorageReport, type StorageSiteRequest } from '../browser/siteStorage';
import { installedExtensionOrigins } from './extensions';
import { BITWARDEN_EXTENSION } from '../browser/extensionRecommendations';
import { showBrowserDialog } from './dialogs';
import {
  extensionMenu,
  extensionCatalog,
  setActiveExtensionProfile,
  getExtensionProfile,
  getExtensionProfiles,
  configureExtensionToolbar,
} from './extensions';
import {
  BrowserPreferences,
  defaultPreferences,
  preferenceControls,
  PreferenceAction,
} from '../browser/preferences';

const browsers = new Set<WebContents>();

const preferenceListeners = new Set<() => void>();
export function onBrowserPreferencesChanged(listener: () => void) {
  preferenceListeners.add(listener);
  return () => {
    preferenceListeners.delete(listener);
  };
}
const systemLanguages = new WeakMap<Session, string[]>();
const filename = () =>
  path.join(app.getPath('userData'), 'browser-preferences.json');
let cachedPreferences:
  | { file: string; value: Readonly<BrowserPreferences>; favoritesLayoutConfigured: boolean }
  | undefined;

function freezePreferences(value: BrowserPreferences) {
  // Own all nested values: defaults and validated patches can share arrays.
  const snapshot = JSON.parse(JSON.stringify(value)) as BrowserPreferences;
  const freeze = (item: object) => {
    Object.values(item).forEach((child) => {
      if (child && typeof child === 'object') freeze(child);
    });
    Object.freeze(item);
  };
  freeze(snapshot);
  return Object.freeze(snapshot);
}
let openPage:
  | ((
      section?:
        | 'ai'
        | 'archive'
        | 'sync'
        | 'import'
        | 'passwords'
        | 'spaces'
        | 'hooks' | 'appearance' | 'shortcuts' | 'performance' | 'routing' | 'ai' | 'extensions' | 'storage' | 'devices'
      | 'updates',
      personalDataScope?: string,
      personalDataAction?: 'add'
    ) => void)
  | undefined;
let aiSettingsWindow: (contents: WebContents) => boolean = () => false;
export const isAISettingsWindow = (contents: WebContents) =>
  aiSettingsWindow(contents);
let trustedPreferenceWindow: (contents: WebContents) => boolean = () => false;
export function validatePreferences(
  patch: Partial<BrowserPreferences>
): Partial<BrowserPreferences> {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch))
    throw new Error('Invalid preferences');
  const validated: Partial<BrowserPreferences> = {};
  Object.entries(patch).forEach(([key, value]) => {
    if (key === 'workspaceAppearance') { validated.workspaceAppearance = validateWorkspaceAppearance(value); return; }
    if (key === 'pageTranslation') {
      const setting = value as BrowserPreferences['pageTranslation'];
      const validLanguage = (code: unknown) => typeof code === 'string' && /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(code);
      if (!setting || !validLanguage(setting.target) || !setting.always || typeof setting.always !== 'object' || Array.isArray(setting.always) || Object.keys(setting.always).length > 100 ||
        Object.entries(setting.always).some(([source, target]) => !validLanguage(source) || !validLanguage(target)) || !Array.isArray(setting.never) || setting.never.length > 200 ||
        setting.never.some(site => { try { return new URL(site).origin !== site || !/^https?:/.test(site); } catch { return true; } })) throw new Error('Invalid translation preferences');
      validated.pageTranslation = { target: setting.target, always: { ...setting.always }, never: [...new Set(setting.never)] }; return;
    }
    if(key === 'usageDiagnosticsConsentVersion' && (value === 0 || value === 1)) {
      validated.usageDiagnosticsConsentVersion=value;
      return;
    }
    if (key === 'panelMaterialVersion' && value === 1) {
      validated.panelMaterialVersion = value;
      return;
    }
    if (key === 'favoritesLayoutVersion' && value === 1) {
      validated.favoritesLayoutVersion = value;
      return;
    }
    if (key === 'linkRoutingRules') {
      validated.linkRoutingRules = validateLinkRoutingRules(value);
      return;
    }
    // Retired: older profiles and synced Macs may still carry it.
    if (key === 'todoReminders') return;
    if ((key === 'activityNotifications' || key === 'activityToasts') && typeof value === 'boolean') {
      validated[key] = value;
      return;
    }
    if (key === 'activitySoundName' && validActivitySound(value)) {
      validated.activitySoundName = value;
      return;
    }
    if (key === 'activitySound' && typeof value === 'boolean') {
      validated.activitySound = value;
      return;
    }
    if (key === 'setupCompleted' && typeof value === 'boolean') {
      validated.setupCompleted = value;
      return;
    }
    if (key === 'advanced') {
      validated.advanced = validateAdvanced(value);
      return;
    }
    if (key === 'extensionToolbarOrder') {
      if (
        value !== null &&
        (!Array.isArray(value) ||
          value.length > 256 ||
          value.some(
            (id) => typeof id !== 'string' || !/^[a-z0-9_-]{1,128}$/i.test(id)
          ))
      )
        throw new Error('Invalid extension toolbar order');
      validated.extensionToolbarOrder =
        value === null ? null : [...new Set(value as string[])];
      return;
    }
    if (key === 'cloudSync') {
      validated.cloudSync = validateSyncSettings(value);
      return;
    }
    if (key === 'shortcuts') {
      validated.shortcuts = validateShortcuts(
        value,
        process.platform === 'darwin'
      );
      return;
    }
    if (key === 'personalDataAutofillPopupPositions') {
      if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 200) throw new Error('Invalid autofill popup positions');
      const positions: BrowserPreferences['personalDataAutofillPopupPositions'] = {};
      for (const [origin, point] of Object.entries(value)) {
        const url = new URL(origin);
        if (url.protocol !== 'https:' || url.origin !== origin || !validAutofillPopupPlacement(point)) throw new Error('Invalid autofill popup position');
        positions[origin] = { side: point.side, x: point.x, y: point.y };
      }
      validated.personalDataAutofillPopupPositions = positions;
      return;
    }
    if (key === 'personalDataAutofillPositions') {
      if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 200) throw new Error('Invalid autofill positions');
      const positions: BrowserPreferences['personalDataAutofillPositions'] = {};
      for (const [origin, placement] of Object.entries(value)) {
        const url = new URL(origin);
        const point = placement as BrowserPreferences['personalDataAutofillPositions'][string];
        if (url.protocol !== 'https:' || url.origin !== origin || !point || !['left', 'right'].includes(point.side) ||
            !Number.isFinite(point.x) || Math.abs(point.x) > 128 || !Number.isFinite(point.y) || Math.abs(point.y) > 128) throw new Error('Invalid autofill position');
        positions[origin] = { side: point.side, x: point.x, y: point.y };
      }
      validated.personalDataAutofillPositions = positions;
      return;
    }
    if (key === 'personalDataAutofillExcludedSites') {
      if (!Array.isArray(value) || value.length > 1000) throw new Error('Invalid autofill website list');
      validated.personalDataAutofillExcludedSites = [...new Set(value.map((entry) => {
        if (typeof entry !== 'string') throw new Error('Invalid autofill website');
        const url = new URL(entry);
        if (url.protocol !== 'https:') throw new Error('Invalid autofill website');
        return url.origin;
      }))];
      return;
    }
    if (key === 'discardExcludedSites') {
      validated.discardExcludedSites = normalizeSleepSites(value);
      return;
    }
    if (key === 'searchEngines') {
      validated.searchEngines = validateSearchEngines(value);
      return;
    }
    if (
      key === 'searchEngine' &&
      typeof value === 'string' &&
      /^[\w-]{1,80}$/.test(value)
    ) {
      validated.searchEngine = value;
      return;
    }
    if (key === 'startPageURL') {
      if (typeof value !== 'string' || value.length > 2048) throw new Error('Invalid start page URL.');
      if (value) {
        const url = new URL(value);
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Use an HTTP or HTTPS start page URL.');
        validated.startPageURL = url.href;
      } else validated.startPageURL = '';
      return;
    }
    // Any whole number of days was allowed before this became a list.
    if (
      key === 'auditRetentionDays' &&
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= 0 &&
      value <= 3650
    ) {
      validated.auditRetentionDays = value;
      return;
    }
    const control = preferenceControls.find((item) => item.key === key);
    if (control?.kind === 'toggle' && typeof value === 'boolean')
      Object.assign(validated, { [key]: value });
    else if (
      control?.kind === 'number' &&
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= (control.min || 1) &&
      value <= (control.max || 1440)
    )
      Object.assign(validated, { [key]: value });
    else if (control?.options?.some((option) => option.value === value))
      Object.assign(validated, { [key]: value });
    else if (
      key === 'spellcheckLanguage' &&
      typeof value === 'string' &&
      (!value ||
        session.defaultSession.availableSpellCheckerLanguages.includes(value))
    )
      validated.spellcheckLanguage = value;
    else throw new Error(`Invalid preference: ${key}`);
  });
  return validated;
}
/** Main-process read-only snapshot. External file edits take effect on restart. */
export function getBrowserPreferences(): Readonly<BrowserPreferences> {
  const file = filename();
  if (cachedPreferences?.file === file) return cachedPreferences.value;
  let preferences: BrowserPreferences;
  let favoritesLayoutConfigured = false;
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    favoritesLayoutConfigured = ['auto', 'icons', 'list', 'groups'].includes(saved.favoritesLayout);
    // Legacy saves always included the opaque panel default. Follow the frame
    // once, then keep the independent panel preference on subsequent saves.
    if (saved.panelMaterialVersion !== 1 && saved.translucentChrome !== false)
      saved.translucentAI = true;
    // Every save used to store the Icons default. Automatic looks the same in a
    // narrow sidebar; choosing Icons from now on is kept.
    if (saved.favoritesLayout === 'icons' && saved.favoritesLayoutVersion !== 1)
      saved.favoritesLayout = 'auto';
    // Retire the old automatic chime. Users can opt into system sounds again.
    if (saved.activitySoundName === 'chime') {
      saved.activitySoundName = 'system';
      saved.activitySound = false;
    }
    // Earlier builds persisted an automatic-on default, not explicit consent.
    if(saved.usageDiagnosticsConsentVersion !== 1) saved.shareUsageDiagnostics=false;
    if (saved.shortcuts)
      saved.shortcuts = restoreShortcuts(
        saved.shortcuts,
        process.platform === 'darwin'
      );
    const directory =
      typeof saved.downloadDirectory === 'string'
        ? saved.downloadDirectory
        : '';
    delete saved.downloadDirectory;
    // Quick tabs now stay open after quitting, so "Only when I quit" means never.
    if (saved.quickTabsClose === 'quit') saved.quickTabsClose = 'never';
    if (saved.systemSpaceRetentionDays === 7)
      saved.systemSpaceRetentionDays = 14;
    const result = {
      ...defaultPreferences,
      cloudSync: defaultSyncSettings(process.platform),
      ...validatePreferences(saved),
      downloadDirectory: directory,
    };
    if (
      !result.searchEngines.some((engine) => engine.id === result.searchEngine)
    )
      result.searchEngine = result.searchEngines[0].id;
    preferences = result;
  } catch {
    preferences = {
      ...defaultPreferences,
      cloudSync: defaultSyncSettings(process.platform),
    };
  }
  cachedPreferences = { file, value: freezePreferences(preferences), favoritesLayoutConfigured };
  return cachedPreferences.value;
}
function apply(
  contents: WebContents,
  preferences: BrowserPreferences,
  previous?: BrowserPreferences,
  profile = '',
  initialURL?: string
) {
  if (contents.isDestroyed()) return;
  if (!previous || previous.zoom !== preferences.zoom)
    contents.setZoomFactor(preferences.zoom);
  applyAdvancedContents(contents, preferences.advanced, profile, initialURL);
  contents.session.setSpellCheckerEnabled(preferences.spellcheck);
  if (!systemLanguages.has(contents.session))
    systemLanguages.set(
      contents.session,
      contents.session.getSpellCheckerLanguages?.() || []
    );
  contents.session.setSpellCheckerLanguages?.(
    preferences.spellcheckLanguage
      ? [preferences.spellcheckLanguage]
      : systemLanguages.get(contents.session)!
  );
}
export function enablePagePinchZoom(contents: WebContents) {
  if (contents.isDestroyed()) return;
  contents.setVisualZoomLevelLimits(1, 5).catch(() => {
    // Closing a page while its zoom limits are being set needs no recovery.
  });
}
export function applyBrowserPreferences(contents: WebContents, profile = '', initialURL?: string) {
  if (contents.isDestroyed()) return;
  enablePagePinchZoom(contents);
  if (!browsers.has(contents)) {
    browsers.add(contents);
    contents.once('destroyed', () => browsers.delete(contents));
  }
  apply(contents, getBrowserPreferences(), undefined, profile, initialURL);
}

function persist(preferences: BrowserPreferences) {
  const previous = getBrowserPreferences();
  const snapshot = freezePreferences(preferences);
  configureDNS(snapshot.advanced);
  const file = filename();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(snapshot, null, 2));
    fs.renameSync(`${file}.tmp`, file);
  } catch (error) {
    reportStorageFailure(error);
    throw error;
  }
  // History stays local and out of renderer snapshots and account sync.
  // A history failure must never roll back an already committed preference file.
  try {
    recordConfigChange(path.dirname(file), previous, snapshot);
  } catch (error) {
    reportStorageFailure(error);
    console.warn('Could not save local configuration history.');
  }
  // Publish before callbacks so permission checks and reentrant reads are current.
  cachedPreferences = { file, value: snapshot, favoritesLayoutConfigured: true };
  browsers.forEach((contents) => apply(contents, snapshot, previous));
  BrowserWindow.getAllWindows().forEach((window) => {
    if (!window.isDestroyed() && trustedPreferenceWindow(window.webContents))
      window.webContents.send('browser-preferences-changed', snapshot);
  });
  preferenceListeners.forEach((listener) => listener());
  return snapshot;
}
export function updateBrowserPreferences(patch: Partial<BrowserPreferences>) {
  const next = { ...getBrowserPreferences(), ...validatePreferences(patch) };
  if(typeof patch.shareUsageDiagnostics === 'boolean')
    next.usageDiagnosticsConsentVersion=patch.shareUsageDiagnostics ? 1 : 0;
  if (!next.searchEngines.some((engine) => engine.id === next.searchEngine))
    throw new Error('Choose a default search engine from the list.');
  return persist(next);
}
/** Import the old renderer choice once; an existing file or AI/user update wins. */
export function migrateFavoritesLayout(layout: unknown) {
  const patch = validatePreferences({ favoritesLayout: layout } as Partial<BrowserPreferences>);
  const current = getBrowserPreferences();
  return cachedPreferences?.favoritesLayoutConfigured ? current : updateBrowserPreferences(patch);
}
export function showBrowserPreferences(
  _owner: BrowserWindow,
  section?: 'archive' | 'sync' | 'import' | 'passwords' | 'spaces' | 'hooks' | 'appearance' | 'shortcuts' | 'performance' | 'routing' | 'ai' | 'extensions' | 'storage' | 'devices'
      | 'updates',
  personalDataScope?: string,
  personalDataAction?: 'add'
) {
  openPage?.(section, personalDataScope, personalDataAction);
}
export function registerPreferences(
  opener?: (
    section?:
      | 'ai'
      | 'archive'
      | 'sync'
      | 'import'
      | 'passwords'
      | 'spaces'
      | 'hooks' | 'appearance' | 'shortcuts' | 'performance' | 'routing' | 'ai' | 'extensions' | 'storage' | 'devices'
      | 'updates',
    personalDataScope?: string,
    personalDataAction?: 'add'
  ) => void,
  isTrusted: (contents: WebContents) => boolean = () => false,
  isSettings: (contents: WebContents) => boolean = () => false
) {
  openPage = opener;
  aiSettingsWindow = isSettings;
  trustedPreferenceWindow = isTrusted;
  const ownerOf = (event: IpcMainInvokeEvent) => {
    const owner = BrowserWindow.fromWebContents(event.sender);
    if (
      !owner ||
      event.senderFrame !== event.sender.mainFrame ||
      !isTrusted(event.sender)
    )
      throw new Error('Untrusted request.');
    return owner;
  };
  ipcMain.handle('managed-workspace', async (event, action: import('../browser/kudiumWorkspace').WorkspaceAction) => {
    ownerOf(event);
    if (isPrivateSession(event.sender.session)) throw new Error('Open Storage in a regular window.');
    if (action === 'open') {
      workspaceFolder(null,'Files');
      sharedFolder();
      const error = await shell.openPath((await workspaceInfo()).path);
      if (error) throw new Error(error);
    } else if (action === 'clear') {
      const { clearWorkspaceDownloads } = await import('./downloads');
      ownerOf(event);
      await clearWorkspaceDownloads();
    } else if (typeof action === 'object') changeWorkspaceOptions(action);
    else if (action !== 'get' && action !== 'measure') throw new Error('Invalid workspace action.');
    if (action === 'measure') {
      const { workspaceGroupNames } = await import('./siteDeveloperLibrary');
      ownerOf(event);
      return workspaceInfo(true, workspaceGroupNames());
    }
    return workspaceInfo();
  });
  ipcMain.handle('ai-open-preferences', (event) => {
    ownerOf(event);
    openPage?.('ai');
  });
  ipcMain.handle('browser-native-appearance', (event, appearance: unknown) => {
    ownerOf(event);
    if (
      appearance !== 'system' &&
      appearance !== 'light' &&
      appearance !== 'dark'
    )
      throw new Error('Unknown appearance.');
    nativeTheme.themeSource = appearance;
  });
  ipcMain.handle(
    'browser-preferences',
    (
      event,
      action: string,
      patch?: Partial<BrowserPreferences> & {
        personalDataScope?: string;
        personalDataAction?: 'add';
        section?:
          | 'archive'
          | 'sync'
          | 'import'
          | 'passwords'
          | 'spaces'
          | 'hooks' | 'appearance' | 'shortcuts' | 'performance' | 'routing' | 'ai' | 'extensions' | 'storage' | 'devices'
          | 'updates';
      }
    ) => {
      const owner = ownerOf(event);
      if (action === 'migrate-favorites-layout') return migrateFavoritesLayout(patch?.favoritesLayout);
      if (action === 'open')
        showBrowserPreferences(
          owner,
          patch?.section === 'archive' ||
            patch?.section === 'sync' ||
            patch?.section === 'import' ||
            patch?.section === 'passwords' ||
            patch?.section === 'spaces' ||
            patch?.section === 'hooks' || patch?.section === 'updates' || ['appearance', 'shortcuts', 'performance', 'routing', 'ai', 'extensions', 'storage', 'devices'].includes(patch?.section || '')
            ? patch?.section
            : undefined,
          typeof patch?.personalDataScope === 'string' && patch.personalDataScope.length <= 256 ? patch.personalDataScope : undefined,
          patch?.personalDataAction === 'add' ? 'add' : undefined
        );
      if (action === 'update') {
        const result = updateBrowserPreferences(patch!);
        return Promise.all(
          [...browsers]
            .filter((contents) => !contents.isDestroyed())
            .map(waitForBrowserNetwork)
        ).then(() => result);
      }
      if (!['get', 'open'].includes(action))
        throw new Error('Unknown preference action');
      return getBrowserPreferences();
    }
  );
  ipcMain.handle(
    'browser-preference-action',
    async (event, action: PreferenceAction, profileId?: string, storage?: StorageClearRequest | StorageSiteRequest | { refresh?: boolean } | { proxy: ProxyPreference }) => {
      const owner = ownerOf(event);
      const requestBinding = watchIPCRequest(event, isTrusted);
      try {
        if (action === 'storage-list' || action === 'storage-clear' || action === 'storage-site') {
          const available = getExtensionProfiles().filter(profile => profile.session.isPersistent() && !profile.owner.isDestroyed());
          const unique = available.filter((profile, index) => available.findIndex(item => item.session === profile.session) === index);
          if (typeof profileId !== 'string' || !profileId || (profileId !== 'all' && !available.some(profile => profile.id === profileId))) throw new Error('Choose an available browser profile.');
          const selected = profileId === 'all' ? unique : available.filter(profile => profile.id === profileId);
          const capture = (profile: typeof unique[number]) => {
            const targetSession = profile.session, targetOwner = profile.owner;
            const context = workspaceStorageContext(profile.session);
            const stamp = JSON.stringify({ id: profile.id, revision: profile.revision, groups: context.groups });
            const assert = () => {
              requestBinding.assert();
              const current = getExtensionProfile(profile.id);
              if (current !== profile || current.session !== targetSession || current.owner !== targetOwner || targetOwner.isDestroyed() || stamp !== JSON.stringify({ id: profile.id, revision: profile.revision, groups: workspaceStorageContext(targetSession).groups })) throw new Error('This profile or its groups changed. Refresh storage and try again.');
            };
            return { context, stamp, assert };
          };
          if (action === 'storage-site') {
            if (
              profileId === 'all' || !storage || !('origin' in storage) ||
              !('reviewId' in storage) || typeof storage.reviewId !== 'string' ||
              typeof storage.origin !== 'string' || websiteOrigin(storage.origin) !== storage.origin
            ) throw new Error('Invalid storage detail request.');
            const profile = selected[0];
            const { assert } = capture(profile);
            assert();
            const site = await measureStorageSite(profile.session, storage.reviewId, storage.origin);
            assert();
            return { kind: 'storage-site', site };
          }
          if (action === 'storage-list') {
            if (storage && ('kind' in storage || 'origin' in storage || 'proxy' in storage || (storage.refresh !== undefined && typeof storage.refresh !== 'boolean'))) throw new Error('Invalid storage request.');
            const report: StorageReport = { kind: 'storage-report', profiles: [], notices: [] };
            const targets = selected.slice(0, 50);
            if (selected.length > 50) report.notices.push('Showing the first 50 profiles. Choose a profile to inspect it individually.');
            let index = 0;
            const deadline = Date.now() + 30000;
            const validations: (() => void)[] = [];
            const read = async () => {
              while (index < targets.length && Date.now() < deadline) {
                const profile = targets[index++];
                try {
                  const { context, stamp, assert } = capture(profile);
                  validations.push(assert);
                  report.profiles.push(await measureStorage(profile.session, { id: profile.id, name: profile.name, groups: context.groups.map(group => group.name), origins: context.origins }, stamp, assert, !!(storage && 'refresh' in storage && storage.refresh)));
                } catch { requestBinding.assert(); report.notices.push(`Storage for ${profile.name} is unavailable. Unlock any groups sharing this profile and try again.`); }
              }
            };
            await Promise.all(Array.from({ length: Math.min(2, targets.length) }, read));
            requestBinding.assert();
            validations.forEach(assert => assert());
            if (index < targets.length) report.notices.push('Some profiles were not measured within the time limit. Choose a profile to inspect it individually.');
            return report;
          }
          if (profileId === 'all' || !storage || !('kind' in storage) || !['cache', 'data'].includes(storage.kind) || typeof storage.reviewId !== 'string' || storage.reviewId.length > 100 || (storage.origin !== undefined && websiteOrigin(storage.origin) !== storage.origin)) throw new Error('Invalid storage clear request.');
          const profile = selected[0];
          const { context, assert } = capture(profile);
          const review = storageReview(profile.session, storage.reviewId);
          if (storage.origin && !review.sites.some(site => site.origin === storage.origin)) throw new Error('This website is no longer in the reviewed storage list. Refresh it.');
          if (storageMutations.has(profile.session)) throw new Error('Storage is already being cleared.');
          storageMutations.add(profile.session);
          try {
            const answer = await showBrowserDialog(owner, {
              message: `Clear ${storage.kind === 'cache' ? 'cached files' : 'site data'} for ${storage.origin || profile.name}?`,
              detail: `${storage.kind === 'data' ? 'Removes website cookies, saved site data and cached files. This may sign you out and remove offline data. Related addresses that share cookies may also be signed out.' : 'Removes cached website files, including offline caches. Your cookies and logins will be kept.'}\n\nAffected groups: ${context.groups.map(group => group.name).join(', ') || profile.name}. Shared browser storage is cleared once. Saved passwords, project files and extension storage are kept.`,
              buttons: ['Cancel', 'Clear'], defaultId: 0, cancelId: 0,
            });
            assert();
            storageReview(profile.session, storage.reviewId);
            if (answer.response !== 1) return { kind: 'storage-cleared', cleared: false };
            try {
              await profile.session.clearData({ dataTypes: storage.kind === 'cache' ? ['cache'] : ['cache', 'cookies', 'localStorage', 'indexedDB', 'serviceWorkers', 'fileSystems', 'backgroundFetch', 'webSQL'], ...(storage.origin ? { origins: [storage.origin] } : { excludeOrigins: installedExtensionOrigins() }), originMatchingMode: 'origin-in-all-contexts' });
            } finally { invalidateStorage(profile.session); }
            requestBinding.assert();
            return { kind: 'storage-cleared', cleared: true };
          } finally { storageMutations.delete(profile.session); }
        }
        if (action === 'protection-status') return browserProtection().status();
        if (action === 'update-protection') return browserProtection().update();
        if (
          action === 'shortcut-capture-start' ||
          action === 'shortcut-capture-end'
        ) {
          owner.webContents.setIgnoreMenuShortcuts(
            action === 'shortcut-capture-start'
          );
          return null;
        }
        if (action === 'enable-open-at-login') {
          if (
            !app.isPackaged ||
            !['darwin', 'win32'].includes(process.platform)
          )
            throw new Error(
              'Login setup is available in the installed browser.'
            );
          app.setLoginItemSettings({ openAtLogin: true });
          return {
            kind: 'diagnostic',
            text: app.getLoginItemSettings().openAtLogin
              ? 'Kudium Browser will open when you sign in.'
              : 'Confirm Kudium Browser in your system Login Items settings.',
          };
        }
        if (action === 'reveal-app-for-dock') {
          if (process.platform !== 'darwin' || !app.isPackaged)
            throw new Error(
              'Dock setup is available in the installed Mac browser.'
            );
          shell.showItemInFolder(path.resolve(process.execPath, '../../..'));
          return {
            kind: 'diagnostic',
            text: 'Drag Kudium Browser from Finder to your Dock to keep it there.',
          };
        }
        if (action === 'set-default-browser') {
          if (process.platform === 'darwin' && app.isPackaged) {
            // Refresh only the running bundle after a move or update. This
            // optional system tool may be absent, so always try Electron too.
            await new Promise<void>((resolve) => {
              execFile(
                '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister',
                ['-f', path.resolve(process.execPath, '../../..')],
                { timeout: 2000 },
                () => resolve()
              );
            });
            requestBinding.assert();
          }
          const success = ['http', 'https']
            .map((protocol) => app.setAsDefaultProtocolClient(protocol))
            .every(Boolean);
          return {
            kind: 'diagnostic',
            text: success
              ? 'Default browser registration requested. Your operating system may ask you to confirm.'
              : 'Open your operating system Default Apps settings and choose Kudium Browser.',
          };
        }
        if (
          [
            'network-test',
            'network-log-start',
            'network-log-stop',
            'storage-info',
            'performance-info',
          ].includes(action)
        ) {
          return advancedDiagnostic(
            action,
            profileId ? getExtensionProfile(profileId)?.session : undefined,
            owner
          );
        }
        if (action === 'connection-check')
          return await checkConnection(
            validateProxy(storage && 'proxy' in storage ? storage.proxy : undefined)
          );
        if (action === 'sync-status')
          return cloudSyncStatus(
            getBrowserPreferences().cloudSync,
            process.platform
          );
        if (action === 'info')
          return {
            platform: process.platform,
            systemSetupAvailable: app.isPackaged,
            openAtLogin: ['darwin', 'win32'].includes(process.platform)
              ? app.getLoginItemSettings().openAtLogin
              : false,
            defaultBrowser: ['http', 'https'].every((protocol) =>
              app.isDefaultProtocolClient(protocol)
            ),
            extensionCatalog: extensionCatalog(),
            profiles: getExtensionProfiles().map((profile) => ({
              id: profile.id,
              name: profile.name,
              extensions: profile.session.extensions.getAllExtensions().length,
              persistent: profile.session.isPersistent(),
              storageId: getExtensionProfiles().find(item => item.session === profile.session)?.id,
              groups: (() => { try { return workspaceStorageContext(profile.session).groups.map(group => group.name); } catch { return []; } })(),
            })),
            languages: session.defaultSession.availableSpellCheckerLanguages,
            versions: {
              kudiumbrowser: app.isPackaged ? app.getVersion() : projectVersion,
              engine: process.versions.electron,
              chromium: process.versions.chrome,
            },
          };
        const preferences = getBrowserPreferences();
        if (action === 'choose-download-directory') {
          const result = await dialog.showOpenDialog(owner, {
            properties: ['openDirectory', 'createDirectory'],
            defaultPath:
              preferences.downloadDirectory || app.getPath('downloads'),
          });
          ownerOf(event);
          requestBinding.assert();
          if (result.canceled) return getBrowserPreferences();
          const directory = result.filePaths[0];
          if (typeof directory !== 'string' || !path.isAbsolute(directory))
            throw new Error('Choose an available download directory.');
          return persist({
            ...getBrowserPreferences(),
            downloadDirectory: directory,
          });
        }
        if (action === 'open-download-directory') {
          await shell.openPath(
            preferences.downloadDirectory || app.getPath('downloads')
          );
          return null;
        }
        if (action === 'reveal-config') {
          persist(preferences);
          shell.showItemInFolder(filename());
          return null;
        }
        if (action === 'reset') {
          const answer = await showBrowserDialog(owner, {
            message: 'Reset browser preferences?',
            detail: 'Apps, cookies and extensions will be kept.',
            buttons: ['Cancel', 'Reset preferences'],
            defaultId: 0,
            cancelId: 0,
          });
          ownerOf(event);
          requestBinding.assert();
          return answer.response === 1
            ? persist({
                ...defaultPreferences,
                cloudSync: defaultSyncSettings(process.platform),
              })
            : getBrowserPreferences();
        }
        const profile =
          profileId === 'all' && ['store', 'extensions', 'bitwarden'].includes(action)
            ? getExtensionProfiles()[0]
            : profileId && getExtensionProfile(profileId);
        if (!profile) throw new Error('Choose an available browser profile.');
        const targetSession = profile.session;
        const targetOwner = profile.owner;
        if (action === 'extensions') {
          setActiveExtensionProfile(profile.owner, profile.id);
          Menu.buildFromTemplate(extensionMenu(profile.owner)).popup({
            window: owner,
          });
          return null;
        }
        if (action === 'store' || action === 'bitwarden') {
          profile.owner.webContents.send('browser-tab-request', {
            action: 'store',
            profileId: profileId === 'all' ? 'all' : profile.id,
            ...(action === 'bitwarden' ? { url: BITWARDEN_EXTENSION.url } : {}),
          });
          profile.owner.show();
          return null;
        }
        if (action === 'devtools') {
          const contents = [...browsers].find(
            (item) => !item.isDestroyed() && item.session === profile.session
          );
          if (!contents) throw new Error('Open a page in this profile first.');
          contents.openDevTools({ mode: 'detach' });
          return null;
        }
        if (action === 'clear-cache' || action === 'clear-data') {
          const answer = await showBrowserDialog(owner, {
            message:
              action === 'clear-data'
                ? `Clear cookies and site data for ${profile.name}?`
                : `Clear cached files for ${profile.name}?`,
            detail:
              action === 'clear-data'
                ? 'This signs you out of this profile. Extension storage is kept.'
                : 'Your logins will be kept.',
            buttons: ['Cancel', 'Clear'],
            defaultId: 0,
            cancelId: 0,
          });
          ownerOf(event);
          requestBinding.assert();
          const available = getExtensionProfile(profile.id);
          if (
            !available ||
            available.session !== targetSession ||
            available.owner !== targetOwner
          )
            throw new Error('This browser profile is no longer available.');
          if (answer.response === 1) {
            if (action === 'clear-cache') await profile.session.clearCache();
            else await clearSessionSiteData(profile.session);
          }
          return null;
        }
        throw new Error('Unknown preference action');
      } finally {
        requestBinding.dispose();
      }
    }
  );
}

configureExtensionToolbar({
  getOrder: () => getBrowserPreferences().extensionToolbarOrder,
  saveOrder: (extensionToolbarOrder) => {
    updateBrowserPreferences({ extensionToolbarOrder });
  },
});
