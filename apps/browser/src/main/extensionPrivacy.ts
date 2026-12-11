import type { Extension, Session } from 'electron';

export const privacyServices = ['autofillAddressEnabled', 'autofillCreditCardEnabled', 'passwordSavingEnabled'] as const;
export type PrivacyService = typeof privacyServices[number];
export type PrivacySetting = PrivacyService | 'webRTCIPHandlingPolicy';
export type PrivacyValue = boolean | import('../browser/advancedPreferences').AdvancedPreferences['webrtc'];
const privacySettings = [...privacyServices, 'webRTCIPHandlingPolicy'] as const;
const rtcPolicies = new Set(['default','default_public_interface_only','default_public_and_private_interfaces','disable_non_proxied_udp']);
export type PrivacyOverrides = Record<string, Partial<Record<PrivacySetting, PrivacyValue>>>;
export interface PrivacyExtension {
  id: string;
  enabled: boolean;
  scope: 'all' | 'selected';
  profiles: string[];
  excluded: string[];
  privacy?: PrivacyOverrides;
}

export function validPrivacyOverrides(value: unknown): PrivacyOverrides | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const result: PrivacyOverrides = {};
  for (const [scope, settings] of Object.entries(value)) {
    if (!scope || scope.length > 1000 || ['__proto__', 'constructor', 'prototype'].includes(scope) || !settings || typeof settings !== 'object' || Array.isArray(settings)) continue;
    const values: Partial<Record<PrivacySetting, PrivacyValue>> = {};
    for (const key of privacySettings) {
      const next = (settings as Record<string, unknown>)[key];
      if (key === 'webRTCIPHandlingPolicy' ? typeof next === 'string' && rtcPolicies.has(next) : typeof next === 'boolean') values[key] = next as PrivacyValue;
    }
    if (Object.keys(values).length) Object.defineProperty(result, scope, { value: values, enumerable: true, writable: true, configurable: true });
  }
  return result;
}

/** Cached extension policy. Persistence uses the existing extension catalog. */
export class ExtensionPrivacyController {
  private catalog: PrivacyExtension[] = [];
  private clients = new Map<Session, { profile: string; notify: () => void }>();
  private listeners = new Set<() => void>();
  constructor(private persist: (id: string, profile: string, key: PrivacySetting, value?: PrivacyValue) => void) {}

  updateCatalog(items: PrivacyExtension[]) {
    const next = items.map(item => ({ ...item, profiles: [...item.profiles], excluded: [...item.excluded], privacy: validPrivacyOverrides(item.privacy) }));
    if (JSON.stringify(next) === JSON.stringify(this.catalog)) return;
    this.catalog = next;
    this.changed();
  }
  register(session: Session, profile: string, notify: () => void) {
    this.clients.set(session, { profile, notify });
  }
  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  changed() {
    for (const client of this.clients.values()) client.notify();
    for (const listener of this.listeners) listener();
  }
  private permitted(item: PrivacyExtension, profile: string) {
    return item.enabled && (item.scope === 'all' ? !item.excluded.includes(profile) : item.profiles.includes(profile));
  }
  private owner(session: Session, key: PrivacySetting) {
    const profile = this.clients.get(session)?.profile;
    if (!profile) return undefined;
    // Chrome gives the most recently installed eligible extension precedence.
    return this.catalog.slice().reverse().find(item => {
      const extension = session.extensions.getAllExtensions().find(candidate => candidate.id === item.id);
      return this.permitted(item, profile) && !!extension?.manifest.permissions?.includes('privacy') &&
        item.privacy?.[item.scope === 'all' ? 'all' : profile]?.[key] !== undefined;
    });
  }
  override(session: Session, key: PrivacySetting): PrivacyValue | undefined {
    const owner = this.owner(session, key);
    const profile = this.clients.get(session)?.profile;
    return owner && profile ? owner.privacy![owner.scope === 'all' ? 'all' : profile][key] : undefined;
  }
  effective(session: Session, key: PrivacyService): boolean;
  effective(session: Session, key: 'webRTCIPHandlingPolicy'): import('../browser/advancedPreferences').AdvancedPreferences['webrtc'];
  effective(session: Session, key: PrivacySetting): PrivacyValue;
  effective(session: Session, key: PrivacySetting) {
    const owner = this.owner(session, key);
    const profile = this.clients.get(session)?.profile;
    return owner && profile ? owner.privacy![owner.scope === 'all' ? 'all' : profile][key]! : key === 'webRTCIPHandlingPolicy' ? 'default' : true;
  }
  get(session: Session, id: string, key: PrivacySetting) {
    const owner = this.owner(session, key);
    const profile = this.clients.get(session)?.profile;
    const item = this.catalog.find(candidate => candidate.id === id);
    const controllable = !!profile && !!item && this.permitted(item, profile);
    return { value: this.effective(session, key), levelOfControl: !controllable ? 'not_controllable' : !owner ? 'controllable_by_this_extension' : owner.id === id ? 'controlled_by_this_extension' : 'controlled_by_other_extensions' };
  }
  mutate(session: Session, extension: Extension | undefined, key: PrivacySetting, value?: PrivacyValue) {
    const profile = this.clients.get(session)?.profile;
    const item = this.catalog.find(candidate => candidate.id === extension?.id);
    if (!profile || !item || !this.permitted(item, profile) || !session.extensions.getAllExtensions().some(candidate => candidate.id === extension?.id && candidate.manifest.permissions?.includes('privacy')))
      throw new Error('Extension privacy control is unavailable in this group.');
    this.persist(item.id, item.scope === 'all' ? 'all' : profile, key, value);
  }
}

let persist: ConstructorParameters<typeof ExtensionPrivacyController>[0] = () => { throw new Error('Extension privacy storage is unavailable.'); };
export const extensionPrivacy = new ExtensionPrivacyController((...args) => persist(...args));
export function configureExtensionPrivacyPersistence(next: typeof persist) { persist = next; }

interface Context {
  session: Session;
  router: {
    apiHandler(): (name: string, callback: (event: { extension?: Extension }, details: unknown) => unknown, options: { permission: string }) => void;
    sendEvent(id: string, name: string, details: unknown): void;
  };
}
export function attachExtensionPrivacy(api: unknown, profile: string) {
  const { ctx } = api as { ctx: Context };
  const notify = () => {
    for (const extension of ctx.session.extensions.getAllExtensions()) {
      if (!extension.manifest.permissions?.includes('privacy')) continue;
      for (const key of privacySettings) ctx.router.sendEvent(extension.id, `privacy.${key === 'webRTCIPHandlingPolicy' ? 'network' : 'services'}.${key}.onChange`, extensionPrivacy.get(ctx.session, extension.id, key));
    }
  };
  extensionPrivacy.register(ctx.session, profile, notify);
  ctx.session.extensions.on('extension-loaded', () => extensionPrivacy.changed());
  ctx.session.extensions.on('extension-unloaded', () => extensionPrivacy.changed());
  const handle = ctx.router.apiHandler();
  for (const key of privacySettings) for (const method of ['get', 'set', 'clear']) {
    handle(`privacy.${key === 'webRTCIPHandlingPolicy' ? 'network' : 'services'}.${key}.${method}`, (event, input) => {
      const details = input as { scope?: string; incognito?: boolean; value?: unknown };
      if (!details || typeof details !== 'object' || Array.isArray(details) ||
        (details.scope !== undefined && !['regular', 'regular_only'].includes(details.scope)) ||
        (details.incognito !== undefined && details.incognito !== false) ||
        (method === 'set' && (key === 'webRTCIPHandlingPolicy' ? typeof details.value !== 'string' || !rtcPolicies.has(details.value) : typeof details.value !== 'boolean'))) throw new Error('Unsupported extension privacy setting options.');
      if (!event.extension || !ctx.session.extensions.getAllExtensions().some(extension => extension.id === event.extension!.id && extension.manifest.permissions?.includes('privacy')))
        throw new Error('The privacy permission is required.');
      if (method === 'get') return extensionPrivacy.get(ctx.session, event.extension.id, key);
      extensionPrivacy.mutate(ctx.session, event.extension, key, method === 'set' ? details.value as PrivacyValue : undefined);
      return undefined;
    }, { permission: 'privacy' });
  }
  for (const [area, key] of [['network','networkPredictionEnabled'],['websites','hyperlinkAuditingEnabled']]) {
    for (const method of ['get','set','clear']) handle(`privacy.${area}.${key}.${method}`, () => { throw new Error('This privacy setting is unavailable in the current Chromium runtime.'); }, {permission:'privacy'});
  }

}
