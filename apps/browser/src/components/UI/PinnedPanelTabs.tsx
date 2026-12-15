import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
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
export function PinnedPanelTabs({
  choices,
  selected,
  pins,
  onSelect,
}: {
  choices: Array<{ id: string; key: string; title: string }>;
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
  const selectedIndex = visible.findIndex((item) => item.id === selected);
  useEffect(() => {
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
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selected, pins.ids, pins.keyboardFocus]);
  if (!visible.length) return null;
  return (
    <div
      ref={strip}
      className="pinned-panel-tabs"
      role="navigation"
      aria-label="Pinned panels"
    >
      {visible.map((choice, index) => (
        <NativeContextMenu.Root
          key={choice.key}
          menu={() => (
            <NativeContextMenu.Content>
              <NativeContextMenu.Item onSelect={() => pins.toggle(choice.key)}>
                Unpin {choice.title}
              </NativeContextMenu.Item>
              <NativeContextMenu.Item
                disabled={index === 0}
                onSelect={() => pins.move(choice.key, visible[index - 1].key)}
              >
                Move left
              </NativeContextMenu.Item>
              <NativeContextMenu.Item
                disabled={index === visible.length - 1}
                onSelect={() => pins.move(choice.key, visible[index + 1].key)}
              >
                Move right
              </NativeContextMenu.Item>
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
              onClick={() => onSelect(choice.id)}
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
                button?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                pins.keyboardFocus.current = visible[next].id;
                onSelect(visible[next].id);
              }}
            >
              <span>{choice.title}</span>
            </button>
            <ChromeIconButton
              icon={X}
              label={`Unpin ${choice.title}`}
              title={`Unpin ${choice.title}`}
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
                pins.toggle(choice.key);
              }}
            />
          </div>
        </NativeContextMenu.Root>
      ))}
    </div>
  );
}
