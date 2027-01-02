/* Panel placement is optional; unavailable storage must not interrupt work. */
import { ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PanelOverlayProvider } from './PanelDialog';
import {
  AssistantPanelDocumentContext,
  AssistantPanelVisibilityContext,
  AssistantPanelWindowContext,
} from './AssistantPanelContext';
import type { PanelDropPoint } from '../../browser/sidebarPanels';
import { installFocusModality } from '../../utils/focusModality';

const windows = new Map<string, Window>();
export function forEachPanelSurface(visit: (panel: HTMLElement) => void) {
  const selector = '[data-hook-panel-surface]:not([hidden])';
  document.querySelectorAll<HTMLElement>(selector).forEach(visit);
  for (const child of windows.values()) {
    if (!child.closed) child.document.querySelectorAll<HTMLElement>(selector).forEach(visit);
  }
}

export function isSidebarPanelFloating(panel: string) {
  const floating = windows.get(panel);
  return !!floating && !floating.closed;
}
export function focusSidebarPanel(panel: string) {
  const floating = windows.get(panel);
  if (!floating || floating.closed) return false;
  floating.focus();
  return true;
}

// Keep loaded stylesheets attached. Replacing a link, even with the same URL,
// leaves the detached window unstyled until Chromium loads it again.
function mirrorPanelAppearance(
  target: Document,
  source: Element | null,
  theme: HTMLElement,
) {
  const copies = new Map<Element, Element>();
  const syncAttribute = (
    element: Element,
    name: string,
    value: string | null,
  ) => {
    if (element.getAttribute(name) === value) return;
    if (value === null) element.removeAttribute(name);
    else element.setAttribute(name, value);
  };
  const syncAttributes = (from: Element, to: Element) => {
    for (const name of to.getAttributeNames()) {
      if (!from.hasAttribute(name)) to.removeAttribute(name);
    }
    for (const name of from.getAttributeNames()) {
      let value = from.getAttribute(name);
      if (name === 'href' && from instanceof HTMLLinkElement) value = from.href;
      if (name === 'class' && to === theme)
        value += ' assistant-floating-theme';
      syncAttribute(to, name, value);
    }
  };
  const syncSheets = () => {
    const sheets = document.head.querySelectorAll(
      'style,link[rel="stylesheet"]',
    );
    const current = new Set(sheets);
    for (const [node, copy] of copies) {
      if (!current.has(node)) {
        copy.remove();
        copies.delete(node);
      }
    }
    let previous: Element | undefined;
    for (const node of sheets) {
      let copy = copies.get(node);
      if (!copy) {
        copy = target.createElement(node.localName);
        copies.set(node, copy);
      }
      syncAttributes(node, copy);
      if (node.localName === 'style' && copy.textContent !== node.textContent)
        copy.textContent = node.textContent;
      if (
        copy.parentNode !== target.head ||
        (previous && previous.nextElementSibling !== copy)
      )
        target.head.insertBefore(
          copy,
          previous ? previous.nextSibling : target.head.firstChild,
        );
      previous = copy;
    }
  };
  const rootAttributes = [
    'data-platform',
    'data-chrome-glass',
    'data-assistant-glass',
    'style',
  ];
  const syncTheme = () => {
    for (const name of rootAttributes)
      syncAttribute(
        target.documentElement,
        name,
        document.documentElement.getAttribute(name),
      );
    if (source) syncAttributes(source, theme);
    if (!theme.classList.contains('assistant-floating-theme'))
      theme.classList.add('assistant-floating-theme');
  };
  syncSheets();
  syncTheme();
  const sheets = new MutationObserver(syncSheets);
  sheets.observe(document.head, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
  });
  const appearance = new MutationObserver(syncTheme);
  appearance.observe(document.documentElement, {
    attributeFilter: rootAttributes,
  });
  if (source) appearance.observe(source, { attributes: true });
  return () => {
    sheets.disconnect();
    appearance.disconnect();
  };
}

/** Adopt a stable portal container so editors and streams never remount. */
export function SidebarPanelHost({
  id: panel,
  title,
  active,
  visible = true,
  children,
  windowName = `kudium-sidebar-${panel}`,
  placementKey = `kudium-panel-window-${panel}`,
  onDock,
  onUndock,
  onWindowClose,
  onClose,
}: {
  id: string;
  title: string;
  active: boolean;
  visible?: boolean;
  children: ReactNode;
  windowName?: string;
  placementKey?: string;
  onDock?: () => void;
  onUndock?: () => void;
  onWindowClose?: () => void;
  onClose?: () => void;
}) {
  const dock = useRef<HTMLDivElement>(null);
  const [container] = useState(() => document.createElement('div'));
  container.dataset.hookPanel = panel;
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null);
  const [floating, setFloating] = useState(false);
  const [panelDocument, setPanelDocument] = useState(document);
  const [visited, setVisited] = useState(active);
  const shuttingDown = useRef(false);
  // A hidden page keeps its state and its own updates, but ignores its parent's
  // renders until it is shown again. The render that hides it still arrives, so
  // the page learns that it is no longer active.
  const showing = floating || (active && visible);
  const wasShowing = useRef(showing);
  const content = useRef(children);
  if (showing || wasShowing.current) content.current = children;
  wasShowing.current = showing;
  const [error, setError] = useState('');
  const cleanup = useRef<((restore?: boolean) => void) | undefined>(undefined);
  const dockBack = () => {
    cleanup.current?.();
    cleanup.current = undefined;
  };
  const undock = (point?: PanelDropPoint) => {
    if (focusSidebarPanel(panel)) return;
    let geometry = {
      width: 520,
      height: 740,
      left: window.screenX + 60,
      top: window.screenY + 60,
    };
    try {
      const saved = JSON.parse(localStorage.getItem(placementKey) || 'null');
      if (
        saved &&
        Number.isFinite(saved.width) &&
        Number.isFinite(saved.height)
      ) {
        geometry = {
          width: Math.max(320, Math.min(saved.width, window.screen.availWidth)),
          height: Math.max(
            360,
            Math.min(saved.height, window.screen.availHeight),
          ),
          left: Number.isFinite(saved.left) ? saved.left : geometry.left,
          top: Number.isFinite(saved.top) ? saved.top : geometry.top,
        };
      }
    } catch {
      /* Use a comfortable default. */
    }
    // The main process can place a dragged panel on a different display.
    const position = point
      ? `kudiumdropx=${point.x},kudiumdropy=${point.y}`
      : `left=${geometry.left},top=${geometry.top}`;
    const child = window.open(
      'about:blank',
      windowName,
      `popup,width=${geometry.width},height=${geometry.height},${position}`,
    );
    if (!child) {
      setError('Could not open the panel window. Try again.');
      return;
    }
    setError('');
    setVisited(true);
    child.document.title = `${title} — Kudium Browser`;
    const theme = child.document.createElement('div');
    child.document.body.appendChild(theme);
    const stopAppearance = mirrorPanelAppearance(
      child.document,
      dock.current?.closest('.radix-themes') ?? null,
      theme,
    );
    theme.appendChild(container);
    setPanelDocument(child.document);
    const stopFocusModality = installFocusModality(child.document);
    container.className =
      'assistant-panel-content ai-sidebar assistant-floating-panel';
    container.dataset.hookPanelSurface = panel;
    windows.set(panel, child);
    setFloating(true);
    const save = (isFloating: boolean) => {
      try {
        localStorage.setItem(
          placementKey,
          JSON.stringify({
            floating: isFloating,
            width: child.outerWidth,
            height: child.outerHeight,
            left: child.screenX,
            top: child.screenY,
          }),
        );
      } catch {
        /* Optional layout preference. */
      }
    };
    save(true);
    const timer = setInterval(() => {
      if (!child.closed) save(true);
    }, 1000);
    let finished = false;
    let close: () => void;
    cleanup.current = (restore = true) => {
      if (finished) return;
      finished = true;
      save(shuttingDown.current);
      clearInterval(timer);
      stopAppearance();
      stopFocusModality();
      windows.delete(panel);
      dock.current?.appendChild(container);
      container.className = 'assistant-panel-content';
      delete container.dataset.hookPanelSurface;
      setPanelDocument(document);
      setFloating(false);
      child.removeEventListener('beforeunload', close);
      if (!child.closed) child.close();
      if (!shuttingDown.current && restore) onDock?.();
    };
    close = () => {
      cleanup.current?.(false);
      cleanup.current = undefined;
      onWindowClose?.();
    };
    child.addEventListener('beforeunload', close);
    onUndock?.();
    child.focus();
  };
  useEffect(() => {
    container.className = 'assistant-panel-content';
    delete container.dataset.hookPanelSurface;
    dock.current?.appendChild(container);
    try {
      if (JSON.parse(localStorage.getItem(placementKey) || 'null')?.floating)
        undock();
    } catch {
      /* Optional preference. */
    }
    const stop = () => {
      shuttingDown.current = true;
      dockBack();
    };
    window.addEventListener('beforeunload', stop);
    return () => {
      window.removeEventListener('beforeunload', stop);
      shuttingDown.current = true;
      dockBack();
      container.remove();
    };
    // One stable container and lifecycle per panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (active) {
      setVisited(true);
      focusSidebarPanel(panel);
    }
  }, [active, panel]);
  return (
    <div
      className="assistant-panel-host"
      hidden={!active || floating}
      ref={dock}
    >
      {createPortal(
        <AssistantPanelDocumentContext.Provider value={panelDocument}>
          <PanelOverlayProvider container={overlay}>
            {error && <p role="alert">{error}</p>}
            {/* Placement callbacks track the current native window lifecycle. */}
            <AssistantPanelWindowContext.Provider
              value={{
                title,
                floating,
                toggle: floating ? dockBack : undock,
                close: onClose
                  ? () => {
                      if (floating) windows.get(panel)?.close();
                      else onClose();
                    }
                  : undefined,
              }}
            >
              <AssistantPanelVisibilityContext.Provider
                value={showing}
              >
                {(active || visited) && content.current}
              </AssistantPanelVisibilityContext.Provider>
            </AssistantPanelWindowContext.Provider>
            <div className="ai-overlay-layer" ref={setOverlay} />
          </PanelOverlayProvider>
        </AssistantPanelDocumentContext.Provider>,
        container,
      )}
    </div>
  );
}
