import { AppIcon } from './AppIcon/AppIcon';
import type { IApp } from '../../types';
import { LocateFixed } from 'lucide-react';

export function SpaceSearchResults({
  tabs,
  selectedId,
  onSelect,
  onContextMenu,
  onReveal,
}: {
  tabs: IApp[];
  selectedId?: string;
  onSelect: (tab: IApp) => void;
  onContextMenu: (tab: IApp) => void;
  onReveal?: (tab: IApp) => void;
}) {
  return (
    <div className="space-search-results">
      <div className="space-search-status" role="status">
        {tabs.length
          ? `${tabs.length} matching tab${tabs.length === 1 ? '' : 's'}`
          : 'No matching tabs'}
      </div>
      {tabs.map((tab) => (
        <div key={tab.id} className="space-search-result-row" data-reveal={!!onReveal || undefined}>
          <button
            type="button"
            className="space-search-result"
            aria-label={tab.customName || tab.name}
            aria-current={tab.id === selectedId ? 'page' : undefined}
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
          {onReveal && <button type="button" className="chrome-icon-button workspace-row-action space-search-result-reveal"
            aria-label={`Reveal ${tab.customName || tab.name} in group`}
            title="Show tab in group" onClick={() => onReveal(tab)}>
            <LocateFixed size={14} aria-hidden="true" />
          </button>}
        </div>
      ))}
    </div>
  );
}
