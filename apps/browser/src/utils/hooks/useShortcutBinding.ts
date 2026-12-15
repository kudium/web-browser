import { useSyncExternalStore } from 'react';
import { browser } from '../../browser/client';
import {
  defaultShortcuts,
  type ShortcutAction,
  type ShortcutBindings,
} from '../../browser/shortcuts';

let bindings: ShortcutBindings = defaultShortcuts;
const listeners = new Set<() => void>();
let stop: (() => void) | undefined;
let generation = 0;
const noSubscription = () => () => {};
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!stop) {
    const current = ++generation;
    let received = false;
    const update = (next: ShortcutBindings | undefined) => {
      if (!next) return;
      bindings = next;
      listeners.forEach((notify) => notify());
    };
    const unsubscribe =
      typeof window.electron?.browser?.onPreferences === 'function'
        ? browser.onPreferences((preferences) => {
            received = true;
            update(preferences?.shortcuts);
          })
        : () => {};
    stop = unsubscribe;
    if (typeof window.electron?.browser?.preferences === 'function') {
      void browser
        .preferences('get')
        .then((preferences) => {
          if (current === generation && !received)
            update(preferences?.shortcuts);
          return undefined;
        })
        .catch(() => {});
    }
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      stop?.();
      stop = undefined;
      generation += 1;
      bindings = defaultShortcuts;
    }
  };
}

export const getShortcutBindings = () => bindings;

/** Subscribers update only when their action's saved binding changes. */
export function useShortcutBinding(action?: ShortcutAction) {
  return useSyncExternalStore(action ? subscribe : noSubscription, () =>
    action ? bindings[action]?.[0] : undefined,
  );
}
