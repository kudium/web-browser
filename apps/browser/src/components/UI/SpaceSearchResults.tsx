import { memo, useEffect, useRef, useState } from 'react';
import { AppIcon } from './AppIcon/AppIcon';
import type { IApp } from '../../types';
import { ShowTabInGroupButton } from './ShowTabInGroupButton';

// Rows drawn at first; scrolling or arrowing near the end adds as many again.
const PAGE = 60;

/** Memoized so a keystroke only touches rows that appear, leave or change. */
const SpaceSearchRow = memo(function SpaceSearchRow({ tab, current, enterOpens, onSelect, onContextMenu, onReveal }: {
  tab: IApp;
  current: boolean;
  enterOpens: boolean;
  onSelect: (tab: IApp) => void;
  onContextMenu: (tab: IApp) => void;
  onReveal?: (tab: IApp) => void;
}) {
  return (
    <div className="space-search-result-row" data-reveal={!!onReveal || undefined}
      data-enter={enterOpens || undefined}>
      <button
        type="button"
        className="space-search-result"
        aria-label={tab.customName || tab.name}
        aria-current={current ? 'page' : undefined}
        title={tab.url}
        onClick={() => onSelect(tab)}
        onContextMenu={(event) => {
          event.preventDefault();
          onContextMenu(tab);
        }}
        onKeyDown={(event) => {
          if (
            event.key === 'ContextMenu' ||
            (event.shiftKey && event.key === 'F10')
          ) {
            event.preventDefault();
            onContextMenu(tab);
          }
        }}
      >
        <AppIcon icon={tab.icon} title={tab.customName || tab.name} url={tab.url} />
        <span className="space-search-result-copy">
          <span>{tab.customName || tab.name}</span>
          <small title={[tab.sessionName || tab.url, tab.sessionSlug && `@${tab.sessionSlug}`].filter(Boolean).join(' · ')}>
            {tab.sessionName || tab.url}{tab.sessionSlug && ` · @${tab.sessionSlug}`}
          </small>
        </span>
      </button>
      {onReveal && <ShowTabInGroupButton title={tab.customName || tab.name}
        className="space-search-result-reveal" onReveal={() => onReveal(tab)} />}
    </div>
  );
});

export function SpaceSearchResults({
  tabs,
  selectedId,
  onSelect,
  onContextMenu,
  onReveal,
  summary = true,
  enterOpensFirst = false,
  onLeave,
  query = '',
}: {
  tabs: IApp[];
  selectedId?: string;
  onSelect: (tab: IApp) => void;
  onContextMenu: (tab: IApp) => void;
  onReveal?: (tab: IApp) => void;
  /** Off when the count is shown beside the Groups and Tabs switch. */
  summary?: boolean;
  /** Marks the row that Enter opens while the search field has focus. */
  enterOpensFirst?: boolean;
  /** Return to the search field from the list. */
  onLeave?: () => void;
  /** A new query starts again from the first rows. */
  query?: string;
}) {
  const [shown, setShown] = useState({ query, limit: PAGE });
  if (shown.query !== query) setShown({ query, limit: PAGE });
  const limit = shown.query === query ? shown.limit : PAGE;
  const more = tabs.length > limit;
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!more || !end.current) return undefined;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting))
        setShown((previous) => ({ ...previous, limit: previous.limit + PAGE }));
    }, { rootMargin: '400px' });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [more, limit]);
  return (
    // Arrow keys move between rows; the rows keep their own button behavior.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div className="space-search-results" onKeyDown={onLeave && ((event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onLeave();
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      const row = (event.target as Element).closest('.space-search-result-row');
      const next = event.key === 'ArrowDown' ? row?.nextElementSibling : row?.previousElementSibling;
      event.preventDefault();
      const button = next?.querySelector<HTMLElement>('.space-search-result');
      if (button) button.focus();
      else if (event.key === 'ArrowUp') onLeave();
    })}>
      {summary && <div className="space-search-status" role="status">
        {tabs.length
          ? `${tabs.length} matching tab${tabs.length === 1 ? '' : 's'}`
          : 'No matching tabs'}
      </div>}
      {(more ? tabs.slice(0, limit) : tabs).map((tab, index) => (
        <SpaceSearchRow key={tab.id} tab={tab} current={tab.id === selectedId}
          enterOpens={enterOpensFirst && index === 0}
          onSelect={onSelect} onContextMenu={onContextMenu} onReveal={onReveal} />
      ))}
      {more && <div ref={end} aria-hidden="true" />}
    </div>
  );
}
