import { useRef, useSyncExternalStore } from 'react';
import { History } from 'lucide-react';
import type { IApp } from '../../types';
import type { TabThumbnail as Thumbnail } from '../../browser/tabThumbnails';
import { TabThumbnail } from './TabThumbnail';
import { EmptyState } from './EmptyState';

export interface RecentTabsSource {
  read: (groupId?: string) => IApp[];
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => number;
  selectedId?: string;
  thumbnails?: Record<string, Thumbnail>;
  onSelect: (id: string) => void;
  onContextMenu?: (id: string) => void;
}
const noSubscription = () => () => {};

/** Subscribe to the existing MRU store only while the panel is visible. */
export function RecentTabsPanel({
  source,
  active,
  groupId,
}: {
  source: RecentTabsSource;
  active: boolean;
  groupId?: string;
}) {
  useSyncExternalStore(
    active ? source.subscribe : noSubscription,
    source.getSnapshot,
  );
  const retained = useRef<IApp[]>([]);
  if (active) retained.current = source.read(groupId);
  const tabs = retained.current;
  return (
    <div className="recent-tabs-panel" hidden={!active}>
      {tabs.length ? (
        <div className="recent-tabs-list" aria-label="Recently visited tabs">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className="recent-tabs-row"
              aria-current={tab.id === source.selectedId ? 'page' : undefined}
              title={tab.url}
              onClick={() => source.onSelect(tab.id)}
              onContextMenu={(event) => {
                if (!source.onContextMenu) return;
                event.preventDefault();
                event.stopPropagation();
                source.onContextMenu(tab.id);
              }}
              onKeyDown={(event) => {
                if (
                  source.onContextMenu &&
                  (event.key === 'ContextMenu' ||
                    (event.shiftKey && event.key === 'F10'))
                ) {
                  event.preventDefault();
                  event.stopPropagation();
                  source.onContextMenu(tab.id);
                }
              }}
            >
              <TabThumbnail
                tab={tab}
                url={tab.url}
                thumbnail={source.thumbnails?.[tab.id]}
              />
              <span className="recent-tabs-copy">
                <span>{tab.customName || tab.name || tab.url}</span>
                <small>{tab.sessionName || tab.url}</small>
              </span>
              {tab.id === source.selectedId && (
                <span
                  className="recent-tabs-current"
                  aria-label="Current tab"
                />
              )}
            </button>
          ))}
        </div>
      ) : (
        <EmptyState
          icon={<History size={24} />}
          title="No recent tabs"
          description="Visited tabs will appear here."
        />
      )}
    </div>
  );
}
