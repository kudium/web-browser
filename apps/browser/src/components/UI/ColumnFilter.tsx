import type { KeyboardEvent, RefObject } from 'react';
import { Search, X } from 'lucide-react';

export function ColumnFilter({ kind, title, query, update, inputRef, onKeyDown }: {
  kind: 'tabs' | 'groups' | 'favorites' | 'quick tabs' | 'unread tabs';
  title: string;
  query: string;
  update: (value: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const label = kind === 'tabs' ? 'Filter tabs in this group' : `Filter ${kind}`;
  return (
    <div className="group-tab-filter" title={kind === 'tabs' ? title : label}>
      <Search size={13} aria-hidden="true" />
      <span aria-hidden="true">{title}</span>
      <input
        ref={inputRef}
        aria-label={label}
        placeholder={`Filter ${kind}`}
        spellCheck={false}
        value={query}
        onChange={event => update(event.target.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return;
          if (event.key !== 'Escape') {
            onKeyDown?.(event);
            return;
          }
          if (query) update('');
          else event.currentTarget.blur();
          event.preventDefault();
          event.stopPropagation();
        }}
      />
      {query && (
        <button type="button" aria-label={kind === 'tabs' ? 'Clear tab filter' : kind === 'groups' ? 'Clear group filter' : 'Clear filter'}
          onClick={event => {
            event.currentTarget.parentElement?.querySelector('input')?.focus();
            update('');
          }}>
          <X size={13} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
