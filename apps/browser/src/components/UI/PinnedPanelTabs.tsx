import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pin, X } from 'lucide-react';
import { ChromeIconButton } from './ChromeIconButton';
import { NativeContextMenu } from './NativeContextMenu';

export const PANEL_PINS_KEY = 'kudium-sidebar-panel-pins';
export function readPanelPins(): string[] {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem(PANEL_PINS_KEY) || '[]',
    );
    return Array.isArray(value)
      ? [
          ...new Set(
            value.filter((id): id is string => typeof id === 'string' && !!id),
          ),
        ]
      : [];
  } catch {
    return [];
  }
}
export function usePanelPins() {
  const [ids, setIds] = useState(readPanelPins);
  const keyboardFocus = useRef<string | null>(null);
  useEffect(() => {
    const sync = () => {
      const next = readPanelPins();
      setIds((current) =>
        current.length === next.length &&
        current.every((key, index) => key === next[index])
          ? current
          : next,
      );
    };
    const storageChanged = (event: StorageEvent) => {
      if (event.key === PANEL_PINS_KEY || event.key === null) sync();
    };
    window.addEventListener('storage', storageChanged);
    window.addEventListener('kudium-panel-pins-changed', sync);
    return () => {
      window.removeEventListener('storage', storageChanged);
      window.removeEventListener('kudium-panel-pins-changed', sync);
    };
  }, []);
  const update = (transform: (current: string[]) => string[]) => {
    const next = transform(readPanelPins());
    try {
      localStorage.setItem(PANEL_PINS_KEY, JSON.stringify(next));
    } catch {
      /* Optional preference. */
    }
    setIds(next);
    window.dispatchEvent(new Event('kudium-panel-pins-changed'));
  };
  return {
    ids,
    keyboardFocus,
    toggle: (key: string) =>
      update((current) =>
        current.includes(key)
          ? current.filter((id) => id !== key)
          : [key, ...current],
      ),
    move: (key: string, neighbor: string) =>
      update((current) => {
        const next = [...current],
          from = next.indexOf(key),
          to = next.indexOf(neighbor);
        if (from >= 0 && to >= 0)
          [next[from], next[to]] = [next[to], next[from]];
        return next;
      }),
  };
}
export type PanelTab = { id: string; key: string; title: string };
export function PinnedPanelTabs({
  choices,
  selected,
  pins,
  onSelect,
  opened,
  onClose,
}: {
  choices: PanelTab[];
  opened?: readonly string[];
  onClose?: (id: string) => void;
  selected: string;
  pins: ReturnType<typeof usePanelPins>;
  onSelect: (id: string) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const previousPins = useRef(pins.ids);
  const visible = pins.ids.flatMap((key) => {
    const choice = choices.find((item) => item.key === key);
    return choice ? [choice] : [];
  });
  if (opened)
    for (const id of opened) {
      const choice = choices.find((item) => item.id === id);
      if (choice && !pins.ids.includes(choice.key)) visible.push(choice);
    }
  const sequence = JSON.stringify(visible.map((item) => item.id));
  const selectedIndex = visible.findIndex((item) => item.id === selected);
  const track = useRef<HTMLDivElement>(null);
  const shared = !!opened;
  const [overflow, setOverflow] = useState(false);
  const left = useRef<HTMLButtonElement>(null);
  const right = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const row = strip.current;
    const list = track.current;
    if (!row || !list) return;
    const update = () => {
      const end = list.scrollWidth - list.clientWidth;
      list.toggleAttribute('data-before', list.scrollLeft > 1);
      list.toggleAttribute('data-after', end - list.scrollLeft > 1);
      if (left.current) left.current.disabled = list.scrollLeft <= 1;
      if (right.current) right.current.disabled = end - list.scrollLeft <= 1;
    };
    const resize = () => {
      if (!row.clientWidth) return;
      setOverflow(list.scrollWidth > row.clientWidth + 1);
      list
        .querySelector('[data-selected]')
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      update();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(row);
    observer.observe(list);
    list.addEventListener('scroll', update, { passive: true });
    resize();
    return () => {
      observer.disconnect();
      list.removeEventListener('scroll', update);
    };
  }, [shared, sequence]);
  const scroll = (direction: number) => {
    const list = track.current;
    if (list)
      list.scrollBy({ left: direction * Math.max(88, list.clientWidth - 48) });
  };
  useLayoutEffect(() => {
    const newest = pins.ids[0];
    const addedFirst = newest && !previousPins.current.includes(newest);
    previousPins.current = pins.ids;
    if (pins.keyboardFocus.current) {
      strip.current
        ?.querySelectorAll<HTMLButtonElement>('[data-panel-id]')
        .forEach((button) => {
          if (button.dataset.panelId === pins.keyboardFocus.current)
            button.focus();
        });
      pins.keyboardFocus.current = null;
    }
    strip.current
      ?.querySelector(addedFirst ? '[data-panel-id]' : '[aria-current="page"]')
      ?.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selected, pins.ids, pins.keyboardFocus, sequence]);
  if (!visible.length) return null;
  const tabs = visible.map((choice, index) => {
    const pinned = pins.ids.includes(choice.key);
    const canClose = opened?.includes(choice.id) && onClose;
    const action = canClose ? 'Close' : 'Unpin';
    return (
      <NativeContextMenu.Root
        key={choice.key}
        menu={() => (
          <NativeContextMenu.Content>
            <NativeContextMenu.Item onSelect={() => pins.toggle(choice.key)}>
              {pinned ? 'Unpin' : 'Pin'} {choice.title}
            </NativeContextMenu.Item>
            {pinned && (
              <NativeContextMenu.Item
                disabled={index === 0}
                onSelect={() => pins.move(choice.key, visible[index - 1].key)}
              >
                Move left
              </NativeContextMenu.Item>
            )}
            {pinned && (
              <NativeContextMenu.Item
                disabled={!pins.ids.includes(visible[index + 1]?.key)}
                onSelect={() => pins.move(choice.key, visible[index + 1].key)}
              >
                Move right
              </NativeContextMenu.Item>
            )}
            {canClose && (
              <NativeContextMenu.Item onSelect={() => onClose(choice.id)}>
                Close {choice.title}
              </NativeContextMenu.Item>
            )}
          </NativeContextMenu.Content>
        )}
      >
        <div
          className="pinned-panel-tab"
          data-selected={selected === choice.id || undefined}
        >
          <button
            className="pinned-panel-tab-select"
            type="button"
            data-panel-id={choice.id}
            title={choice.title}
            aria-current={selected === choice.id ? 'page' : undefined}
            tabIndex={index === Math.max(0, selectedIndex) ? 0 : -1}
            onPointerDown={(event) => {
              // Switch already-open pages on press. Keep touch scrolling,
              // secondary clicks and unopened shortcuts on their usual path.
              if (
                opened?.includes(choice.id) &&
                event.pointerType === 'mouse' &&
                event.button === 0 &&
                !event.ctrlKey &&
                !event.metaKey &&
                choice.id !== selected
              )
                onSelect(choice.id);
            }}
            onClick={() => {
              if (!opened || choice.id !== selected) onSelect(choice.id);
            }}
            onKeyDown={(event) => {
              if (
                !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(
                  event.key,
                ) ||
                event.shiftKey ||
                event.metaKey ||
                event.ctrlKey ||
                event.altKey
              )
                return;
              event.preventDefault();
              const next =
                event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? visible.length - 1
                    : (index +
                        (event.key === 'ArrowRight' ? 1 : -1) +
                        visible.length) %
                      visible.length;
              const button =
                strip.current?.querySelectorAll<HTMLButtonElement>(
                  '[data-panel-id]',
                )[next];
              button?.focus();
              button?.parentElement?.scrollIntoView({
                block: 'nearest',
                inline: 'nearest',
              });
              pins.keyboardFocus.current = visible[next].id;
              onSelect(visible[next].id);
            }}
          >
            <span>
              {opened && pinned && <Pin size={11} aria-hidden />}
              {choice.title}
            </span>
          </button>
          <ChromeIconButton
            icon={X}
            label={`${action} ${choice.title}`}
            title={`${action} ${choice.title}`}
            className="workspace-row-action pinned-panel-tab-close"
            onClick={(event) => {
              if (
                event.currentTarget.parentElement?.contains(
                  event.currentTarget.ownerDocument.activeElement,
                )
              ) {
                pins.keyboardFocus.current =
                  visible[index + 1]?.id || visible[index - 1]?.id || null;
              }
              if (canClose) onClose(choice.id);
              else pins.toggle(choice.key);
            }}
          />
        </div>
      </NativeContextMenu.Root>
    );
  });
  return (
    <div
      ref={strip}
      className="pinned-panel-tabs"
      role="navigation"
      aria-label={opened ? 'Panel tabs' : 'Pinned panels'}
    >
      {shared && overflow && (
        <ChromeIconButton
          ref={left}
          className="panel-tab-scroll"
          label="Scroll panel tabs left"
          icon={ChevronLeft}
          onClick={() => scroll(-1)}
        />
      )}
      {shared ? (
        <div ref={track} className="panel-tab-track">
          {tabs}
        </div>
      ) : (
        tabs
      )}
      {shared && overflow && (
        <ChromeIconButton
          ref={right}
          className="panel-tab-scroll"
          label="Scroll panel tabs right"
          icon={ChevronRight}
          onClick={() => scroll(1)}
        />
      )}
    </div>
  );
}
