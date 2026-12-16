import { useEffect, useRef, type CSSProperties } from 'react';
import { Dialog } from '@radix-ui/themes';
import { AppIcon } from './AppIcon/AppIcon';
import type { BrowserState, IApp } from '../../types';
import type { TabThumbnail as Thumbnail } from '../../browser/tabThumbnails';
import { TabThumbnail } from './TabThumbnail';

/** One row up to five, then two even rows; fewer columns only when space runs out. */
export function switcherColumns(count: number, width: number) {
  const card = width <= 600 ? 158 : 190;
  const even = count <= 5 ? count : Math.ceil(count / 2);
  return Math.max(1, Math.min(even, Math.floor((width - 52) / card)));
}

export function TabSwitcher({
  tabs,
  selectedId = undefined,
  thumbnails,
  states,
  onSelect,
  onHighlight,
  onCancel,
}: {
  tabs: IApp[];
  selectedId: string | undefined;
  thumbnails: Record<string, Thumbnail>;
  states: Record<string, BrowserState>;
  onSelect: (tab: IApp) => void;
  onHighlight: (id: string) => void;
  onCancel: () => void;
}) {
  const selected = useRef<HTMLButtonElement>(null);
  const columns = switcherColumns(tabs.length, window.innerWidth);
  useEffect(() => {
    selected.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [selectedId]);
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <Dialog.Content
        className="tab-switcher-dialog"
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          const index = tabs.findIndex((item) => item.id === selectedId);
          if (event.key === 'Enter') {
            event.preventDefault();
            if (tabs[index]) onSelect(tabs[index]);
            return;
          }
          const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key];
          if (!step) return;
          event.preventDefault();
          const next = tabs[index + step];
          if (next) onHighlight(next.id);
        }}
      >
        <Dialog.Title className="visually-hidden">Recent tabs</Dialog.Title>
        <Dialog.Description className="visually-hidden">
          Press Control and Tab to move forward, or Control, Shift and Tab to
          move backward. Release Control to open the selected tab. Escape
          cancels.
        </Dialog.Description>
        <div className="tab-switcher-grid" style={{ '--switcher-columns': columns } as CSSProperties}>
          {tabs.map((tab) => {
            const active = tab.id === selectedId;
            return (
              <button
                key={tab.id}
                type="button"
                tabIndex={-1}
                ref={active ? selected : undefined}
                className="tab-switcher-card"
                aria-label={[tab.name || tab.url, tab.sessionName].filter(Boolean).join(', ')}
                aria-current={active ? 'true' : undefined}
                // A resting pointer must not steal the keyboard's choice.
                onPointerMove={(event) => {
                  if (event.movementX || event.movementY) onHighlight(tab.id);
                }}
                onClick={() => onSelect(tab)}
              >
                <span className="tab-switcher-preview">
                  <TabThumbnail tab={tab} url={states[tab.id]?.url || tab.url} thumbnail={thumbnails[tab.id]} />
                </span>
                <span className="tab-switcher-label">
                  <AppIcon icon={tab.icon} title={tab.name} url={tab.url} />
                  <span className="tab-switcher-title">{tab.name || tab.url}</span>
                  <span className="tab-switcher-group">{tab.sessionName}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}
