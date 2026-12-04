import { useEffect, useRef } from 'react';
import { Dialog } from '@radix-ui/themes';
import { AppIcon } from './AppIcon/AppIcon';
import type { BrowserState, IApp } from '../../types';
import type { TabThumbnail as Thumbnail } from '../../browser/tabThumbnails';
import { TabThumbnail } from './TabThumbnail';

export function TabSwitcher({
  tabs,
  selectedId = undefined,
  thumbnails,
  states,
  onSelect,
  onCancel,
}: {
  tabs: IApp[];
  selectedId: string | undefined;
  thumbnails: Record<string, Thumbnail>;
  states: Record<string, BrowserState>;
  onSelect: (tab: IApp) => void;
  onCancel: () => void;
}) {
  const selected = useRef<HTMLButtonElement>(null);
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
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          selected.current?.scrollIntoView?.({
            block: 'nearest',
            inline: 'nearest',
          });
        }}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            const tab = tabs.find((item) => item.id === selectedId);
            if (tab) onSelect(tab);
          }
        }}
      >
        <Dialog.Title className="visually-hidden">Nav history</Dialog.Title>
        <Dialog.Description className="visually-hidden">
          Press Control and Tab to move forward, or Control, Shift and Tab to
          move backward. Release Control to open the selected tab. Escape
          cancels.
        </Dialog.Description>
        <div className="tab-switcher-strip">
          {tabs.map((tab) => {
            const active = tab.id === selectedId;
            return (
              <button
                key={tab.id}
                type="button"
                ref={active ? selected : undefined}
                className="tab-switcher-card"
                aria-label={tab.name || tab.url}
                aria-current={active ? 'true' : undefined}
                onClick={() => onSelect(tab)}
              >
                <div className="tab-switcher-preview">
                  <TabThumbnail tab={tab} url={states[tab.id]?.url || tab.url} thumbnail={thumbnails[tab.id]} />
                  {tab.sessionName && (
                    <span className="tab-switcher-group">
                      {tab.sessionName}
                    </span>
                  )}
                </div>
                <span className="tab-switcher-label">
                  <AppIcon icon={tab.icon} title={tab.name} url={tab.url} />
                  <span>{tab.name || tab.url}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}
