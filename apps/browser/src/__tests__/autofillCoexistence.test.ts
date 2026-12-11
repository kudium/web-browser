import { installPersonalDataAutofill } from '../browser/personalDataAutofill';
import { personalDataMatching } from '../browser/personalDataMatching';

const settle = async () => { for (let index = 0; index < 30; index++) await Promise.resolve(); };

it.each([
  ['email', { addresses: false, cards: true, savePasswords: true }],
  ['cc-number', { addresses: true, cards: false, savePasswords: true }],
] as const)('yields automatic %s suggestions while retaining explicit filling and live recovery', async (autocomplete, services) => {
  let shadow!: ShadowRoot;
  const clicks = new Map<EventTarget, Function>();
  const originalOn = HTMLButtonElement.prototype.addEventListener;
  const on = jest.spyOn(HTMLButtonElement.prototype, 'addEventListener').mockImplementation(function (this: HTMLButtonElement, type, listener, options) {
    if (type === 'click') clicks.set(this, listener as Function);
    originalOn.call(this, type, listener, options);
  });
  const attach = HTMLElement.prototype.attachShadow;
  const spy = jest.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(function (this: HTMLElement, options) { shadow = attach.call(this, options); return shadow; });
  document.body.innerHTML = `<form><input autocomplete="${autocomplete}" type="${autocomplete === 'email' ? 'email' : 'text'}"></form>`;
  const input = document.querySelector('input')!;
  input.getClientRects = () => [{}] as any;
  const listeners: Record<string, Function> = {};
  const invoke = jest.fn(async (channel: string) => {
    if (channel.endsWith('enabled')) return true;
    if (channel.endsWith('focus')) return { onFocus: true, ...services };
    if (channel.endsWith('records')) return [{ id: 'profile', kind: 'profile', title: 'Profile', fields: [{ name: autocomplete, value: autocomplete === 'email' ? 'user@example.test' : '4111111111111111', secret: false }] }];
    return null;
  });
  const stop = installPersonalDataAutofill({ invoke, on: (channel, callback) => { listeners[channel] = callback; } }, personalDataMatching.score);
  try {
    await settle(); input.focus(); await settle();
    expect(shadow.querySelector('.panel')).toBeNull();
    expect(invoke).not.toHaveBeenCalledWith('personal-data-autofill-records');
    clicks.get(shadow.querySelector('[aria-label="Fill from Personal Data"]')!)!({ isTrusted: true }); await settle();
    expect(shadow.querySelector('.panel')).not.toBeNull();
    clicks.get(shadow.querySelector('.saved-value')!)!({ isTrusted: true });
    expect(input.value).toBe(autocomplete === 'email' ? 'user@example.test' : '4111111111111111');
    listeners['personal-data-autofill-enabled']({}, true, true, { addresses: true, cards: true, savePasswords: true });
    input.blur(); input.focus(); await settle();
    expect(shadow.querySelector('.panel[data-autofocus]')).not.toBeNull();
    listeners['personal-data-autofill-enabled']({}, true, true, services);
    expect(shadow.querySelector('.panel')).toBeNull();
    expect(shadow.querySelector('.autofill-control')).not.toBeNull();
  } finally { stop(); on.mockRestore(); spy.mockRestore(); document.body.innerHTML = ''; }
});

it('keeps address suggestions enabled when only cards are controlled, and skips automatic login-save watching', async () => {
  let shadow!: ShadowRoot;
  const attach = HTMLElement.prototype.attachShadow;
  const spy = jest.spyOn(HTMLElement.prototype, 'attachShadow').mockImplementation(function (this: HTMLElement, options) { shadow = attach.call(this, options); return shadow; });
  document.body.innerHTML = '<form><input type="email" autocomplete="email"></form>';
  const input = document.querySelector('input')!;
  input.getClientRects = () => [{}] as any;
  const invoke = jest.fn(async (channel: string) => {
    if (channel.endsWith('enabled')) return true;
    if (channel.endsWith('focus')) return { onFocus: true, addresses: true, cards: false, savePasswords: false };
    if (channel.endsWith('records')) return [];
    return null;
  });
  const stop = installPersonalDataAutofill({ invoke, on: jest.fn() }, personalDataMatching.score);
  try {
    await settle(); input.focus(); await settle();
    expect(shadow.querySelector('.panel[data-autofocus]')).not.toBeNull();
    expect(invoke).not.toHaveBeenCalledWith('personal-data-login-pending');
  } finally { stop(); spy.mockRestore(); document.body.innerHTML = ''; }
});
