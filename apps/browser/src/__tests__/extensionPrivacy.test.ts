/** @jest-environment node */
import { EventEmitter } from 'events';
import { ExtensionPrivacyController, validPrivacyOverrides, attachExtensionPrivacy, configureExtensionPrivacyPersistence, extensionPrivacy, type PrivacyExtension } from '../main/extensionPrivacy';

function fixture() {
  const first = { id: 'first', manifest: { permissions: ['privacy'] } } as any;
  const second = { id: 'second', manifest: { permissions: ['privacy'] } } as any;
  const denied = { id: 'denied', manifest: { permissions: [] } } as any;
  const loaded = [first, second, denied];
  const extensions = Object.assign(new EventEmitter(), { getAllExtensions: () => loaded });
  const session = { extensions } as any;
  let catalog: PrivacyExtension[] = [first, second, denied].map(extension => ({ id: extension.id, enabled: true, scope: 'all', profiles: [], excluded: [] }));
  const persist = jest.fn((id, scope, key, value) => {
    const item = catalog.find(entry => entry.id === id)!;
    item.privacy = { ...item.privacy, [scope]: { ...item.privacy?.[scope] } };
    if (value === undefined) delete item.privacy[scope][key as 'autofillAddressEnabled'];
    else item.privacy[scope][key as 'autofillAddressEnabled'] = value;
    controller.updateCatalog(catalog);
  });
  const controller = new ExtensionPrivacyController(persist);
  const notify = jest.fn();
  controller.register(session, 'group-a', notify);
  controller.updateCatalog(catalog);
  return { first, second, denied, loaded, session, catalog, controller, persist, notify };
}

it('gives the newest eligible extension precedence and restores the previous owner on clear or unload', () => {
  const f = fixture();
  const key = 'autofillAddressEnabled';
  expect(f.controller.get(f.session, f.first.id, key)).toEqual({ value: true, levelOfControl: 'controllable_by_this_extension' });
  f.controller.mutate(f.session, f.first, key, false);
  f.controller.mutate(f.session, f.second, key, true);
  expect(f.controller.get(f.session, f.first.id, key)).toEqual({ value: true, levelOfControl: 'controlled_by_other_extensions' });
  f.controller.mutate(f.session, f.first, key, false);
  expect(f.controller.effective(f.session, key)).toBe(true);
  f.controller.mutate(f.session, f.second, key);
  expect(f.controller.effective(f.session, key)).toBe(false);
  f.loaded.splice(f.loaded.indexOf(f.first), 1);
  expect(f.controller.effective(f.session, key)).toBe(true);
});

it('shares global control across loaded groups and keeps selected, excluded and disabled groups isolated', () => {
  const f = fixture();
  const other = { extensions: { getAllExtensions: () => f.loaded } } as any;
  f.controller.register(other, 'group-b', jest.fn());
  f.controller.mutate(f.session, f.first, 'passwordSavingEnabled', false);
  expect(f.controller.effective(other, 'passwordSavingEnabled')).toBe(false);
  f.catalog[0].excluded = ['group-b'];
  f.controller.updateCatalog(f.catalog);
  expect(f.controller.effective(other, 'passwordSavingEnabled')).toBe(true);
  f.catalog[0] = { ...f.catalog[0], scope: 'selected', profiles: ['group-a'], excluded: [] };
  f.controller.updateCatalog(f.catalog);
  expect(f.controller.effective(f.session, 'passwordSavingEnabled')).toBe(true);
  f.controller.mutate(f.session, f.first, 'passwordSavingEnabled', false);
  expect(f.controller.effective(f.session, 'passwordSavingEnabled')).toBe(false);
  expect(f.controller.effective(other, 'passwordSavingEnabled')).toBe(true);
  expect(() => f.controller.mutate(other, f.first, 'passwordSavingEnabled', false)).toThrow('unavailable');
  f.catalog[0].enabled = false;
  f.controller.updateCatalog(f.catalog);
  expect(f.controller.effective(f.session, 'passwordSavingEnabled')).toBe(true);
});

it('restores saved overrides on controller recreation and keeps the three services independent', () => {
  const f = fixture();
  f.controller.mutate(f.session, f.first, 'autofillCreditCardEnabled', false);
  const restored = new ExtensionPrivacyController(jest.fn());
  restored.register(f.session, 'group-a', jest.fn());
  restored.updateCatalog(JSON.parse(JSON.stringify(f.catalog)));
  expect(restored.effective(f.session, 'autofillCreditCardEnabled')).toBe(false);
  expect(restored.effective(f.session, 'autofillAddressEnabled')).toBe(true);
  expect(restored.effective(f.session, 'passwordSavingEnabled')).toBe(true);
  expect(() => restored.mutate(f.session, f.denied, 'autofillAddressEnabled', false)).toThrow('unavailable');
});

it('does not publish an override if persistence fails, and only notifies on changed cached policy', () => {
  const f = fixture();
  f.notify.mockClear();
  f.controller.updateCatalog(f.catalog);
  expect(f.notify).not.toHaveBeenCalled();
  const failed = new ExtensionPrivacyController(() => { throw new Error('disk failure'); });
  failed.register(f.session, 'group-a', f.notify);
  failed.updateCatalog(f.catalog);
  expect(() => failed.mutate(f.session, f.first, 'autofillAddressEnabled', false)).toThrow('disk failure');
  expect(failed.effective(f.session, 'autofillAddressEnabled')).toBe(true);
});

it('rejects unsafe stored settings and ignores unsupported values', () => {
  expect(validPrivacyOverrides(JSON.parse('{"__proto__":{"autofillAddressEnabled":false},"all":{"autofillAddressEnabled":false,"passwordSavingEnabled":"false","other":true}}'))).toEqual({ all: { autofillAddressEnabled: false } });
});

it('registers permission-gated APIs, validates options and emits control changes', () => {
  const f = fixture();
  const handlers = new Map<string, { callback: Function; permission: string }>();
  const sendEvent = jest.fn();
  extensionPrivacy.updateCatalog(f.catalog);
  configureExtensionPrivacyPersistence((id, profile, key, value) => {
    const item = f.catalog.find(entry => entry.id === id)!;
    item.privacy = { [profile]: { [key]: value } };
    extensionPrivacy.updateCatalog(f.catalog);
  });
  attachExtensionPrivacy({ ctx: { session: f.session, router: { apiHandler: () => (name: string, callback: Function, options: any) => handlers.set(name, { callback, ...options }), sendEvent } } }, 'group-a');
  const call = (method: string, details: unknown, extension = f.first) => handlers.get(`privacy.services.autofillAddressEnabled.${method}`)!.callback({ extension }, details);
  expect(handlers.get('privacy.services.autofillAddressEnabled.set')?.permission).toBe('privacy');
  expect(() => call('set', { value: false }, f.denied)).toThrow('permission');
  expect(() => call('set', { value: 'false' })).toThrow('options');
  expect(() => call('set', { value: false, scope: 'incognito_session_only' })).toThrow('options');
  call('set', { value: false, scope: 'regular_only' });
  expect(call('get', {})).toEqual({ value: false, levelOfControl: 'controlled_by_this_extension' });
  expect(sendEvent).toHaveBeenCalledWith('first', 'privacy.services.autofillAddressEnabled.onChange', expect.objectContaining({ value: false }));
  call('clear', {});
  expect(call('get', {}).value).toBe(true);
  extensionPrivacy.updateCatalog([]);
});

it('validates WebRTC policies, persists scoped overrides, and restores defaults',()=>{
 const f=fixture();
 expect(validPrivacyOverrides({all:{webRTCIPHandlingPolicy:'bad'}})).toEqual({});
 f.controller.mutate(f.session,f.first,'webRTCIPHandlingPolicy','disable_non_proxied_udp');
 expect(f.controller.effective(f.session,'webRTCIPHandlingPolicy')).toBe('disable_non_proxied_udp');
 f.controller.mutate(f.session,f.first,'webRTCIPHandlingPolicy');
 expect(f.controller.override(f.session,'webRTCIPHandlingPolicy')).toBeUndefined();
});
