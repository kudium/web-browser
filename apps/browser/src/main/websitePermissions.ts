import type { BrowserWindow, Session } from 'electron';
import { externalAppProtocol } from '../browser/websitePermissions';
import { showBrowserDialog, websitePermissionDialog } from './dialogs';
import { getBrowserPreferences } from './preferences';
import {
  getSiteSettings,
  siteOrigin,
  updateSiteSettings,
} from './siteSettings';

type RequestHandler = NonNullable<
  Parameters<Session['setPermissionRequestHandler']>[0]
>;
type CheckHandler = NonNullable<
  Parameters<Session['setPermissionCheckHandler']>[0]
>;

const silentPermissions = new Set([
  'persistent-storage',
  'storage-access',
  'top-level-storage-access',
  // Chromium still requires user activation and the document's Permissions Policy.
  // Automatic fullscreen is a separate permission and does not inherit this grant.
  'fullscreen',
  // Writing copied text cannot read the user's clipboard. Chromium retains
  // its secure-context rules; clipboard-read remains a separate permission.
  'clipboard-sanitized-write',
]);

const mediaKeys = (types?: string[]) => {
  const keys =
    types?.flatMap((type) =>
      type === 'video' ? ['camera'] : type === 'audio' ? ['microphone'] : [],
    ) || [];
  return keys.length ? [...new Set(keys)] : ['camera', 'microphone'];
};
const choiceFor = (permissions: Record<string, string>, key: string) =>
  permissions[key] ??
  (['camera', 'microphone'].includes(key) ? permissions.media : undefined);

// One-time access belongs to the current document, not another page or window.
const documentGrants = new WeakMap<object, Set<string>>();
type PendingPermission = {
  callbacks: ((allowed: boolean) => void)[];
  done: Promise<void>;
  resolve: () => void;
};
const pendingRequests = new WeakMap<object, Map<string, PendingPermission>>();
const grantKey = (profile: string, origin: string, key: string) => JSON.stringify([profile, origin, key]);
function rememberForDocument(requester: Parameters<RequestHandler>[0], profile: string, origin: string, keys: string[]) {
  let grants = documentGrants.get(requester);
  if (!grants) {
    grants = new Set();
    documentGrants.set(requester, grants);
    const clear = () => {
      documentGrants.delete(requester);
      requester.removeListener('did-start-navigation', navigating);
      requester.removeListener('destroyed', clear);
    };
    const navigating = (_event: unknown, _url: string, inPlace: boolean) => { if (!inPlace) clear(); };
    requester.on('did-start-navigation', navigating);
    requester.once('destroyed', clear);
  }
  keys.forEach((key) => grants!.add(grantKey(profile, origin, key)));
}

export function websitePermissionCheckHandler(profile: string): CheckHandler {
  return (requester, permission, requestingOrigin, details) => {
    const origin = siteOrigin(details?.securityOrigin ?? requestingOrigin);
    if (!origin || getBrowserPreferences().permissions === 'block')
      return false;
    const permissions = getSiteSettings(profile, origin).permissions;
    const allowed = (key: string) => choiceFor(permissions, key) === 'allow' ||
      (choiceFor(permissions, key) !== 'block' && !!requester && documentGrants.get(requester)?.has(grantKey(profile, origin, key)) === true);
    if (permission === 'media') {
      const keys = mediaKeys(
        details?.mediaType ? [details.mediaType] : undefined,
      );
      return keys.every(allowed);
    }
    const choice = permissions[permission];
    // Normal fullscreen, clipboard writes and storage access are silent unless blocked.
    return (
      allowed(permission) ||
      (silentPermissions.has(permission) && choice !== 'block')
    );
  };
}

/** Permission decisions belong to the requesting document, not a later page. */
export function websitePermissionHandler(
  window: BrowserWindow,
  profile: string,
): RequestHandler {
  return async (requester, permission, callback, details) => {
    if (
      requester.isDestroyed() ||
      getBrowserPreferences().permissions === 'block'
    ) {
      callback(false);
      return;
    }
    const origin = siteOrigin(
      details.requestingUrl || (details.isMainFrame ? requester.getURL() : ''),
    );
    if (!origin) {
      callback(false);
      return;
    }
    const externalURL = 'externalURL' in details ? details.externalURL : undefined;
    const protocol = permission === 'openExternal' && externalURL ? externalAppProtocol(externalURL) : undefined;
    if (permission === 'openExternal' && externalURL && !protocol) { callback(false); return; }
    const keys =
      permission === 'media'
        ? mediaKeys('mediaTypes' in details ? details.mediaTypes : undefined)
        : [protocol ? `openExternal:${protocol}` : permission];
    const permissions = getSiteSettings(profile, origin).permissions;
    if ((permission === 'openExternal' && permissions.openExternal === 'block') ||
        keys.some((key) => choiceFor(permissions, key) === 'block')) {
      callback(false);
      return;
    }
    const pendingKeys = keys.filter(
      (key) => (key === 'openExternal' || choiceFor(permissions, key) !== 'allow') &&
        !documentGrants.get(requester)?.has(grantKey(profile, origin, key)),
    );
    if (!pendingKeys.length) {
      callback(true);
      return;
    }
    if (silentPermissions.has(permission)) {
      callback(true);
      return;
    }
    // Repeated requests from the same document share one review. External
    // one-time requests must also match the exact target, not just its scheme.
    const requestKey = JSON.stringify([profile, origin, [...pendingKeys].sort(),
      permission === 'openExternal' ? externalURL || '' : '']);
    let requests = pendingRequests.get(requester);
    const existing = requests?.get(requestKey);
    if (existing) {
      if (existing.callbacks.length >= 256) { callback(false); return; }
      existing.callbacks.push(callback);
      await existing.done;
      return;
    }
    if (!requests) {
      requests = new Map();
      pendingRequests.set(requester, requests);
    }
    let resolve = () => {};
    const done = new Promise<void>((complete) => { resolve = complete; });
    const pending: PendingPermission = { callbacks: [callback], done, resolve };
    requests.set(requestKey, pending);
    let settled = false;
    const controller = new AbortController();
    let cleanup = () => {};
    const finish = (allowed: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      controller.abort();
      requests!.delete(requestKey);
      if (!requests!.size) pendingRequests.delete(requester);
      for (const answer of pending.callbacks) {
        try { answer(allowed); } catch { /* A closed native consumer must not strand other requests. */ }
      }
      pending.callbacks.length = 0;
      pending.resolve();
    };
    const closed = () => finish(false);
    // Cancel for document navigation, including subframes. In-page changes
    // retain the same document and need not discard an outstanding decision.
    const navigating = (_event: unknown, _url: string, inPlace: boolean) => {
      if (!inPlace) finish(false);
    };
    cleanup = () => {
      requester.removeListener('did-start-navigation', navigating);
      requester.removeListener('destroyed', closed);
    };
    requester.on('did-start-navigation', navigating);
    requester.once('destroyed', closed);
    try {
      const answer = await showBrowserDialog(
        window,
        { ...websitePermissionDialog(
          origin,
          pendingKeys.length === 1 ? pendingKeys[0] : permission,
        ), signal: controller.signal },
      );
      if (settled) return;
      if (
        requester.isDestroyed() ||
        getBrowserPreferences().permissions === 'block'
      ) {
        finish(false);
        return;
      }
      const latest = getSiteSettings(profile, origin);
      if ((permission === 'openExternal' && latest.permissions.openExternal === 'block') ||
          keys.some((key) => choiceFor(latest.permissions, key) === 'block')) {
        finish(false);
        return;
      }
      const unresolved = pendingKeys.filter(
        (key) => key === 'openExternal' || choiceFor(latest.permissions, key) !== 'allow',
      );
      if (!unresolved.length) {
        finish(true);
        return;
      }
      const allowed = answer.response === 1;
      if (answer.checkboxChecked === true && keys[0] !== 'openExternal') updateSiteSettings(profile, origin, {
        permissions: {
          ...latest.permissions,
          ...Object.fromEntries(
            unresolved.map((key) => [key, allowed ? 'allow' : 'block']),
          ),
        },
      });
      else if (allowed && permission !== 'openExternal') rememberForDocument(requester, profile, origin, unresolved);
      finish(allowed);
    } catch {
      finish(false);
    }
  };
}
