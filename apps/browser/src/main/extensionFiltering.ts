import type {
  Extension,
  Session,
  OnBeforeRequestListenerDetails,
} from 'electron';
import { grantedHosts } from './extensionPermissions';
import { extensionManifestDocument } from './sharedExtensionStorage';
import { coversHostPattern, hasRequestRules } from './extensionHostPermissions';
import { staticRuleAction, type RuleAction } from './extensionRuleActions';
import { addRequestRule, type RequestRule } from './requestRules';

const types = new Map([
  ['xhr', 'xmlhttprequest'],
  ['subFrame', 'sub_frame'],
  ['mainFrame', 'main_frame'],
  ['cspReport', 'csp_report'],
  ['webSocket', 'websocket'],
]);
type Match = { ruleId: number; rulesetId: string; action?: RuleAction };
type Decision = boolean | string;

// Only pass data to a profile-local extension document for explicitly granted
// hosts. Never infer a grant from optional permissions or a temporary activeTab.
function permitted(value: string, hosts: readonly string[]) {
  if (!/^https?:\/\//.test(value) || !URL.canParse(value)) return false;
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    url.hostname === 'chromewebstore.google.com' ||
    (url.hostname === 'chrome.google.com' &&
      url.pathname.startsWith('/webstore'))
  )
    return false;
  return hosts.some((host) =>
    coversHostPattern(host, url.protocol + '//' + url.hostname + '/*'),
  );
}

async function match(
  target: Session,
  extension: Extension,
  details: OnBeforeRequestListenerDetails,
  topUrl: string,
  active: () => boolean,
): Promise<Decision> {
  const { webContents: contents } = await extensionManifestDocument(
    target,
    extension,
  );
  const origin = 'chrome-extension://' + extension.id;
  const valid = () =>
    active() &&
    !contents.isDestroyed() &&
    contents.getURL() === origin + '/manifest.json';
  if (!valid()) return false;
  const main = details.resourceType === 'mainFrame';
  const request = {
    url: details.url,
    type: types.get(details.resourceType) ?? details.resourceType,
    initiator:
      details.initiatorOrigin || (main ? undefined : new URL(topUrl).origin),
    topUrl: new URL(topUrl).origin,
    method: details.method.toLowerCase(),
    tabId: details.webContentsId,
  };
  // testMatchOutcome has no ancestor history. Check the top page separately
  // so a site's allowAllRequests exception also covers nested frames.
  const result: { matches: Match[]; page: Match[] } =
    await contents.executeJavaScript(`(async request=>{
    const api = chrome.declarativeNetRequest;
    const test = async input=>{
      const {matchedRules} = await api.testMatchOutcome(input);
      return Promise.all(matchedRules.map(async ({rulesetId,ruleId})=>{
        const options={ruleIds:[ruleId]};
        const rules=rulesetId==='_dynamic' ? await api.getDynamicRules(options)
          : rulesetId==='_session' ? await api.getSessionRules(options) : [];
        const action=rules[0]?.action;
        return {rulesetId,ruleId,action:action?.type==='redirect' ? action.redirect : action?.type};
      }));
    };
    const matches=await test(request);
    const page=matches.length && request.type!=='main_frame'
      ? await test({url:request.topUrl,type:'main_frame',tabId:request.tabId}) : [];
    return {matches,page};
  })(${JSON.stringify(request)})`);
  if (!valid() || !result.matches.length) return false;
  const resolve = (rule: Match) =>
    rule.action ?? staticRuleAction(extension, rule.rulesetId, rule.ruleId);
  if (
    (await Promise.all(result.page.map(resolve))).includes('allowAllRequests')
  )
    return false;
  for (const rule of result.matches) {
    const action = await resolve(rule);
    if (action === 'block') return true;
    if (!main && typeof action === 'object' && action && valid()) {
      const resource = action.extensionPath;
      if (
        typeof resource !== 'string' ||
        !/^\/[a-zA-Z0-9_./-]+$/.test(resource) ||
        resource.includes('..') ||
        resource.includes('//')
      )
        continue;
      // Chromium resolves use_dynamic_url and enforces web_accessible_resources.
      const url = await contents.executeJavaScript(
        `chrome.runtime.getURL(${JSON.stringify(resource)})`,
      );
      if (!valid() || typeof url !== 'string') return false;
      const parsed = new URL(url);
      if (
        (parsed.hostname === extension.id ||
          /^[a-f0-9-]{36}$/.test(parsed.hostname)) &&
        url === 'chrome-extension://' + parsed.hostname + resource
      )
        return url;
    }
  }
  return false;
}

// Electron can leave unpacked packages with no active lists. Only initialize
// a brand-new installation. Never overwrite worker settings or restore a list
// the user disabled during an earlier session.
export async function initializeExtensionRules(
  target: Session,
  extension: Extension,
  assertCurrent: () => void,
) {
  if (
    !extension.manifest ||
    extension.manifest.background ||
    !hasRequestRules(extension)
  )
    return;
  const resources = extension.manifest.declarative_net_request?.rule_resources;
  if (!Array.isArray(resources)) return;
  const enabled = resources
    .filter((item) => item.enabled === true)
    .map((item) => item.id);
  if (!enabled.length) return;
  let timer: NodeJS.Timeout | undefined;
  let expired = false;
  try {
    await Promise.race([
      (async () => {
        const { webContents: contents } = await extensionManifestDocument(
          target,
          extension,
        );
        if (expired) return;
        assertCurrent();
        if (
          contents.isDestroyed() ||
          contents.getURL() !==
            'chrome-extension://' + extension.id + '/manifest.json'
        )
          throw new Error('Extension rules unavailable');
        await contents.executeJavaScript(`(async()=>{
          const api=chrome.declarativeNetRequest;
          if (!(await api.getEnabledRulesets()).length)
            await api.updateEnabledRulesets({enableRulesetIds:${JSON.stringify(enabled)}});
        })()`);
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Extension rules timed out')),
          5000,
        );
      }),
    ]);
  } finally {
    expired = true;
    clearTimeout(timer);
  }
}

// Electron 45 skips the extension URL loader when webRequest listeners exist.
// Compose independent registrations so a block wins over any redirect and
// unloading one extension cannot remove another's rules.
export function attachExtensionFiltering(target: Session) {
  if (!target.extensions?.on) return;
  const removals = new Map<string, () => void>();
  const attach = (extension: Extension) => {
    const { id, manifest } = extension;
    removals.get(id)?.();
    if (
      !hasRequestRules(extension) ||
      !(
        manifest.host_permissions?.length ||
        manifest.optional_host_permissions?.length
      )
    )
      return;
    let loaded = true;
    const redirects = new WeakMap<
      OnBeforeRequestListenerDetails,
      { url: string; hosts: readonly string[] }
    >();
    const filter: RequestRule = (details) => {
      const hosts = grantedHosts(target, extension);
      if (!hosts.length) return false;
      const contents = details.webContents;
      if (!contents || contents.isDestroyed() || contents.session !== target)
        return false;
      const topUrl =
        details.resourceType === 'mainFrame' ? details.url : contents.getURL();
      if (
        !permitted(topUrl, hosts) ||
        !permitted(details.url, hosts) ||
        (details.initiatorOrigin && !permitted(details.initiatorOrigin, hosts))
      )
        return false;
      let pending = true;
      let timer: NodeJS.Timeout;
      return Promise.race([
        match(
          target,
          extension,
          details,
          topUrl,
          () => loaded && pending && grantedHosts(target, extension) === hosts,
        ),
        new Promise<false>((resolve) => {
          timer = setTimeout(() => resolve(false), 500);
        }),
      ])
        .then((result) => {
          if (grantedHosts(target, extension) !== hosts) return false;
          if (typeof result === 'string')
            redirects.set(details, { url: result, hosts });
          return result === true;
        })
        .catch(() => false)
        .finally(() => {
          pending = false;
          clearTimeout(timer);
        });
    };
    filter.redirect = (details) => {
      const redirect = redirects.get(details);
      return redirect && grantedHosts(target, extension) === redirect.hosts
        ? redirect.url
        : undefined;
    };
    const detach = addRequestRule(target, filter);
    removals.set(id, () => {
      loaded = false;
      detach();
      removals.delete(id);
    });
  };
  target.extensions.on('extension-loaded', (_, extension) => attach(extension));
  target.extensions.on('extension-unloaded', (_, extension) =>
    removals.get(extension.id)?.(),
  );
  target.extensions.getAllExtensions?.().forEach(attach);
}
