import { EventEmitter } from 'events';
import type { WebContents } from 'electron';
import {
  adoptPopup,
  livePopupRelationship,
  notePopupPolicy,
  popupOpener,
  trackPopup,
} from '../main/popupOpener';

function page(url: string) {
  const events = Object.assign(new EventEmitter(), {
    opener: null as unknown,
    isDestroyed: jest.fn(() => false),
    getURL: () => url,
  });
  return { events, contents: events as unknown as WebContents };
}
const destination = 'https://login.example.test/';
function pair() {
  const source = page('https://studio.example.test/');
  const child = page(destination);
  child.events.opener = {};
  trackPopup(child.contents, source.contents);
  return { source, child };
}

it('protects both live ends from automatic discard before and after adoption', () => {
  const { source, child } = pair();
  expect(livePopupRelationship(source.contents)).toBe(true);
  adoptPopup(child.contents);
  expect(livePopupRelationship(child.contents)).toBe(true);
  expect(livePopupRelationship(source.contents)).toBe(true);
  child.events.emit('destroyed');
  expect(livePopupRelationship(source.contents)).toBe(false);
});

it('distinguishes a recreated tab, a closed source, and a missing initial opener', () => {
  const { source, child } = pair();
  adoptPopup(child.contents);
  source.events.isDestroyed.mockReturnValue(true);
  expect(popupOpener(child.contents)?.cause).toBe('source-closed');
  const restored = page(destination);
  const independent = page(destination);
  adoptPopup(independent.contents);
  expect(popupOpener(independent.contents)?.cause).toBe('kudium-independent');
  adoptPopup(restored.contents, true);
  expect(popupOpener(restored.contents)?.cause).toBe('kudium-recreated');
  const detached = page(destination);
  trackPopup(detached.contents, page('https://example.test').contents);
  expect(popupOpener(detached.contents)?.cause).toBe('absent-at-creation');
});

it.each([
  [200, 'Cross-Origin-Opener-Policy', 'same-origin', 'coop'],
  [302, 'Cross-Origin-Opener-Policy', 'same-origin', 'unknown'],
  [200, 'Cross-Origin-Opener-Policy-Report-Only', 'same-origin', 'unknown'],
  [200, 'Cross-Origin-Opener-Policy', 'unsafe-none', 'unknown'],
] as const)(
  'attributes an early split only with enforced evidence (%i %s %s)',
  (status, header, value, cause) => {
    const { source, child } = pair();
    notePopupPolicy(child.contents, destination, status, { [header]: [value] });
    child.events.opener = null;
    child.events.emit('did-navigate', {}, destination);
    adoptPopup(child.contents);
    child.events.emit('did-navigate', {}, source.contents.getURL());
    expect(popupOpener(child.contents)).toEqual({
      connected: false,
      adopted: true,
      cause,
      phase: 'before-adoption',
    });
    expect(livePopupRelationship(source.contents)).toBe(false);
  },
);
