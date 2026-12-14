import { AppIcon } from './AppIcon/AppIcon';
import type { IApp } from '../../types';
import { ShowTabInGroupButton } from './ShowTabInGroupButton';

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
          {onReveal && <ShowTabInGroupButton title={tab.customName || tab.name}
            className="space-search-result-reveal" onReveal={() => onReveal(tab)} />}
        </div>
      ))}
    </div>
  );
}
