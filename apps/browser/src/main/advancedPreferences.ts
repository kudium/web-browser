/* eslint-disable no-restricted-syntax, no-await-in-loop */
import {
  app,
  WebContents,
  webContents,
  Session,
  session,
  BrowserWindow,
  dialog,
} from 'electron';
import fs from 'fs';
import { notePopupPolicy } from './popupOpener';
import path from 'path';
import { getDomain } from 'tldts';
import {
  AdvancedPreferences,
  ProxyPreference,
  defaultAdvanced,
  dnsProviders,
  effectiveProxy,
  effectiveWebRTC,
  siteRule,
} from '../browser/advancedPreferences';
import { extensionPrivacy } from './extensionPrivacy';
import { browserUserAgent, websiteUserAgent } from './browserIdentity';
import { browserProtection, applyProtectionStyles } from './browserProtection';
import { getSiteSettings } from './siteSettings';
import { attachExtensionFiltering } from './extensionFiltering';
import { addRequestRule } from './requestRules';
import { secureResponse } from './secureNavigation';
import { addRequestHeaderRule } from './requestHeaderRules';
import { clearSessionSiteData } from './siteData';
import { flushHistory, hasPendingHistory, setHistoryQuitting } from './history';

const profiles = new Map<Session, string>();
extensionPrivacy.subscribe(() => {
  for (const contents of webContents.getAllWebContents()) {
    const preferences = configurations.get(contents.session);
    if (!contents.isDestroyed() && preferences) contents.setWebRTCIPHandlingPolicy?.((extensionPrivacy.override(contents.session, 'webRTCIPHandlingPolicy') as AdvancedPreferences['webrtc']) || effectiveWebRTC(preferences, profiles.get(contents.session) || ''));
  }
});
const configurations = new WeakMap<Session, AdvancedPreferences>();
const pending = new WeakMap<Session, Promise<void>>();
const proxyKeys = new WeakMap<Session, string>();
const attached = new WeakSet<Session>();
const registered = new WeakSet<WebContents>();
const originalIdentities = new WeakMap<Session, string>();
const originalLanguages = new WeakMap<Session, string>();
const networkErrors = new WeakMap<Session, string>();
let dnsKey = '';
let current = defaultAdvanced;
export function configureDNS(preferences: AdvancedPreferences) {
  current = preferences;
  let servers: string[] = [];
  if (preferences.dnsProvider === 'custom') servers = [preferences.dnsEndpoint];
  else if (preferences.dnsProvider !== 'system')
    servers = [dnsProviders[preferences.dnsProvider]];
  const key = JSON.stringify([preferences.dnsMode, servers]);
  if (key !== dnsKey) {
    app.configureHostResolver?.({
      secureDnsMode: preferences.dnsMode,
      secureDnsServers: servers,
      enableBuiltInResolver: true,
    });
    dnsKey = key;
  }
}
export function contentPreferences(
  preferences: AdvancedPreferences,
  url: string
) {
  const rule = siteRule(preferences, url);
  return {
    javascript: rule?.javascript ?? preferences.javascript,
    images: rule?.images ?? preferences.images,
    autoplayPolicy:
      rule?.autoplay ?? preferences.autoplay
        ? ('no-user-gesture-required' as const)
        : ('document-user-activation-required' as const),
  };
}
function origin(url: string) {
  try {
    return new URL(url).origin;
  } catch {
    return '';
  }
}
export function thirdParty(requestURL: string, topURL: string): boolean {
  try {
    const request = new URL(requestURL);
    const page = new URL(topURL);
    const requestSite =
      getDomain(request.hostname, { allowPrivateDomains: true }) ||
      request.hostname;
    const pageSite =
      getDomain(page.hostname, { allowPrivateDomains: true }) || page.hostname;
    return request.protocol !== page.protocol || requestSite !== pageSite;
  } catch {
    return false;
  }
}
const basicTrackers = [
  'doubleclick.net',
  'google-analytics.com',
  'googlesyndication.com',
  'connect.facebook.net',
  'analytics.tiktok.com',
];
export function blockedTracker(url: string) {
  try {
    const host = new URL(url).hostname;
    return basicTrackers.some(
      (domain) => host === domain || host.endsWith(`.${domain}`)
    );
  } catch {
    return false;
  }
}
function pageURL(details: {
  webContentsId?: number;
  url: string;
  resourceType: string;
  referrer?: string;
}) {
  if (details.resourceType === 'mainFrame') return details.url;
  return (
    webContents.fromId?.(details.webContentsId ?? -1)?.getURL() ||
    details.referrer ||
    ''
  );
}
function cookieBlocked(
  preferences: AdvancedPreferences,
  url: string,
  page: string
) {
  if (preferences.cookieExceptions.includes(origin(page))) return false;
  return (
    preferences.cookies === 'block-all-http' ||
    (preferences.cookies === 'block-third-party-http' && thirdParty(url, page))
  );
}
function identity(
  preferences: AdvancedPreferences,
  profile: string,
  page: string,
  fallback: string,
  destination = page
) {
  return (
    siteRule(preferences, page)?.userAgent ||
    preferences.profileUserAgents[profile] ||
    preferences.userAgent ||
    websiteUserAgent(fallback, destination)
  );
}
export function applyAdvancedContents(
  contents: WebContents,
  preferences: AdvancedPreferences,
  profile = '',
  initialURL?: string
) {
  if (contents.isDestroyed()) return;
  applySessionNetwork(contents.session, preferences, profile, contents, initialURL);
}

// A service worker may start before any document exists in its profile.
export async function prepareWorkerNetwork(target: Session, preferences: AdvancedPreferences, profile: string) {
  applySessionNetwork(target, preferences, profile);
  await waitForBrowserNetwork({ session: target });
}

function applySessionNetwork(target: Session, preferences: AdvancedPreferences, profile: string, contents?: WebContents, initialURL?: string) {
  profiles.set(target, profile || profiles.get(target) || '');
  configurations.set(target, preferences);
  if (contents) applyProtectionStyles(contents, profile || profiles.get(target) || '', preferences.adBlocking, preferences.trackingExceptions);
  if (!originalIdentities.has(target))
    originalIdentities.set(
      target,
      browserUserAgent(contents?.getUserAgent?.() || app.userAgentFallback || '')
    );
  if (!originalLanguages.has(target))
    originalLanguages.set(
      target,
      app.getPreferredSystemLanguages?.().join(',') || 'en-US,en'
    );
  const fallback = originalIdentities.get(target)!;
  const profileId = profiles.get(target)!;
  target.setUserAgent?.(
    preferences.profileUserAgents[profileId] ||
      preferences.userAgent ||
      fallback,
    preferences.acceptLanguages || originalLanguages.get(target)
  );
  if (contents) {
    contents.setUserAgent?.(identity(preferences, profileId, initialURL || contents.getURL(), fallback));
    contents.setWebRTCIPHandlingPolicy?.((extensionPrivacy.override(target, 'webRTCIPHandlingPolicy') as AdvancedPreferences['webrtc']) || effectiveWebRTC(preferences, profileId));
    contents.setBackgroundThrottling?.(preferences.energySaver);
    const initialRule = siteRule(preferences, contents.getURL());
    if (initialRule) contents.setZoomFactor(initialRule.zoom);
  }
  const proxy = effectiveProxy(preferences, profileId);
  const proxyKey = JSON.stringify(proxy);
  if (proxyKeys.get(target) !== proxyKey && target.setProxy) {
    proxyKeys.set(target, proxyKey);
    const previous = pending.get(target) || Promise.resolve();
    const operation = previous
      .catch(() => {})
      .then(async () => {
        await target.setProxy({
          mode: proxy.mode,
          proxyRules: proxy.rules,
          pacScript: proxy.pacURL,
          proxyBypassRules: proxy.bypass,
        });
        await target.closeAllConnections();
        networkErrors.delete(target);
        return undefined;
      })
      .catch((error) => {
        networkErrors.set(target, String(error));
        proxyKeys.delete(target);
      });
    pending.set(target, operation);
  }
  if (contents && !registered.has(contents)) {
    registered.add(contents);
    const updateIdentity = (url: string) => {
      const settings = configurations.get(target)!;
      const next = identity(settings, profiles.get(target)!, url, fallback);
      if (next !== contents.getUserAgent()) contents.setUserAgent(next);
    };
    contents.on('did-start-navigation', (_event, url, inPlace, mainFrame) => {
      if (mainFrame && !inPlace) updateIdentity(url);
    });
    // setUserAgent can synchronously reload a pending navigation. Calling it
    // from did-redirect-navigation crashes Chromium as it handles the redirect.
    // The request rule below handles each hop. Sync the tab once loading ends.
    contents.on('did-stop-loading', () => {
      if (!contents.isDestroyed() && !contents.isLoading()) updateIdentity(contents.getURL());
    });
    contents.on('did-navigate', () => {
      const settings = configurations.get(target)!;
      const saved = siteRule(settings, contents.getURL());
      if (saved) contents.setZoomFactor(saved.zoom);
    });
  }
  if (!attached.has(target) && target.webRequest) {
    attached.add(target);
    addRequestRule(target, (details) => {
      const settings = configurations.get(target)!;
      const page = pageURL(details);
      const rule = siteRule(settings, page);
      const block =
        ((rule?.javascript ?? settings.javascript) === false &&
          details.resourceType === 'script') ||
        ((rule?.images ?? settings.images) === false &&
          details.resourceType === 'image');
      return block || Boolean(settings.adBlocking &&
        !settings.trackingExceptions.includes(origin(page)) &&
        getSiteSettings(profiles.get(target) || '', origin(page)).adBlocking !== false &&
        browserProtection().block(details.url,page,details.resourceType,details.webContentsId ?? -1));
    });
    attachExtensionFiltering(target);
    addRequestHeaderRule(target, (details, headers) => {
      const settings = configurations.get(target)!;
      const page = pageURL(details);
      Object.keys(headers).forEach((name) => {
        if (
          name.toLowerCase() === 'cookie' &&
          cookieBlocked(settings, details.url, page)
        )
          delete headers[name];
        if (
          name.toLowerCase() === 'referer' &&
          settings.referrer !== 'default'
        ) {
          if (settings.referrer === 'none') delete headers[name];
          else {
            try {
              headers[name] = `${new URL(headers[name]).origin}/`;
            } catch {
              delete headers[name];
            }
          }
        }
      });
      // Keep site overrides scoped to the owning page. Resolve the built-in
      // exception per destination, including redirects and embedded sign-in.
      headers['User-Agent'] = identity(
        settings,
        profiles.get(target)!,
        page,
        fallback,
        details.url
      );
      if (settings.acceptLanguages)
        headers['Accept-Language'] = settings.acceptLanguages;
    });
    target.webRequest.onHeadersReceived(
      { urls: ['http://*/*', 'https://*/*'] },
      (details, callback) => {
        if (details.resourceType === 'mainFrame')
          secureResponse(target, details.webContentsId);
        const headers = { ...details.responseHeaders };
        if (details.resourceType === 'mainFrame')
          notePopupPolicy(details.webContents, details.url, details.statusCode, headers);
        const settings = configurations.get(target)!;
        const rule = siteRule(settings, pageURL(details));
        if (
          details.resourceType === 'mainFrame' ||
          details.resourceType === 'subFrame'
        ) {
          const policies = [];
          if (!(rule?.javascript ?? settings.javascript))
            policies.push("script-src 'none'");
          if (!(rule?.images ?? settings.images))
            policies.push("img-src 'none'");
          if (policies.length) {
            const name =
              Object.keys(headers).find(
                (key) => key.toLowerCase() === 'content-security-policy'
              ) || 'Content-Security-Policy';
            headers[name] = [...(headers[name] || []), policies.join('; ')];
          }
        }
        if (
          cookieBlocked(
            configurations.get(target)!,
            details.url,
            pageURL(details)
          )
        )
          Object.keys(headers).forEach((name) => {
            if (name.toLowerCase() === 'set-cookie') delete headers[name];
          });
        callback({ responseHeaders: headers });
      }
    );
  }
}
export async function waitForBrowserNetwork(contents: Pick<WebContents, 'session'>) {
  await pending.get(contents.session);
  const error = networkErrors.get(contents.session);
  if (error) throw new Error(`Proxy configuration failed: ${error}`);
}
export function registerAdvancedLifecycle() {
  let quitting = false;
  let ready = false;
  app.on('before-quit', (event) => {
    if (quitting) {
      if (!ready) event.preventDefault();
      return;
    }
    if (!current.clearOnExit && !hasPendingHistory()) return;
    event.preventDefault();
    quitting = true;
    setHistoryQuitting(true);
    const targets = new Set(current.clearOnExit ? profiles.keys() : []);
    const directory = path.join(app.getPath('sessionData'), 'Partitions');
    try {
      (current.clearOnExit ? fs.readdirSync(directory) : [])
        .filter((name) => name.startsWith('kudiumbrowser-'))
        .forEach((name) =>
          targets.add(session.fromPartition(`persist:${name}`))
        );
    } catch {
      /* No persistent profiles yet. */
    }
    Promise.allSettled([
      flushHistory(),
      ...[...targets].map((target) => clearSessionSiteData(target)),
    ])
      .then((results) => {
        const failed = results.find((result) => result.status === 'rejected');
        if (failed?.status === 'rejected') throw failed.reason;
        ready = true;
        app.quit();
        return undefined;
      })
      .catch((error) => {
        quitting = false;
        setHistoryQuitting(false);
        dialog.showErrorBox(
          'Could not finish quitting',
          `Kudium Browser has stayed open. Retry quitting after resolving the storage error.\n${String(
            error
          )}`
        );
      });
  });
}
const CONNECTION_CHECK = 'https://browser.kudium.com/cdn-cgi/trace';
let connectionChecks: Promise<unknown> = Promise.resolve();
/**
 * Finds the public IP address websites see through a proxy. It uses a separate
 * in-memory session, so it can test unsaved settings and sends no cookies.
 */
export function checkConnection(proxy: ProxyPreference) {
  const check = connectionChecks.then(async () => {
    const target = session.fromPartition('kudium-connection-check', {
      cache: false,
    });
    try {
      await target.setProxy({
        mode: proxy.mode,
        proxyRules: proxy.rules,
        pacScript: proxy.pacURL,
        proxyBypassRules: proxy.bypass,
      });
      await target.closeAllConnections();
      const response = await target.fetch(CONNECTION_CHECK, {
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      const details = (await response.text()).slice(0, 4096);
      const ip = details.match(/^ip=([\da-f.:]{2,45})$/im)?.[1];
      if (!response.ok || !ip) throw new Error('Unexpected response');
      const country = details.match(/^loc=([A-Z]{2})$/m)?.[1];
      return { kind: 'connection' as const, ip, country };
    } catch (error) {
      const reason = String(error);
      if (/PROXY|SOCKS|TUNNEL|PAC_|INVALID_AUTH/.test(reason))
        throw new Error(
          'Couldn’t connect through this proxy. Check the address, and that the proxy is running and doesn’t need a sign-in.'
        );
      throw new Error(
        /Timeout|TIMED_OUT/i.test(reason)
          ? 'The connection took too long. Try again.'
          : 'Couldn’t check this connection. Check your internet connection and try again.'
      );
    }
  });
  connectionChecks = check.catch(() => {});
  return check;
}
export async function advancedDiagnostic(
  action: string,
  target: Session | undefined,
  owner: BrowserWindow
) {
  if (action === 'performance-info')
    return {
      kind: 'diagnostic',
      text: JSON.stringify(
        {
          gpu: app.getGPUFeatureStatus(),
          processes: app.getAppMetrics().map((item) => ({
            type: item.type,
            cpu: item.cpu.percentCPUUsage,
            memoryKB: item.memory.workingSetSize,
          })),
        },
        null,
        2
      ),
    };
  if (!target) throw new Error('Choose an available browser session.');
  if (action === 'network-test') {
    const started = Date.now();
    await pending.get(target);
    if (networkErrors.has(target)) throw new Error(networkErrors.get(target));
    const resolvedProxy = await target.resolveProxy('https://example.com');
    const response = await target.fetch('https://example.com', {
      signal: AbortSignal.timeout(15000),
    });
    await response.body?.cancel();
    return {
      kind: 'diagnostic',
      text: JSON.stringify(
        {
          status: response.status,
          elapsedMs: Date.now() - started,
          effectiveProxy: resolvedProxy,
          dnsMode: current.dnsMode,
          dnsProvider: current.dnsProvider,
          note: 'Tests an HTTPS request through this session. PAC decisions can differ by destination; DNS settings do not prove which resolver handled this request.',
        },
        null,
        2
      ),
    };
  }
  if (action === 'network-log-start') {
    if (target.netLog.currentlyLogging)
      throw new Error('This session is already logging.');
    const result = await dialog.showSaveDialog(owner, {
      defaultPath: path.join(
        app.getPath('downloads'),
        'kudiumbrowser-network.json'
      ),
      filters: [{ name: 'JSON network log', extensions: ['json'] }],
      title: 'Save network log (contains visited URLs)',
    });
    if (!result.canceled && result.filePath)
      await target.netLog.startLogging(result.filePath, {
        captureMode: 'default',
      });
    return {
      kind: 'diagnostic',
      text: result.canceled
        ? 'Cancelled.'
        : 'Logging started. Reproduce the issue, then stop logging.',
    };
  }
  if (action === 'network-log-stop') {
    await target.netLog.stopLogging();
    return { kind: 'diagnostic', text: 'Network log saved.' };
  }
  if (action === 'storage-info')
    return {
      kind: 'diagnostic',
      text: JSON.stringify(
        {
          httpCacheBytes: await target.getCacheSize(),
          cookies: (await target.cookies.get({})).length,
          note: 'Cookie count and HTTP cache usage. Local storage and IndexedDB size are not included.',
        },
        null,
        2
      ),
    };
  throw new Error('Unknown diagnostic');
}
