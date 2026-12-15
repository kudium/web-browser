import type { ShortcutAction } from './shortcuts';
import type { BuiltinSidebarPage } from '../utils/hooks/useSidebarPages';
import { browser } from './client';
import type { BrowserShortcut } from './contracts';

type FeatureListener = (
  action: BrowserShortcut,
  sourceDocument?: Document,
) => void;
const listeners = new Set<FeatureListener>();
/** Floating React documents share the owning workspace's action dispatcher. */
export function subscribeFeatureShortcuts(listener: FeatureListener) {
  listeners.add(listener);
  const stop = browser.onShortcut(listener);
  return () => {
    listeners.delete(listener);
    stop();
  };
}
export function dispatchFeatureShortcut(
  action: ShortcutAction,
  source: Document,
) {
  listeners.forEach((listener) => listener(action, source));
}

export const sidebarShortcutPages: Partial<
  Record<ShortcutAction, BuiltinSidebarPage>
> = {
  'ai-sidebar': 'assistant',
  'panels-sidebar': 'panels',
  'developer-sidebar': 'developer',
  'activity-sidebar': 'activity',
  'email-sidebar': 'email',
  'notes-sidebar': 'notes',
  'tasks-sidebar': 'tasks',
};

// Contextual controls own availability, pending state, popup anchors and actions.
export const contextualShortcutActions = new Set<ShortcutAction>([
  'browser-options',
  'reload-options',
  'copy-link-menu',
  'translation-options',
  'picture-in-picture',
  'address-extensions',
  'switch-group',
]);

export function triggerShortcutControl(doc: Document, action: ShortcutAction) {
  const controls = doc.querySelectorAll<HTMLButtonElement>(
    `button[data-shortcut-action="${action}"]`,
  );
  const control = [...controls].find(
    (button) =>
      button.isConnected &&
      !button.disabled &&
      button.getAttribute('aria-disabled') !== 'true' &&
      !button.closest('[hidden], [inert], [aria-hidden="true"]') &&
      button.getBoundingClientRect().width > 0 &&
      doc.defaultView?.getComputedStyle(button).visibility !== 'hidden',
  );
  control?.click();
  return !!control;
}
