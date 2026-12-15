/** One event-driven lifecycle per document, shared by renderer and native hints. */
const documents = new WeakMap<
  Document,
  {
    listeners: Set<() => void>;
    active: boolean;
    restoredFocus: boolean;
    dispose: () => void;
  }
>();

export function tooltipInteractionAllowed(target: Document) {
  if (target.documentElement.dataset.shortcutHints === 'true') return false;
  const state = documents.get(target);
  return !state || (state.active && !state.restoredFocus);
}

export function subscribeTooltipLifecycle(
  target: Document,
  dismiss: () => void,
) {
  let state = documents.get(target);
  if (!state) {
    const listeners = new Set<() => void>();
    const current = {
      listeners,
      active: true,
      restoredFocus: false,
      dispose: () => {},
    };
    const close = () => listeners.forEach((listener) => listener());
    const blur = () => {
      current.active = false;
      current.restoredFocus = true;
      close();
    };
    const focus = () => {
      current.active = true;
      current.restoredFocus = true;
      close();
    };
    const visibility = () => {
      if (target.hidden) blur();
      else focus();
    };
    const interact = () => {
      if (current.active) current.restoredFocus = false;
    };
    const pointerDown = () => {
      interact();
      close();
    };
    const keyDown = (event: KeyboardEvent) => {
      interact();
      if (event.key === 'Escape') close();
    };
    const host = target.defaultView;
    host?.addEventListener('blur', blur);
    host?.addEventListener('focus', focus);
    host?.addEventListener('pagehide', blur);
    target.addEventListener('visibilitychange', visibility);
    target.addEventListener('pointermove', interact, true);
    target.addEventListener('pointerdown', pointerDown, true);
    target.addEventListener('keydown', keyDown, true);
    target.addEventListener('scroll', close, true);
    current.dispose = () => {
      host?.removeEventListener('blur', blur);
      host?.removeEventListener('focus', focus);
      host?.removeEventListener('pagehide', blur);
      target.removeEventListener('visibilitychange', visibility);
      target.removeEventListener('pointermove', interact, true);
      target.removeEventListener('pointerdown', pointerDown, true);
      target.removeEventListener('keydown', keyDown, true);
      target.removeEventListener('scroll', close, true);
    };
    state = current;
    documents.set(target, state);
  }
  state.listeners.add(dismiss);
  const registered = state;
  return () => {
    registered.listeners.delete(dismiss);
    if (!registered.listeners.size) {
      registered.dispose();
      documents.delete(target);
    }
  };
}
