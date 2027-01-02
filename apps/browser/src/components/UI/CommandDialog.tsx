import { Dialog, Kbd, TextField } from '@radix-ui/themes';
import { ArrowLeft, CornerDownLeft, Search, X } from 'lucide-react';
import {
  memo,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { SuggestedSearch } from './SuggestedSearch';

const batch = 40;
interface Row {
  title: string;
  detail: string;
  icon: ReactNode;
  badge?: string;
  section?: string;
  shortcut?: string;
  suggestion?: boolean;
}

const CommandRow = memo(function CommandRow({
  row,
  query,
  selected,
}: {
  row: Row;
  query: string;
  selected: boolean;
}) {
  return (
    <>
      <span className="command-result-icon" aria-hidden="true">
        {row.icon}
      </span>
      <span className="command-result-copy">
        {row.suggestion ? (
          <SuggestedSearch text={row.title} typed={query} />
        ) : (
          <>
            <strong title={row.title}>{row.title}</strong>
            <span title={row.detail}>{row.detail}</span>
          </>
        )}
      </span>
      {row.badge && <small>{row.badge}</small>}
      <span className="command-result-key" aria-hidden="true">
        {selected &&
          (row.shortcut ? (
            <Kbd>{row.shortcut}</Kbd>
          ) : (
            <CornerDownLeft size={14} />
          ))}
      </span>
    </>
  );
});

interface Props<T> {
  title: string;
  description: string;
  heading?: ReactNode;
  closeLabel?: string;
  resultsLabel?: string;
  label: string;
  placeholder: string;
  query: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  suffix?: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  scope?: { label: string; kind: string; clear: () => void };
  onKeyDown?: (
    event: KeyboardEvent<HTMLInputElement>,
    choice: T | undefined,
    index: number,
  ) => void;
  onEscape?: () => void;
  dismiss: () => void;
  results: T[];
  row: (item: T, index: number) => Row;
  select: (item: T) => void;
  footer?: (choice: T | undefined) => ReactNode;
  hint?: string;
  empty?: ReactNode;
  error: string;
  progress?: string;
  wrap?: boolean;
  id?: string;
}

/** The caller owns its search and actions. Moving the highlight never reruns either. */
export function CommandDialog<T extends { id: string }>({
  title,
  description,
  heading,
  closeLabel = 'Close command dialog',
  resultsLabel = 'Suggestions',
  label,
  placeholder,
  query,
  inputRef,
  suffix,
  onChange,
  scope,
  onKeyDown,
  onEscape,
  dismiss,
  results,
  row,
  select,
  footer,
  hint,
  empty,
  error,
  progress,
  wrap = false,
  id = 'command',
}: Props<T>) {
  const field = useRef<HTMLInputElement>(null);
  const input = inputRef || field;
  const list = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string>();
  const [limit, setLimit] = useState(batch);
  // Choose the height once. Search, history and errors must not move the input.
  const [size] = useState(() =>
    heading && results.length <= 4
      ? results.length <= 2
        ? 'small'
        : 'medium'
      : 'regular',
  );
  const cursor = active
    ? Math.max(
        0,
        results.findIndex((item) => item.id === active),
      )
    : 0;
  const choice = results[cursor];
  const reset = () => {
    setActive(undefined);
    setLimit(batch);
    if (list.current) list.current.scrollTop = 0;
  };
  // Keep the chosen destination marked through pending actions and retries.
  // Only a change of search context should move the user back to the top.
  useLayoutEffect(reset, [scope?.kind, scope?.label]);
  const choose = (item: T) => {
    if (progress) return;
    setActive(item.id);
    select(item);
  };
  // A selected result may move when live suggestions arrive. Include its page
  // in the same render as the active descendant, even at a batch boundary.
  const count = Math.max(limit, cursor + 1);
  const rows = useMemo(
    () => results.slice(0, count).map(row),
    [results, count, row],
  );
  const optionId = (index: number) => id + '-option-' + index;
  const selectedId = choice ? optionId(cursor) : undefined;
  useLayoutEffect(() => {
    if (selectedId)
      document.getElementById(selectedId)?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);
  const close = (
    <button
      type="button"
      className="command-dismiss"
      disabled={!!progress}
      aria-label={closeLabel}
      title="Close · Esc"
      onClick={dismiss}
    >
      <X size={16} />
    </button>
  );
  const extra = footer?.(choice);

  return (
    <Dialog.Root
      open
      onOpenChange={(visible) => {
        if (!visible && !progress) dismiss();
      }}
    >
      <Dialog.Content
        className={`command-dialog smart-command ${id === 'command' ? '' : id + '-dialog'}`}
        data-size-hint={size}
        maxWidth={heading ? '500px' : '600px'}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          window.electron?.browser?.command?.({
            id: '',
            action: 'focus-chrome',
          });
          input.current?.focus();
        }}
        onEscapeKeyDown={(event) => {
          if (progress || onEscape) {
            event.preventDefault();
            if (!progress) {
              reset();
              onEscape?.();
            }
          }
        }}
      >
        <Dialog.Title className="command-accessible-title">
          {title}
        </Dialog.Title>
        <Dialog.Description className="command-accessible-title">
          {description}
        </Dialog.Description>
        {heading && (
          <header className="command-heading">
            {heading}
            {close}
          </header>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (choice) choose(choice);
          }}
        >
          <TextField.Root
            ref={input}
            size="3"
            aria-label={label}
            placeholder={placeholder}
            role="combobox"
            aria-expanded
            aria-autocomplete={suffix === undefined ? 'list' : 'both'}
            aria-controls={id + '-results'}
            aria-activedescendant={selectedId}
            value={cursor ? query : query + (suffix || '')}
            readOnly={!!progress}
            onChange={(event) => {
              reset();
              onChange(event);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || progress) return;
              onKeyDown?.(event, choice, cursor);
              if (event.defaultPrevented) {
                reset();
                return;
              }
              if (
                !results.length ||
                !['ArrowUp', 'ArrowDown'].includes(event.key)
              )
                return;
              event.preventDefault();
              const step = cursor + (event.key === 'ArrowDown' ? 1 : -1);
              const next = wrap
                ? (step + results.length) % results.length
                : Math.max(0, Math.min(results.length - 1, step));
              if (next >= limit)
                setLimit(Math.ceil((next + 1) / batch) * batch);
              setActive(next ? results[next].id : undefined);
            }}
          >
            <TextField.Slot>
              {scope ? (
                <span className="command-search-scope">
                  <span>{scope.label}</span>
                  <button
                    type="button"
                    aria-label={`Clear ${scope.kind} scope`}
                    title={
                      scope.kind === 'group' ? 'Back · clear group' : undefined
                    }
                    onClick={() => {
                      reset();
                      scope.clear();
                      input.current?.focus();
                    }}
                  >
                    {scope.kind === 'group' ? (
                      <ArrowLeft size={14} />
                    ) : (
                      <X size={12} />
                    )}
                  </button>
                </span>
              ) : (
                <Search size={18} />
              )}
            </TextField.Slot>
            {!heading && <TextField.Slot>{close}</TextField.Slot>}
          </TextField.Root>
        </form>
        {hint && <p className="command-search-hint">{hint}</p>}
        <div
          className="command-results"
          ref={list}
          id={id + '-results'}
          role="listbox"
          aria-label={resultsLabel}
          aria-busy={!!progress}
          onScroll={({ currentTarget: el }) => {
            if (
              count < results.length &&
              el.scrollTop + el.clientHeight >= el.scrollHeight - 100
            )
              setLimit(count + batch);
          }}
        >
          {rows.map((entry, i) => (
            <div key={results[i].id} role="presentation">
              {entry.section && (
                <div className="command-section">{entry.section}</div>
              )}
              <button
                type="button"
                role="option"
                tabIndex={-1}
                className="command-result"
                data-suggestion={entry.suggestion || undefined}
                aria-selected={cursor === i}
                aria-posinset={i + 1}
                aria-setsize={results.length}
                id={optionId(i)}
                disabled={!!progress}
                onMouseMove={() => {
                  if (!progress && cursor !== i)
                    setActive(i ? results[i].id : undefined);
                }}
                onClick={() => choose(results[i])}
              >
                <CommandRow row={entry} query={query} selected={cursor === i} />
              </button>
            </div>
          ))}
        </div>
        {!choice &&
          !error &&
          (empty || (
            <p role="status" className="command-search-hint">
              No matches found.
            </p>
          ))}
        {error && (
          <p className="command-error" role="alert">
            {error}
          </p>
        )}
        <footer className="command-footer">
          {progress ? (
            <span role="status">{progress}</span>
          ) : (
            <>
              {extra}
              {choice && (
                <span className="command-keys">
                  <Kbd>↑</Kbd>
                  <Kbd>↓</Kbd> choose <Kbd>↵</Kbd> open
                </span>
              )}
              {!extra && (
                <span>
                  <Kbd>Esc</Kbd> {onEscape ? 'back' : 'close'}
                </span>
              )}
            </>
          )}
        </footer>
      </Dialog.Content>
    </Dialog.Root>
  );
}
