import {
  useCallback,
  useEffect,
  useReducer,
  useRef,
  useSyncExternalStore,
} from 'react';
import { History } from 'lucide-react';
import type { IApp } from '../../types';
import type { TabThumbnail as Thumbnail } from '../../browser/tabThumbnails';
import { TabThumbnail } from './TabThumbnail';
import { EmptyState } from './EmptyState';
import { useAssistantPanelDocument } from './AssistantPanelContext';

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
  const panelDocument = useAssistantPanelDocument();
  useSyncExternalStore(
    active ? source.subscribe : noSubscription,
    source.getSnapshot,
  );
  const retained = useRef<IApp[]>([]);
  const hovered = useRef(false);
  const focused = useRef(false);
  const previousScope = useRef({ active, groupId });
  const [, refresh] = useReducer((revision: number) => revision + 1, 0);
  const releaseFocus = useCallback(() => {
    if (!focused.current) return;
    focused.current = false;
    if (!hovered.current) refresh();
  }, []);
  useEffect(() => {
    const hostWindow = panelDocument.defaultView;
    hostWindow?.addEventListener('blur', releaseFocus);
    return () => hostWindow?.removeEventListener('blur', releaseFocus);
  }, [panelDocument, releaseFocus]);
  if (active) {
    const latest = source.read(groupId);
    if (
      previousScope.current.active &&
      previousScope.current.groupId === groupId &&
      (hovered.current || focused.current)
    ) {
      // Keep targets in place, but remove unavailable tabs and use fresh metadata.
      const available = new Map(latest.map((tab) => [tab.id, tab]));
      retained.current = retained.current.flatMap((tab) => {
        const current = available.get(tab.id);
        return current ? [current] : [];
      });
    } else retained.current = latest;
  } else {
    hovered.current = false;
    focused.current = false;
  }
  previousScope.current = { active, groupId };
  const tabs = retained.current;
  return (
    <div
      className="recent-tabs-panel"
      hidden={!active}
      onMouseEnter={() => {
        hovered.current = true;
      }}
      onPointerMove={(event) => {
        if (event.pointerType === 'mouse') hovered.current = true;
      }}
      onPointerDownCapture={(event) => {
        if (event.pointerType === 'mouse') hovered.current = true;
      }}
      onMouseLeave={() => {
        hovered.current = false;
        if (!focused.current) refresh();
      }}
      onFocusCapture={() => {
        focused.current = true;
      }}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          releaseFocus();
      }}
    >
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
