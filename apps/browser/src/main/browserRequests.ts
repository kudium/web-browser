import { validDeveloperConfig } from '../browser/siteDeveloper';
import { parseEmailBrowserInbox } from '../browser/email';
import type { BrowserCommand, BrowserLayout } from '../browser/contracts';

const object = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, limit = 1024): value is string =>
  typeof value === 'string' && value.length <= limit;
const optionalText = (value: unknown) => value === undefined || text(value);

/** Validate the complete message before removing views or changing partitions. */
export function isBrowserLayout(value: unknown): value is BrowserLayout {
  if (
    !object(value) ||
    !Array.isArray(value.apps) ||
    value.apps.length > 10000 ||
    !Array.isArray(value.visible) ||
    value.visible.length > 16 ||
    !optionalText(value.focusedId) ||
    (value.ambient !== undefined && typeof value.ambient !== 'boolean') ||
    (value.geometryOnly !== undefined && typeof value.geometryOnly !== 'boolean') ||
    (value.suspended !== undefined && typeof value.suspended !== 'boolean') ||
    (value.sidebarSuspended !== undefined && typeof value.sidebarSuspended !== 'boolean') ||
    (value.sidebarHidden !== undefined && typeof value.sidebarHidden !== 'boolean') ||
    (value.sidebarOverlay !== undefined && typeof value.sidebarOverlay !== 'boolean') ||
    [value.nativeOverlayToken, value.panelOverlayToken].some(token => token !== undefined && (!Number.isSafeInteger(token) || (token as number) < 0)) ||
    (value.sidebarOverlayToken !== undefined && (!Number.isSafeInteger(value.sidebarOverlayToken) || (value.sidebarOverlayToken as number) < 0)) ||
    (value.tabSwitcher !== undefined && typeof value.tabSwitcher !== 'boolean')
  )
    return false;
  if (value.geometryOnly === true && (value.apps.length || value.focusedId !== undefined)) return false;
  const ids = new Set<string>();
  if (
    !value.apps.every((item) => {
      if (
        !object(item) ||
        !text(item.id) ||
        !item.id ||
        ids.has(item.id) ||
        !text(item.url, 65536) ||
        !text(item.name, 65536) ||
        (item.browserEmail !== undefined && !parseEmailBrowserInbox(item.browserEmail)) ||
        (item.browserEmails !== undefined && (!Array.isArray(item.browserEmails) || item.browserEmails.length > 20 || !item.browserEmails.every(parseEmailBrowserInbox))) ||
        (item.groupDisplay !== undefined &&
          !['folder', 'stack'].includes(item.groupDisplay as string)) ||
        (item.sessionMode !== undefined &&
          !['separate', 'collection'].includes(item.sessionMode as string)) ||
        (item.parentTabId !== null && !optionalText(item.parentTabId)) ||
        ![
          'sessionId',
          'openerTabId',
          'restorationId',
          'sessionProfileId',
          'protectionGroupId',
          'extensionInstallTarget',
          'spaceId',
          'folderId',
          'collectionName',
          'sessionChromeColor',
        ].every((key) => optionalText(item[key])) ||
        ![
          'sessionName',
          'customName',
          'sessionHomeURL',
          'tabDefaultURL',
          'sessionIconEmoji',
          'customIconEmoji',
        ].every((key) => item[key] === undefined || text(item[key], 65536)) ||
        !['icon', 'sessionIconImage', 'customIconImage'].every(
          (key) => item[key] === undefined || text(item[key], 1048576)
        ) ||
        !['focusColor', 'sessionFocusColor'].every(
          (key) => item[key] === undefined || (typeof item[key] === 'string' && /^#[0-9a-f]{6}$/i.test(item[key] as string))
        ) ||
        ![
          'pinned',
          'favorite',
          'tabFavorite',
          'archived',
          'sessionNameCustom',
          'sessionNameGenerated',
          'sessionChromeCollapsed',
          'sessionChromeUngrouped',
          'tabLinksCollapsed',
        ].every(
          (key) => item[key] === undefined || typeof item[key] === 'boolean'
        ) ||
        (item.position !== undefined &&
          (typeof item.position !== 'number' ||
            !Number.isFinite(item.position)))
      )
        return false;
      ids.add(item.id);
      return true;
    })
  )
    return false;
  const observed = value.observedURLTabIds;
  if (observed !== undefined && (
    !Array.isArray(observed) || observed.length > ids.size ||
    !observed.every(id => ids.has(id)) || new Set(observed).size !== observed.length
  )) return false;
  const visibleIds = new Set<string>();
  return (
    (value.focusedId === undefined || ids.has(value.focusedId as string)) &&
    value.visible.every((slot) => {
      if (
        !object(slot) ||
        !text(slot.id) ||
        (value.geometryOnly !== true && !ids.has(slot.id)) ||
        visibleIds.has(slot.id) ||
        !['x', 'y', 'width', 'height'].every(
          (key) =>
            typeof slot[key] === 'number' &&
            Number.isFinite(slot[key]) &&
            Math.abs(slot[key] as number) <= 1000000
        ) ||
        (slot.width as number) < 0 ||
        (slot.height as number) < 0
      )
        return false;
      visibleIds.add(slot.id);
      return true;
    })
  );
}
const commands = new Set<BrowserCommand['action']>([
  'extension-group-result',
  'focus-chrome',
  'back',
  'forward',
  'reload',
  'reload-ignore-cache',
  'clear-cookies-reload',
  'reload-menu',
  'allow-insecure-page',
  'stop',
  'navigate',
  'open-reference',
  'settings',
  'extensions',
  'menu',
  'page-translate',
  'page-translation-original',
  'page-translation-always',
  'page-translation-target',
  'page-devtools-panel',
  'page-devtools-right',
  'page-devtools-bottom',
  'page-devtools-window',
  'page-devtools-menu',
  'page-devtools-resize',
  'page-devtools-close',
  'page-devtools',
  'print',
  'copy-clean-link',
  'zoom-in',
  'zoom-out',
  'zoom-reset',
  'find',
  'clear-data',
  'media-play-pause',
  'media-previous',
  'media-next',
  'toggle-mute',
  'toggle-picture-in-picture',
  'toggle-ad-blocking',
  'set-permission',
  'set-background-notifications',
  'reset-permissions',
  'close-group',
  'unload-other-groups',
  'unload-space-groups',
  'unload-tab',
  'close-nested-tab',
  'close-page-tab',
  'open-site-developer',
  'toggle-site-hook',
  'run-site-hook',
  'set-site-developer',
  'ask-hook-ai',
  'clear-site-developer-logs',
  'activate-hook-notification',
  'revoke-hook-notification',
]);
export function isBrowserCommand(value: unknown): value is BrowserCommand {
  return (
    object(value) &&
    text(value.id) &&
    typeof value.action === 'string' &&
    commands.has(value.action as BrowserCommand['action']) &&
    (value.action !== 'set-background-notifications' ||
      (text(value.url) && (value.choice === 'allow' || value.choice === 'block'))) &&
    (value.action !== 'page-translation-target' || (typeof value.translationTarget === 'string' && /^[a-z]{2}$/.test(value.translationTarget))) &&
    (value.devToolsLive === undefined || typeof value.devToolsLive === 'boolean') &&
    (value.action !== 'page-devtools-resize' || (typeof value.devToolsFraction === 'number' && Number.isFinite(value.devToolsFraction) && value.devToolsFraction >= .2 && value.devToolsFraction <= .75)) &&
    (value.action !== 'extension-group-result' || (text(value.mutationId, 100) && optionalText(value.error))) &&
    (value.url === undefined || text(value.url, 65536)) &&
    (value.action !== 'set-site-developer' ||
      (validDeveloperConfig(value.developer) &&
        (value.run === undefined || typeof value.run === 'boolean') &&
        (value.reloadAfterSave === undefined || typeof value.reloadAfterSave === 'boolean'))) &&
    (!['toggle-site-hook', 'run-site-hook'].includes(value.action) ||
      (typeof value.hookId === 'string' && typeof value.url === 'string')) &&
    (value.action !== 'ask-hook-ai' || text(value.prompt, 30000)) &&
    optionalText(value.permission) &&
    (value.extensionId === undefined || text(value.extensionId, 100)) &&
    (value.grantId === undefined || text(value.grantId, 100)) &&
    (value.hookId === undefined || text(value.hookId, 100)) &&
    (!['activate-hook-notification', 'revoke-hook-notification'].includes(
      String(value.action)
    ) ||
      (typeof value.grantId === 'string' && !!value.grantId)) &&
    (value.choice === undefined ||
      ['ask', 'allow', 'block'].includes(value.choice as string))
  );
}
