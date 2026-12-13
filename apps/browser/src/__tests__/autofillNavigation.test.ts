import { EventEmitter } from 'events';
import type { WebContents } from 'electron';
import { watchAutofillNavigation } from '../main/autofillPageLifecycle';
import { installPersonalDataAutofill } from '../browser/personalDataAutofill';
import { personalDataMatching } from '../browser/personalDataMatching';

const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

it('refreshes only ready documents and main-frame routes, and removes its listeners', () => {
  const page = Object.assign(new EventEmitter(), { isDestroyed: () => false });
  const refresh = jest.fn();
  watchAutofillNavigation(page as unknown as WebContents, refresh);
  page.emit('dom-ready');
  page.emit('did-navigate-in-page', {}, 'https://example.test/subframe', false);
  page.emit('did-navigate-in-page', {}, 'https://example.test/route', true);
  expect(refresh).toHaveBeenCalledTimes(2);
  page.emit('destroyed');
  expect(page.listenerCount('dom-ready')).toBe(0);
  expect(page.listenerCount('did-navigate-in-page')).toBe(0);
  page.emit('dom-ready');
  expect(refresh).toHaveBeenCalledTimes(2);
});

it.each([
  'late startup response',
  'failed startup request',
  'route after dismissal',
  'cached page restore',
  'cached page blocked',
])(
  'restores Autofill after %s without reinstalling the preload',
  async (mode) => {
    let shadow!: ShadowRoot;
    const originalAttach = HTMLElement.prototype.attachShadow;
    const attach = jest
      .spyOn(HTMLElement.prototype, 'attachShadow')
      .mockImplementation(function (this: HTMLElement, options) {
        shadow = originalAttach.call(this, options);
        return shadow;
      });
    const clicks = new Map<EventTarget, Function>();
    const originalOn = HTMLButtonElement.prototype.addEventListener;
    const on = jest
      .spyOn(HTMLButtonElement.prototype, 'addEventListener')
      .mockImplementation(function (
        this: HTMLButtonElement,
        type,
        listener: any,
        options,
      ) {
        if (type === 'click') clicks.set(this, listener);
        originalOn.call(this, type, listener, options);
      });
    const handlers: Record<string, Function> = {};
    let resolveStartup!: (value: boolean) => void;
    let initializing = true;
    const bridge = {
      invoke: jest.fn(async (channel: string) => {
        if (channel === 'personal-data-autofill-enabled') {
          if (mode === 'cached page blocked' && !initializing) return false;
          if (mode === 'late startup response' && initializing)
            return new Promise<boolean>((resolve) => {
              resolveStartup = resolve;
            });
          return mode !== 'failed startup request' || !initializing;
        }
        if (channel === 'personal-data-autofill-focus') {
          if (mode === 'failed startup request' && initializing)
            throw new Error('Frame has not committed');
          return true;
        }
        if (channel.endsWith('records')) return [];
        return null;
      }),
      on: jest.fn((channel, callback) => {
        handlers[channel] = callback;
      }),
    };
    document.body.innerHTML = '<input type="email">';
    const field = document.querySelector('input')!;
    field.getClientRects = () => [{}] as any;
    const initialURL = location.href;
    const dispose = installPersonalDataAutofill(
      bridge,
      personalDataMatching.score,
    );
    try {
      await settle();
      field.focus();
      await settle();
      if (
        mode === 'late startup response' ||
        mode === 'failed startup request'
      ) {
        handlers['personal-data-autofill-enabled'](null, true, true);
        await settle();
        expect(shadow.host.isConnected).toBe(true);
        if (mode === 'late startup response') {
          resolveStartup(false);
          await settle();
        }
        field.blur();
        field.focus();
        await settle();
        expect(shadow.querySelector('.panel')).not.toBeNull();
      } else {
        const dismiss = shadow.querySelector(
          '[aria-label="Close Personal Data"]',
        )!;
        clicks.get(dismiss)!({ isTrusted: true });
        field.blur();
        field.focus();
        await settle();
        expect(shadow.host.isConnected).toBe(false);
        // A preference refresh on the same page must respect its dismissal.
        handlers['personal-data-autofill-enabled'](null, true, true);
        expect(shadow.host.isConnected).toBe(false);
        if (mode === 'route after dismissal') {
          history.pushState({}, '', '/autofill-route-two');
          document.body.innerHTML = '<input type="password">';
          const next = document.querySelector('input')!;
          next.getClientRects = () => [{}] as any;
          next.focus();
          handlers['personal-data-autofill-enabled'](null, true, true);
          await settle();
          expect(shadow.querySelector('.panel')).not.toBeNull();
          expect(next.value).toBe('');
        } else {
          initializing = false;
          window.dispatchEvent(new Event('pagehide'));
          window.dispatchEvent(
            new PageTransitionEvent('pageshow', { persisted: true }),
          );
          await settle();
          expect(shadow.host.isConnected).toBe(mode !== 'cached page blocked');
        }
      }
      expect(field.value).toBe('');
      expect(bridge.invoke).not.toHaveBeenCalledWith(
        'personal-data-autofill-secret',
        expect.anything(),
      );
    } finally {
      dispose();
      attach.mockRestore();
      on.mockRestore();
      history.replaceState({}, '', initialURL);
      document.body.innerHTML = '';
    }
  },
);
