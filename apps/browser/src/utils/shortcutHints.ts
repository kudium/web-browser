import { browser } from '../browser/client';
import { isGroupShortcut, matchShortcut } from '../browser/shortcuts';
import {
  contextualShortcutActions,
  sidebarShortcutPages,
  dispatchFeatureShortcut,
} from '../browser/featureShortcuts';
import { getShortcutBindings } from './hooks/useShortcutBinding';
import { shortcutHintBadgeStyles } from '../browser/shortcutHintStyles';
import type { NativeShortcutHint } from '../browser/nativeUi';

export const SHORTCUT_HOLD_DELAY = 300;
type Hint = { anchor: HTMLElement; target: HTMLElement; badge: HTMLElement };
type Controller = {
  add: (anchor: HTMLElement, label: string) => () => void;
  reset: () => void;
};
const controllers = new WeakMap<Document, Controller>();

/** One event-driven overlay per document, including retained floating panels. */
export function registerShortcutHint(anchor: HTMLElement, label: string) {
  const doc = anchor.ownerDocument;
  let controller = controllers.get(doc);
  if (!controller) {
    controller = createController(doc);
    controllers.set(doc, controller);
  }
  return controller.add(anchor, label);
}

export function resetShortcutHints(doc: Document) {
  controllers.get(doc)?.reset();
}

function createController(doc: Document): Controller {
  const win = doc.defaultView!;
  const hints = new Set<Hint>();
  const layer = doc.createElement('div');
  layer.className = 'shortcut-hints-layer';
  layer.setAttribute('aria-hidden', 'true');
  const styles = doc.createElement('style');
  styles.textContent = shortcutHintBadgeStyles;
  doc.head.appendChild(styles);
  doc.body.appendChild(layer);
  let held = false;
  let revealed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let nativeVersion = 0;
  const nativeOverlay =
    doc === document &&
    typeof window.electron?.browser?.shortcutHints === 'function';
  const mac =
    typeof window !== 'undefined' && window.electron?.platform
      ? window.electron.platform === 'darwin'
      : /Mac/.test(win.navigator.platform);

  const layout = () => {
    frame = 0;
    if (!revealed) return;
    // Read only registered controls, once per reveal or coalesced viewport change.
    const rows = [...hints]
      .map((hint) => {
        const button = hint.target;
        const rect = button.getBoundingClientRect();
        const style = win.getComputedStyle(button);
        const hit = doc.elementFromPoint?.(
          Math.max(0, Math.min(win.innerWidth - 1, rect.left + rect.width / 2)),
          Math.max(
            0,
            Math.min(win.innerHeight - 1, rect.top + rect.height / 2),
          ),
        );
        const visible =
          button.isConnected &&
          !button.closest('[hidden], [inert]') &&
          rect.width > 0 &&
          rect.height > 0 &&
          rect.bottom > 0 &&
          rect.right > 0 &&
          rect.top < win.innerHeight &&
          rect.left < win.innerWidth &&
          style.visibility !== 'hidden' &&
          style.display !== 'none' &&
          (button.matches(':disabled, [aria-disabled="true"]') ||
            !hit ||
            button.contains(hit)) &&
          !button.closest('[data-header-overflow]');
        hint.badge.hidden = !visible;
        if (!visible) {
          delete button.dataset.shortcutHintAttached;
        }
        hint.badge.dataset.dark = String(
          !!button.closest('.dark, .dark-theme') ||
            style.colorScheme === 'dark',
        );
        hint.badge.dataset.disabled = String(
          button.matches(':disabled, [aria-disabled="true"]'),
        );
        return {
          ...hint,
          rect,
          visible,
        };
      })
      .filter((hint) => hint.visible)
      .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
    const nativeHints: NativeShortcutHint[] = [];
    rows.forEach(({ badge, rect, target }) => {
      const { width, height } = badge.getBoundingClientRect();
      // Group rows share a trailing column. On the icon rail the hint takes
      // the icon's place while the modifier is held.
      const row = target.matches('.sidebar-app');
      const rail = row && rect.width < 65;
      const x = rail ? rect.left + (rect.width - width) / 2 : rect.right - width + (row ? -6 : 2);
      const left = Math.max(
        0,
        Math.min(win.innerWidth - width, x),
      );
      // Overlap the control's corner, not its icon. Never move badges into
      // disconnected lanes when neighboring headers are close together.
      const bottomCorner = rect.bottom + height - 5 <= win.innerHeight;
      const top = Math.max(
        0,
        Math.min(
          win.innerHeight - height,
          row ? rect.top + (rect.height - height) / 2 : bottomCorner ? rect.bottom - 5 : rect.top - height + 5,
        ),
      );
      if (row && !rail) target.style.setProperty('--group-hint-width', `${Math.ceil(width) + 6}px`);
      target.dataset.shortcutHintAttached = rail ? 'rail' : 'true';
      badge.style.left = `${left}px`;
      badge.style.top = `${top}px`;
      nativeHints.push({
        label: badge.textContent || '',
        x: left,
        y: top,
        width,
        height,
        dark: badge.dataset.dark === 'true',
        disabled: badge.dataset.disabled === 'true',
      });
    });
    if (nativeOverlay) {
      const version = ++nativeVersion;
      void browser
        .shortcutHints?.(nativeHints)
        .then((shown) => {
          if (revealed && version === nativeVersion)
            layer.dataset.native = String(shown);
          return undefined;
        })
        .catch(() => {});
    }
  };
  const scheduleLayout = () => {
    if (revealed && !frame) frame = win.requestAnimationFrame(layout);
  };
  const resize =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(scheduleLayout)
      : undefined;
  const mutations = new MutationObserver(scheduleLayout);
  const observeState = (target: HTMLElement) =>
    mutations.observe(target, {
      attributes: true,
      attributeFilter: [
        'disabled',
        'aria-disabled',
        'aria-expanded',
        'hidden',
        'class',
        'data-state',
      ],
    });
  const reset = () => {
    if (!held && !revealed && !timer && !frame) return;
    held = false;
    revealed = false;
    clearTimeout(timer);
    timer = undefined;
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    delete doc.documentElement.dataset.shortcutHints;
    hints.forEach(({ target }) => {
      delete target.dataset.shortcutHintAttached;
    });
    nativeVersion += 1;
    delete layer.dataset.native;
    if (nativeOverlay) void browser.shortcutHints?.([]).catch(() => {});
  };
  const begin = () => {
    if (held || doc.hidden) return;
    held = true;
    timer = setTimeout(() => {
      timer = undefined;
      if (!held || doc.hidden) return;
      revealed = true;
      doc.documentElement.dataset.shortcutHints = 'true';
      layout();
    }, SHORTCUT_HOLD_DELAY);
  };
  const keydown = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    if (mac ? event.metaKey : event.ctrlKey) begin();
    else reset();
    if (event.key === 'Escape') reset();
    if (doc !== document) {
      const action = matchShortcut(
        {
          key: event.key,
          code: event.code,
          meta: event.metaKey,
          control: event.ctrlKey,
          alt: event.altKey,
          shift: event.shiftKey,
        },
        getShortcutBindings(),
        mac,
      );
      if (
        action &&
        (sidebarShortcutPages[action] ||
          contextualShortcutActions.has(action) ||
          isGroupShortcut(action) ||
          action === 'space-search' ||
          action === 'today-todos')
      ) {
        event.preventDefault();
        if (event.repeat) return;
        dispatchFeatureShortcut(action, doc);
      }
    }
  };
  const keyup = (event: KeyboardEvent) => {
    if (
      !(mac ? event.metaKey : event.ctrlKey) ||
      event.key === (mac ? 'Meta' : 'Control')
    )
      reset();
  };
  const stopNative =
    doc === document &&
    typeof window.electron?.browser?.onShortcut === 'function'
      ? browser.onShortcut((action) => {
          if (action === 'shortcut-hints-start') begin();
          if (action === 'shortcut-hints-end') reset();
        })
      : () => {};
  doc.addEventListener('keydown', keydown, true);
  doc.addEventListener('keyup', keyup, true);
  doc.addEventListener('visibilitychange', reset);
  doc.addEventListener('focusin', reset);
  doc.addEventListener('scroll', scheduleLayout, true);
  win.addEventListener('resize', scheduleLayout);
  win.addEventListener('blur', reset);
  const dispose = () => {
    reset();
    stopNative();
    resize?.disconnect();
    mutations.disconnect();
    doc.removeEventListener('keydown', keydown, true);
    doc.removeEventListener('keyup', keyup, true);
    doc.removeEventListener('visibilitychange', reset);
    doc.removeEventListener('focusin', reset);
    doc.removeEventListener('scroll', scheduleLayout, true);
    win.removeEventListener('resize', scheduleLayout);
    win.removeEventListener('blur', reset);
    layer.remove();
    styles.remove();
    controllers.delete(doc);
  };
  return {
    reset,
    add: (anchor, label) => {
      const badge = doc.createElement('kbd');
      badge.className = 'shortcut-hint-badge';
      badge.textContent = label;
      badge.hidden = true;
      layer.appendChild(badge);
      const target =
        anchor.closest<HTMLElement>('button, [role="button"], a') ||
        anchor.parentElement!;
      const hint = { anchor, target, badge };
      badge.dataset.shortcutAction = target.dataset.shortcutAction || '';
      hints.add(hint);
      resize?.observe(target);
      observeState(target);
      scheduleLayout();
      return () => {
        hints.delete(hint);
        resize?.unobserve?.(target);
        mutations.disconnect();
        hints.forEach((hint) => observeState(hint.target));
        badge.remove();
        delete target.dataset.shortcutHintAttached;
        if (!hints.size) dispose();
        else scheduleLayout();
      };
    },
  };
}
