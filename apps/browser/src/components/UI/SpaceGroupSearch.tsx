import { useEffect, useRef, useMemo, useState, useId } from 'react';
import { Search, X, ChevronLeft } from 'lucide-react';
import { Popover } from '@radix-ui/themes';
import type { IApp } from '../../types';
import { groupKey, groupTabs } from '../../utils/groups';
import { suggestSearchGroups } from '../../utils/spaceGroupSearch';
import { matchNavigationTabs } from '../../utils/navigationSuggestions';
import { PanelPopoverContent } from './PanelDialog';
import { GroupIcon } from './GroupIcon';
import { AppIcon } from './AppIcon/AppIcon';
import { ShortcutHint, shortcutPresentation } from './ShortcutHint';
import { useShortcutBinding } from '../../utils/hooks/useShortcutBinding';

const emptyTabs: IApp[] = [];

export function SpaceGroupSearch({
  name,
  value,
  onChange,
  focusRequest = 0,
  groups = emptyTabs,
  tabs = emptyTabs,
  groupId,
  onGroupChange,
  onSelectTab,
  onSuggestionsOpenChange,
  onFocus,
  listing = false,
  onEnterList,
  onOpenFirst,
}: {
  name: string;
  focusRequest?: number;
  value: string | null;
  onChange: (value: string | null) => void;
  groups?: IApp[];
  tabs?: IApp[];
  groupId?: string;
  onGroupChange?: (id: string | undefined) => void;
  onSelectTab?: (tab: IApp) => void;
  onSuggestionsOpenChange?: (open: boolean) => void;
  onFocus?: () => void;
  /** Tabs are listed below the field, so they need no suggestions popup. */
  listing?: boolean;
  onEnterList?: () => void;
  onOpenFirst?: () => void;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  // Suggestions span the row: the whole sidebar width beside the window buttons.
  const popupAnchor = useRef({
    getBoundingClientRect: () =>
      (
        anchor.current?.closest('.space-title-slot')?.parentElement ||
        anchor.current?.closest('.space-heading') ||
        anchor.current
      )?.getBoundingClientRect() || new DOMRect(),
    get contextElement() {
      return anchor.current || undefined;
    },
  });
  const suggestionsId = useId();
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLButtonElement>(null);
  const cancelPendingFocus = useRef<() => void>(() => {});
  const awaitingChromeFocus = useRef(false);
  const searching = value !== null;
  const shortcut = shortcutPresentation(useShortcutBinding('space-search'));
  const selectedGroup = useMemo(
    () =>
      groupId ? groups.find((group) => groupKey(group) === groupId) : undefined,
    [groups, groupId],
  );
  const enabled = !listing && (!!onSelectTab || groups.length > 0);
  const suggestedGroups = useMemo(
    () =>
      !searching || !suggestionsOpen || groupId
        ? []
        : suggestSearchGroups(groups, value || '', 4),
    [groups, value, groupId, searching, suggestionsOpen],
  );
  const suggestedTabs = useMemo(() => {
    if (!searching || !suggestionsOpen) return [];
    if ((value || '').startsWith('@') && !groupId) return [];
    const candidates = groupId
      ? selectedGroup
        ? groupTabs(tabs, selectedGroup)
        : []
      : tabs;
    return matchNavigationTabs(candidates, value || '', groupId ? 8 : 4);
  }, [tabs, value, groupId, selectedGroup, searching, suggestionsOpen]);
  const suggestions = useMemo(
    () =>
      [
        ...suggestedGroups.map((group) => ({
          id: `group-${group.id}`,
          title: group.sessionName || group.name,
          detail: group.sessionSlug
            ? `Group · @${group.sessionSlug}`
            : 'Group · Tab to search',
          group,
          icon: <GroupIcon item={group} tabs={tabs} />,
          tab: undefined as IApp | undefined,
        })),
        ...suggestedTabs.map((tab) => ({
          id: `tab-${tab.id}`,
          title: tab.customName || tab.name,
          detail: tab.sessionName || tab.url,
          group: undefined as IApp | undefined,
          tab,
          icon: (
            <AppIcon
              icon={tab.icon}
              title={tab.customName || tab.name}
              url={tab.url}
            />
          ),
        })),
      ].slice(0, 8),
    [suggestedGroups, suggestedTabs, tabs],
  );
  const activeIndex = Math.min(
    highlighted,
    Math.max(0, suggestions.length - 1),
  );
  const popupOpen = searching && enabled && suggestionsOpen;
  useEffect(() => {
    const host = input.current?.ownerDocument.defaultView;
    const dismiss = () => {
      setSuggestionsOpen(false);
      cancelPendingFocus.current();
    };
    host?.addEventListener('blur', dismiss);
    return () => host?.removeEventListener('blur', dismiss);
  }, [searching]);
  useEffect(() => {
    onSuggestionsOpenChange?.(popupOpen);
    return () => onSuggestionsOpenChange?.(false);
  }, [popupOpen, onSuggestionsOpenChange]);
  useEffect(() => {
    if (groupId && !selectedGroup) onGroupChange?.(undefined);
  }, [groupId, selectedGroup, onGroupChange]);
  useEffect(() => {
    if (popupOpen)
      input.current?.ownerDocument
        .getElementById(`${suggestionsId}-${activeIndex}`)
        ?.scrollIntoView?.({ block: 'nearest' });
  }, [popupOpen, activeIndex, suggestionsId]);
  const enterGroup = (group: IApp) => {
    onGroupChange?.(groupKey(group));
    onChange('');
    setHighlighted(0);
    setSuggestionsOpen(true);
    input.current?.focus();
  };
  const choose = (index: number) => {
    const result = suggestions[index];
    if (!result) return;
    if (result.group) enterGroup(result.group);
    else if (result.tab) {
      setSuggestionsOpen(false);
      onSelectTab?.(result.tab);
    }
  };
  useEffect(() => {
    if (!searching) return;
    const field = input.current;
    if (!field) return;
    const focus = () => {
      field.focus();
      if (focusRequest) field.select();
    };
    const host = field.ownerDocument.defaultView;
    const activated = () => {
      awaitingChromeFocus.current = false;
      focus();
    };
    const cancel = () => {
      awaitingChromeFocus.current = false;
      host?.removeEventListener('focus', activated);
    };
    cancelPendingFocus.current = cancel;
    // A shortcut from a native webpage can arrive before chrome owns focus.
    // Finish the requested focus when the window activates, without polling.
    awaitingChromeFocus.current =
      !!focusRequest && !field.ownerDocument.hasFocus();
    if (awaitingChromeFocus.current)
      host?.addEventListener('focus', activated, { once: true });
    focus();
    return cancel;
  }, [searching, focusRequest]);
  const close = () => {
    setSuggestionsOpen(false);
    onChange(null);
    requestAnimationFrame(() => title.current?.focus());
  };
  if (!searching)
    return (
      <button
        ref={title}
        type="button"
        className="chrome-icon-button space-search-trigger"
        aria-label={`Search ${name}`}
        aria-keyshortcuts={shortcut?.aria}
        data-shortcut-action="space-search"
        title={`Search groups and tabs in ${name}${shortcut ? ` (${shortcut.label})` : ''}`}
        onClick={() => onChange('')}
      >
        <Search size={16} aria-hidden="true" />
        <ShortcutHint action="space-search" />
      </button>
    );
  return (
    <Popover.Root open={popupOpen} onOpenChange={(open) => {
      if (!open) setSuggestionsOpen(false);
    }}>
      <Popover.Anchor virtualRef={popupAnchor} />
      <div
        ref={anchor}
        className="space-group-search"
        data-shortcut-action="space-search"
      >
        <ShortcutHint action="space-search" />
        <span className="space-search-icon" aria-hidden="true">
          <Search size={16} />
        </span>
        {selectedGroup && (
          <button
            type="button"
            className="space-search-group-scope"
            aria-label="Clear group filter"
            title={`Search all groups (${selectedGroup.sessionName || selectedGroup.name})`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onGroupChange?.(undefined);
              setHighlighted(0);
              setSuggestionsOpen(true);
              input.current?.focus();
            }}
          >
            <ChevronLeft size={12} aria-hidden="true" />
            <span>{selectedGroup.sessionSlug ? `@${selectedGroup.sessionSlug}` : selectedGroup.sessionName || selectedGroup.name}</span>
          </button>
        )}
        <input
          ref={input}
          type="search"
          aria-label={`Search ${name}`}
          aria-description={listing
            ? 'Search every tab in this space. Arrow Down moves into the list.'
            : selectedGroup
            ? 'Search tabs in this group. Arrow Down opens suggestions.'
            : 'Filter group and collection names. Arrow Down opens tab and group suggestions.'}
          aria-keyshortcuts={shortcut?.aria}
          role={enabled ? 'combobox' : undefined}
          aria-autocomplete={enabled ? 'list' : undefined}
          aria-expanded={enabled ? popupOpen : undefined}
          aria-controls={popupOpen ? suggestionsId : 'space-group-list'}
          aria-activedescendant={
            popupOpen && suggestions.length
              ? `${suggestionsId}-${activeIndex}`
              : undefined
          }
          placeholder={listing || selectedGroup ? 'Search tabs…' : 'Filter groups…'}
          title={listing ? 'Search tabs. Press Enter to open the first match.' : 'Filter groups. Press Arrow Down for tab and group suggestions.'}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            setHighlighted(0);
          }}
          onFocus={() => {
            onFocus?.();
          }}
          onBlur={() => {
            if (
              awaitingChromeFocus.current &&
              !input.current?.ownerDocument.hasFocus()
            )
              return;
            setSuggestionsOpen(false);
            cancelPendingFocus.current();
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Tab' && !event.shiftKey && !groupId && popupOpen) {
              const group =
                suggestions[activeIndex]?.group || suggestedGroups[0];
              if (group) {
                event.preventDefault();
                enterGroup(group);
                return;
              }
            }
            if (event.key === 'Backspace' && !value && groupId) {
              event.preventDefault();
              onGroupChange?.(undefined);
              setHighlighted(0);
              setSuggestionsOpen(true);
              return;
            }
            if (listing && (event.key === 'ArrowDown' || event.key === 'Enter')) {
              event.preventDefault();
              if (event.key === 'ArrowDown') onEnterList?.();
              else if (value?.trim()) onOpenFirst?.();
              return;
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              if (!enabled) return;
              event.preventDefault();
              setSuggestionsOpen(true);
              setHighlighted(
                popupOpen
                  ? (activeIndex +
                      (event.key === 'ArrowDown' ? 1 : -1) +
                      suggestions.length) %
                      Math.max(1, suggestions.length)
                  : event.key === 'ArrowDown'
                    ? 0
                    : Number.MAX_SAFE_INTEGER,
              );
              return;
            }
            if (event.key === 'Enter' && popupOpen && suggestions.length) {
              event.preventDefault();
              choose(activeIndex);
              return;
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              if (popupOpen) {
                setSuggestionsOpen(false);
                return;
              }
              if (groupId) {
                onGroupChange?.(undefined);
                return;
              }
              close();
            }
          }}
        />
        <button
          type="button"
          aria-label={`${value ? 'Clear' : 'Close'} ${listing ? 'tab' : 'group'} search`}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (value) {
              onChange('');
              input.current?.focus();
            } else close();
          }}
        >
          <X size={13} aria-hidden="true" />
        </button>
      </div>
      <PanelPopoverContent
        className="address-suggestions space-search-suggestions"
        data-group-scoped={!!selectedGroup || undefined}
        container={
          anchor.current?.closest<HTMLElement>('.workspace') || undefined
        }
        align="start"
        side="bottom"
        sideOffset={4}
        collisionPadding={4}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setSuggestionsOpen(false);
        }}
        onInteractOutside={(event) => {
          if (anchor.current?.contains(event.target as Node))
            event.preventDefault();
        }}
      >
        <div
          id={suggestionsId}
          role="listbox"
          aria-label="Space search suggestions"
        >
          {suggestions.map((item, index) => (
            <button
              key={item.id}
              id={`${suggestionsId}-${index}`}
              type="button"
              role="option"
              aria-selected={index === activeIndex}
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => setHighlighted(index)}
              onClick={() => choose(index)}
            >
              {item.icon}
              <span>
                <strong>{item.title}</strong>
                {(!selectedGroup || item.group) && (
                  <small>{item.detail}</small>
                )}
              </span>
              {item.group && <kbd aria-hidden="true">Tab</kbd>}
            </button>
          ))}
          {!suggestions.length && (
            <p role="status" className="space-search-suggestions-empty">
              {value
                ? selectedGroup ? 'No matching tabs' : 'No matching groups or tabs'
                : 'No groups or tabs in this space'}
            </p>
          )}
        </div>
      </PanelPopoverContent>
    </Popover.Root>
  );
}
