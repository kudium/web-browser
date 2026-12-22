import type {
  OnBeforeRequestListenerDetails,
  Session,
  WebContents,
} from 'electron';
import { BlockList, isIP } from 'net';
import { parse } from 'tldts';
import type { InsecurePages } from '../browser/advancedPreferences';
import { addRequestRule, RequestRule } from './requestRules';

/** A server that ignores HTTPS must not hold up a page that works over HTTP. */
export const SECURE_TIMEOUT = 6000;
// Offline, unknown host, changed network or unreachable proxy: HTTP fails too.
const SAME_OVER_HTTP = new Set([-21, -105, -106, -130, -137]);
const BLOCKED = -20;
const ABORTED = -3;

const privateAddresses = new BlockList();
(
  [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.168.0.0', 16],
  ] as const
).forEach(([address, prefix]) =>
  privateAddresses.addSubnet(address, prefix, 'ipv4')
);
(
  [
    ['::', 127],
    ['fc00::', 7],
    ['fe80::', 10],
  ] as const
).forEach(([address, prefix]) =>
  privateAddresses.addSubnet(address, prefix, 'ipv6')
);

/**
 * `local` pages stay as they are, `upgrade` pages may exist over HTTPS, and
 * `plain` pages are public addresses where HTTPS cannot be guessed.
 */
export function insecureAddress(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'http:') return undefined;
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  const family = isIP(host);
  if (family)
    return privateAddresses.check(host, family === 4 ? 'ipv4' : 'ipv6')
      ? 'local'
      : 'plain';
  const { isIcann, isPrivate, publicSuffix } = parse(host, {
    allowPrivateDomains: true,
  });
  if (
    (!isIcann && !isPrivate) ||
    publicSuffix === 'onion' ||
    host.endsWith('.home.arpa')
  )
    return 'local';
  return url.port ? 'plain' : 'upgrade';
}
export function secureAddress(value: string) {
  const url = new URL(value);
  url.protocol = 'https:';
  return url.href;
}

interface Attempt {
  request: number;
  /** The HTTP address to return to. */
  insecure: string;
  secure?: string;
  hosts: Set<string>;
  blocked?: boolean;
  timer?: ReturnType<typeof setTimeout>;
}
interface Page {
  navigation: number;
  mode: () => InsecurePages;
  attempt?: Attempt;
  /** The browser is returning to HTTP after a failed upgrade. */
  fallback?: Promise<void>;
  contents: WebContents;
  ask: (url: string) => void;
  refused?: { insecure: string; secure?: string };
}
const pages = new WeakMap<Session, Map<number, Page>>();
// Hosts known to need HTTP, remembered per login until the browser quits.
const httpHosts = new WeakMap<Session, Set<string>>();

function remember(target: Session, url: string) {
  const hosts = httpHosts.get(target) || new Set<string>();
  hosts.add(new URL(url).hostname);
  httpHosts.set(target, hosts);
}
function clearAttempt(page: Page) {
  clearTimeout(page.attempt?.timer);
  page.attempt = undefined;
}
async function openHTTP(page: Page, url: string, failed?: string, navigation = page.navigation) {
  const { contents } = page;
  const checkCurrent = () => {
    if (contents.isDestroyed()) throw new Error('Tab closed.');
    if (page.navigation !== navigation) throw new Error('Another page was opened.');
  };
  checkCurrent();
  // Going back must not land on the address that just failed.
  const committed = () => {
    const history = contents.navigationHistory;
    const previous = history.getActiveIndex() - 1;
    if (failed && history.getEntryAtIndex(previous)?.url === failed)
      history.removeEntryAtIndex(previous);
  };
  // The failed page's own load events would otherwise end this load early.
  if (contents.isLoading())
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => {
        contents.removeListener('did-stop-loading', settled);
        contents.removeListener('did-start-navigation', replaced);
        contents.removeListener('destroyed', closed);
        if (error) reject(error);
        else resolve();
      };
      const settled = () => finish();
      const closed = () => finish(new Error('Tab closed.'));
      const replaced = (
        _event: unknown,
        _url: string,
        inPlace: boolean,
        mainFrame: boolean
      ) => {
        if (mainFrame && !inPlace)
          finish(new Error('Another page was opened.'));
      };
      contents.on('did-stop-loading', settled);
      contents.on('did-start-navigation', replaced);
      contents.on('destroyed', closed);
    });
  // The fallback may have been superseded before setImmediate ran or
  // while we were waiting for the failed load to settle.
  checkCurrent();
  remember(contents.session, url);
  contents.once('did-navigate', committed);
  try {
    await contents.loadURL(url);
  } finally {
    if (!contents.isDestroyed())
      contents.removeListener('did-navigate', committed);
  }
}
function returnToHTTP(page: Page, { insecure, secure }: Attempt) {
  const { contents } = page;
  clearAttempt(page);
  if (page.mode() === 'ask') {
    page.refused = { insecure, secure };
    contents.stop();
    page.ask(insecure);
    return;
  }
  const navigation = page.navigation;
  const fallback = new Promise<void>((resolve) => {
    // Let Chromium finish reporting the failure before loading again.
    setImmediate(() => {
      resolve(openHTTP(page, insecure, secure, navigation));
    });
  });
  page.fallback = fallback;
  const done = () => {
    if (page.fallback === fallback) page.fallback = undefined;
  };
  fallback.then(done).catch(done);
  contents.stop();
}
/** Response headers arrived, so the server does support HTTPS. */
export function secureResponse(target: Session, contentsId?: number) {
  clearTimeout(pages.get(target)?.get(contentsId ?? -1)?.attempt?.timer);
}
/** The promise AI navigation waits on instead of reporting the first failure. */
export function insecureFallback(contents: WebContents) {
  return pages.get(contents.session)?.get(contents.id)?.fallback;
}

/** Upgrades top-level HTTP pages to HTTPS for one website tab. */
export function trackSecureNavigation(
  contents: WebContents,
  mode: () => InsecurePages,
  ask: (url: string) => void
) {
  const target = contents.session;
  const page: Page = { mode, ask, contents, navigation: 0 };
  let tracked = pages.get(target);
  if (!tracked) {
    const registered = new Map<number, Page>();
    tracked = registered;
    pages.set(target, registered);
    const find = (details: OnBeforeRequestListenerDetails) =>
      details.resourceType === 'mainFrame'
        ? registered.get(details.webContentsId ?? -1)
        : undefined;
    const rule: RequestRule = (details) => {
      const current = find(details);
      if (!current) return false;
      const { attempt } = current;
      // Anything but the upgrade itself means the server answered, or another
      // page is opening.
      if (details.url !== attempt?.secure) clearTimeout(attempt?.timer);
      if (attempt && attempt.request !== details.id) clearAttempt(current);
      const setting = current.mode();
      const kind = insecureAddress(details.url);
      // Only plain page views can be repeated without losing a submitted form.
      if (!kind || kind === 'local' || setting === 'allow') return false;
      if (details.method !== 'GET') return false;
      const host = new URL(details.url).hostname;
      if (httpHosts.get(target)?.has(host)) return false;
      // HTTPS for this host led straight back to HTTP.
      const returned = current.attempt?.hosts.has(host);
      if (kind === 'upgrade' && !returned) {
        const hosts = current.attempt?.hosts || new Set<string>();
        hosts.add(host);
        current.attempt = {
          request: details.id,
          insecure: details.url,
          secure: secureAddress(details.url),
          hosts,
        };
        return false;
      }
      if (setting === 'upgrade') {
        if (returned) remember(target, details.url);
        clearAttempt(current);
        return false;
      }
      current.attempt = {
        request: details.id,
        insecure: details.url,
        hosts: new Set(),
        blocked: true,
      };
      return true;
    };
    rule.redirect = (details) => {
      const current = find(details);
      const attempt = current?.attempt;
      if (
        !current ||
        !attempt?.secure ||
        attempt.request !== details.id ||
        attempt.insecure !== details.url
      )
        return undefined;
      attempt.timer = setTimeout(() => {
        if (current.attempt !== attempt || current.contents.isDestroyed())
          return;
        returnToHTTP(current, attempt);
      }, SECURE_TIMEOUT);
      attempt.timer.unref?.();
      return attempt.secure;
    };
    if (target.webRequest) addRequestRule(target, rule);
  }
  tracked.set(contents.id, page);

  contents.on('did-start-navigation', (_event, url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) page.navigation++;
    if (mainFrame && !inPlace && url !== page.attempt?.insecure)
      clearAttempt(page);
  });
  contents.on('did-navigate', () => clearAttempt(page));
  // Empty responses finish without opening a page.
  contents.on('did-stop-loading', () => clearTimeout(page.attempt?.timer));
  contents.once('destroyed', () => {
    clearAttempt(page);
    tracked!.delete(contents.id);
  });

  return {
    /** True when the failure belongs to an upgrade and is being handled. */
    failed(code: number, url: string) {
      const { attempt } = page;
      if (!attempt) return false;
      const { insecure, secure } = attempt;
      if (code === ABORTED) {
        clearAttempt(page);
        return false;
      }
      if (attempt.blocked) {
        clearAttempt(page);
        if (code !== BLOCKED) return false;
        page.refused = { insecure, secure };
        ask(insecure);
        return true;
      }
      if (url !== secure || code === BLOCKED || SAME_OVER_HTTP.has(code)) {
        clearAttempt(page);
        return false;
      }
      returnToHTTP(page, attempt);
      return true;
    },
    requiresValidCertificate: (url: string) => {
      try {
        return (
          !!page.attempt?.secure &&
          new URL(url).origin === new URL(page.attempt.secure).origin
        );
      } catch {
        return false;
      }
    },
    /** The user chose to open this address without encryption. */
    allow(url: string) {
      if (!insecureAddress(url)) return;
      const { refused } = page;
      page.refused = undefined;
      openHTTP(
        page,
        url,
        refused?.insecure === url ? refused.secure : undefined
      ).catch(() => {});
    },
  };
}
