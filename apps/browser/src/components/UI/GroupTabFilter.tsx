import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { createSearchMatcher } from '../../utils/spaceGroupSearch';
import { ColumnFilter } from './ColumnFilter';

export function GroupTabFilter<T>({ title, kind = 'tabs', actions, items, searchableText, reveal, onAdd, children }: {
  kind?: 'tabs' | 'favorites' | 'quick tabs' | 'unread tabs';
  title: string;
  actions?: ReactNode;
  items: T[];
  searchableText: (item: T) => string;
  reveal: boolean;
  onAdd?: () => void;
  children: (visible: T[], filtering: boolean) => ReactNode;
}) {
  const [query, setQuery] = useState('');
  const results = useRef<HTMLDivElement>(null);
  // Show in group must be able to focus a row even when the filter excluded it.
  useEffect(() => { if (reveal) setQuery(''); }, [reveal]);
  const filtering = !reveal && !!query.trim();
  const matches = filtering ? createSearchMatcher(query) : undefined;
  const visible = matches ? items.filter(item => matches(searchableText(item))) : items;
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <div className="group-view-title">
        <ColumnFilter
          kind={kind}
          title={title}
          inputRef={input}
          query={query}
          update={value => {
            setQuery(value);
            if (results.current) results.current.scrollTop = 0;
          }}
          onKeyDown={event => {
            if (event.key !== 'ArrowDown' && !(event.key === 'Enter' && filtering)) return;
            const first = results.current?.querySelector<HTMLElement>('.sidebar-group-tab-select, [data-favorite-key]');
            if (event.key === 'ArrowDown') first?.focus();
            else first?.click();
            event.preventDefault();
            event.stopPropagation();
          }}
        />
        {(onAdd || actions) && <div className="group-view-actions">
          {onAdd && <button type="button" className="chrome-icon-button group-view-add"
            title={kind === 'quick tabs' ? 'New quick tab' : 'Add tab in this group'}
            aria-label={kind === 'quick tabs' ? 'New quick tab' : `Add tab in ${title}`}
            onClick={() => { setQuery(''); onAdd(); }}>
            <Plus size={16} aria-hidden="true" />
          </button>}
          {kind === 'quick tabs' && filtering ? null : actions}
        </div>}
      </div>
      <div className="group-tab-results" ref={results} onKeyDown={event => {
        if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey ||
          event.nativeEvent.isComposing || event.defaultPrevented ||
          (event.target as HTMLElement).closest('input, textarea, [contenteditable]')) return;
        event.preventDefault();
        event.stopPropagation();
        input.current?.select();
      }}>
        {visible.length || !filtering ? children(visible, filtering) : (
          <div className="group-view-empty" role="status">No matching {kind}</div>
        )}
      </div>
    </>
  );
}
