import { Button, Popover, TextField } from '@radix-ui/themes';
import type { AIHookHint } from '../../browser/hookSession';
import {
  ChevronRight,
  CodeXml,
  Paperclip,
  PanelTop,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useDeferredValue, useMemo, useRef, useState } from 'react';
import type { AIGroup } from '../../browser/aiGroups';
import { aiGroupId } from '../../browser/aiGroups';
import type { AIContextReference } from '../../browser/aiContext';
import type { IApp } from '../../types';
import { PanelPopoverContent } from './PanelDialog';
import { AppIcon } from './AppIcon/AppIcon';
import { GroupIcon } from './GroupIcon';

const filters = ['All', 'Hooks', 'Groups', 'Tabs'] as const;
type Filter = (typeof filters)[number];
function domain(url: string) {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function AIContextPicker({
  groups,
  tabs,
  activeTabId,
  disabled,
  filesDisabled,
  hooks = [],
  browseHooks,
  onHook,
  onAttach,
  onFiles,
}: {
  groups: AIGroup[];
  tabs: IApp[];
  activeTabId?: string;
  disabled: boolean;
  filesDisabled: boolean;
  hooks?: AIHookHint[];
  browseHooks?: () => Promise<AIHookHint[]>;
  onHook?: (hook: AIHookHint) => void;
  onAttach: (reference: AIContextReference) => void;
  onFiles: () => void;
}) {
  const [filter, setFilter] = useState<Filter>('All');
  const field = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [otherHooks, setOtherHooks] = useState<AIHookHint[]>();
  const [browseStatus, setBrowseStatus] = useState<
    'idle' | 'loading' | 'error'
  >('idle');
  const request = useRef(0);
  const hookChosen = useRef(false);
  const browse = async () => {
    if (!browseHooks) return;
    const current = ++request.current;
    setBrowseStatus('loading');
    try {
      const value = await browseHooks();
      if (current !== request.current) return;
      setOtherHooks(value);
      setHookLimit(20);
      setBrowseStatus('idle');
    } catch {
      if (current === request.current) setBrowseStatus('error');
    }
  };
  const [query, setQuery] = useState('');
  const [groupLimit, setGroupLimit] = useState(5);
  const [hookLimit, setHookLimit] = useState(3);
  const [tabLimit, setTabLimit] = useState(5);
  const search = useDeferredValue(query.trim().toLowerCase());
  const indexedGroups = useMemo(
    () =>
      open
        ? groups.map((group) => ({
            ...group,
            search: `${group.name} ${group.slug}`.toLowerCase(),
          }))
        : [],
    [groups, open],
  );
  const indexedTabs = useMemo(
    () =>
      open
        ? groups.flatMap((group) =>
            group.tabs.map((tab) => ({
              ...tab,
              groupName: group.name,
              search: `${tab.name} ${tab.url} ${group.name}`.toLowerCase(),
            })),
          )
        : [],
    [groups, open],
  );
  const identities = useMemo(() => {
    const result = new Map<string, IApp>();
    if (open)
      tabs.forEach((tab) => {
        const key = aiGroupId(tab);
        if (!result.has(key)) result.set(key, tab);
      });
    return result;
  }, [tabs, open]);
  const matchingGroups = useMemo(
    () => indexedGroups.filter((group) => group.search.includes(search)),
    [indexedGroups, search],
  );
  const matchingTabs = useMemo(
    () => indexedTabs.filter((tab) => tab.search.includes(search)),
    [indexedTabs, search],
  );
  const availableHooks = useMemo(() => {
    if (!open || !otherHooks?.length) return hooks;
    const byTab = new Map(indexedTabs.map((tab) => [tab.id, tab.url]));
    return [
      ...hooks,
      ...otherHooks.filter((hook) => {
        const url = hook.tabId && byTab.get(hook.tabId);
        return (
          !!url && (url === hook.origin || url.startsWith(hook.origin + '/'))
        );
      }),
    ];
  }, [open, otherHooks, hooks, indexedTabs]);
  const matchingHooks = useMemo(
    () =>
      open && onHook
        ? availableHooks.filter((hook) =>
            [
              hook.name,
              hook.id,
              hook.origin,
              hook.path,
              hook.global ? 'global hook' : 'site hook',
            ].some((field) => field?.toLowerCase().includes(search)),
          )
        : [],
    [open, availableHooks, search, onHook],
  );
  const activeTab = indexedTabs.find((tab) => tab.id === activeTabId);
  const all = filter === 'All';
  const showCurrent = all && !search && activeTab;
  const visibleTabs = showCurrent
    ? matchingTabs.filter((tab) => tab.id !== activeTab.id)
    : matchingTabs;
  const showHooks = (all || filter === 'Hooks') && !!matchingHooks.length;
  const showGroups = (all || filter === 'Groups') && !!matchingGroups.length;
  const showTabs = (all || filter === 'Tabs') && !!visibleTabs.length;
  // Base the popover height on the unfiltered list so typing never moves the field.
  const rowEstimate =
    indexedTabs.length + Math.min(2, indexedGroups.length) + hooks.length;
  const resultHeight = Math.min(330, Math.max(164, rowEstimate * 34 + 90));
  const groupCount = all && !search ? 2 : groupLimit;
  const compact = all && !search && showTabs && showGroups;
  const hookCount = compact ? 2 : hookLimit;
  const tabCount =
    compact && showHooks
      ? 4 - Math.min(hookCount, matchingHooks.length)
      : tabLimit;
  const chooseFilter = (next: Filter) => {
    setFilter(next);
    setGroupLimit(next === 'Groups' ? 20 : 5);
    setTabLimit(next === 'Tabs' ? 20 : 5);
    setHookLimit(next === 'Hooks' ? 20 : 3);
    if (results.current) results.current.scrollTop = 0;
    if (next === 'Hooks' && browseStatus === 'idle' && !otherHooks)
      void browse();
  };
  const updateQuery = (value: string) => {
    setQuery(value);
    if (results.current) results.current.scrollTop = 0;
    setGroupLimit(filter === 'Groups' ? 20 : 5);
    setHookLimit(filter === 'Hooks' ? 20 : 3);
    setTabLimit(filter === 'Tabs' ? 20 : 5);
  };
  const attach = (reference: AIContextReference) => {
    setOpen(false);
    onAttach(reference);
  };
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        request.current++;
        setOpen(next);
        if (next) {
          hookChosen.current = false;
          setOtherHooks(undefined);
          setBrowseStatus('idle');
          setFilter('All');
          setQuery('');
          setGroupLimit(5);
          setHookLimit(3);
          setTabLimit(5);
        }
      }}
    >
      <Popover.Trigger>
        <Button
          variant="ghost"
          aria-label="Attach context"
          title="Attach hooks, tabs, groups, or files"
          className="ai-attach-button"
          disabled={disabled}
        >
          <Plus size={18} />
        </Button>
      </Popover.Trigger>
      <PanelPopoverContent
        className="ai-context-menu"
        side="top"
        align="start"
        sideOffset={6}
        size="1"
        aria-label="Attach AI context"
        onCloseAutoFocus={(event) => {
          if (hookChosen.current) event.preventDefault();
        }}
      >
        <TextField.Root
          ref={field}
          size="1"
          aria-label="Search browser context"
          placeholder={
            all
              ? 'Search hooks, groups and tabs…'
              : 'Search ' + filter.toLowerCase() + '…'
          }
          value={query}
          onChange={(event) => updateQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter') event.preventDefault();
            const first = results.current?.querySelector<HTMLButtonElement>(
              '.ai-context-menu-item',
            );
            if (event.key === 'ArrowDown' && first) {
              event.preventDefault();
              first.focus();
            }
            if (
              event.key === 'Enter' &&
              search &&
              search === query.trim().toLowerCase()
            ) {
              first?.click();
            }
          }}
        >
          <TextField.Slot>
            <Search size={15} />
          </TextField.Slot>
          {query && (
            <TextField.Slot side="right">
              <button
                className="ai-context-clear"
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  updateQuery('');
                  field.current?.focus();
                }}
              >
                <X size={13} />
              </button>
            </TextField.Slot>
          )}
        </TextField.Root>
        <div
          className="ai-context-filters"
          role="group"
          aria-label="Filter attachments"
        >
          {filters.map((value) => (
            <button
              type="button"
              key={value}
              aria-pressed={filter === value}
              onClick={() => chooseFilter(value)}
            >
              {value}
            </button>
          ))}
        </div>
        <div
          ref={results}
          className="ai-context-menu-results"
          style={{ height: resultHeight }}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            const rows = Array.from(
              event.currentTarget.querySelectorAll<HTMLButtonElement>(
                'button:enabled',
              ),
            );
            const index = rows.indexOf(event.target as HTMLButtonElement);
            if (index < 0) return;
            event.preventDefault();
            if (index === 0 && event.key === 'ArrowUp') field.current?.focus();
            else rows[index + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
          }}
        >
          {showCurrent && (
            <Button
              variant="ghost"
              className="ai-context-menu-item ai-context-current"
              aria-label="Attach current tab"
              title={activeTab.name}
              onClick={() => attach({ kind: 'tab', id: activeTab.id })}
            >
              <PanelTop size={16} />
              <span className="ai-context-menu-label">
                <strong>Current tab</strong>
                <small>{domain(activeTab.url) || activeTab.name}</small>
              </span>
            </Button>
          )}
          {showHooks && (
            <section aria-label="Hooks">
              {all && (
                <div className="ai-context-heading">
                  <h3>Hooks</h3>
                  {(matchingHooks.length > hookCount ||
                    (browseHooks && !otherHooks)) && (
                    <button
                      type="button"
                      onClick={() => chooseFilter('Hooks')}
                      aria-label={
                        matchingHooks.length > hookCount
                          ? 'View more hooks'
                          : 'Browse hooks from other tabs'
                      }
                    >
                      {matchingHooks.length > hookCount
                        ? 'See all'
                        : 'Other tabs'}{' '}
                      <ChevronRight size={12} />
                    </button>
                  )}
                </div>
              )}
              {matchingHooks.slice(0, hookCount).map((hook) => {
                const label = hook.origin
                  ? new URL(hook.origin).host
                  : hook.editing
                    ? 'Draft'
                    : hook.inactive
                      ? 'Inactive'
                      : hook.global
                        ? 'Global'
                        : 'This page';
                return (
                  <Button
                    key={JSON.stringify([hook.tabId, hook.id])}
                    variant="ghost"
                    className="ai-context-menu-item ai-context-hook"
                    title={[hook.name, hook.id, hook.path]
                      .filter(Boolean)
                      .join(' · ')}
                    onClick={() => {
                      hookChosen.current = true;
                      setOpen(false);
                      onHook?.(hook);
                    }}
                  >
                    <CodeXml size={16} aria-hidden="true" />
                    <span className="ai-context-menu-label">
                      <strong dir="auto">{hook.name}</strong>
                      <small>{label}</small>
                    </span>
                  </Button>
                );
              })}
              {!all && matchingHooks.length > hookLimit && (
                <Button
                  variant="ghost"
                  size="1"
                  onClick={() => setHookLimit((value) => value + 10)}
                >
                  View more hooks
                </Button>
              )}
            </section>
          )}
          {filter === 'Hooks' && browseStatus === 'loading' && (
            <p role="status">Loading hooks…</p>
          )}
          {filter === 'Hooks' && browseStatus === 'error' && (
            <Button variant="ghost" onClick={browse}>
              Retry loading hooks
            </Button>
          )}
          {filter === 'Hooks' &&
            showHooks &&
            otherHooks?.length === 0 &&
            !search && <p role="status">No hooks on other tabs.</p>}
          {showGroups && (
            <section aria-label="Groups">
              {all && (
                <div className="ai-context-heading">
                  <h3>Groups</h3>
                  {matchingGroups.length > groupCount && (
                    <button
                      type="button"
                      onClick={() => chooseFilter('Groups')}
                      aria-label="View more groups"
                    >
                      See all <ChevronRight size={12} />
                    </button>
                  )}
                </div>
              )}
              {matchingGroups
                .slice(Math.max(0, groupCount - 20), groupCount)
                .map((group) => {
                  const item = identities.get(group.id);
                  return (
                    <Button
                      key={group.id}
                      variant="ghost"
                      className="ai-context-menu-item"
                      onClick={() => attach({ kind: 'group', id: group.id })}
                    >
                      {item ? (
                        <GroupIcon item={item} tabs={tabs} />
                      ) : (
                        <AppIcon
                          icon={group.tabs[0]?.icon || ''}
                          title={group.name}
                        />
                      )}
                      <span className="ai-context-menu-label">
                        <strong>{group.name}</strong>
                        <small>@{group.slug}</small>
                      </span>
                    </Button>
                  );
                })}
              {!all && groupLimit > 20 && (
                <Button
                  variant="ghost"
                  size="1"
                  onClick={() =>
                    setGroupLimit((value) => Math.max(5, value - 20))
                  }
                >
                  Previous groups
                </Button>
              )}
              {!all && matchingGroups.length > groupLimit && (
                <Button
                  variant="ghost"
                  size="1"
                  onClick={() => setGroupLimit((value) => value + 20)}
                >
                  View more groups
                </Button>
              )}
            </section>
          )}
          {showTabs && (
            <section aria-label="Tabs">
              {all && (
                <div className="ai-context-heading">
                  <h3>Tabs</h3>
                  {visibleTabs.length > tabCount && (
                    <button
                      type="button"
                      onClick={() => chooseFilter('Tabs')}
                      aria-label="View more tabs"
                    >
                      See all <ChevronRight size={12} />
                    </button>
                  )}
                </div>
              )}
              {visibleTabs
                .slice(Math.max(0, tabCount - 20), tabCount)
                .map((tab) => (
                  <Button
                    key={tab.id}
                    variant="ghost"
                    className="ai-context-menu-item"
                    onClick={() => attach({ kind: 'tab', id: tab.id })}
                  >
                    <AppIcon icon={tab.icon} title={tab.name} />
                    <span className="ai-context-menu-label">
                      <strong>
                        {tab.name === 'about:blank'
                          ? domain(tab.url) || tab.name
                          : tab.name}
                      </strong>
                      <small>
                        {tab.name === 'about:blank' ||
                        tab.name === domain(tab.url)
                          ? tab.groupName
                          : domain(tab.url) || tab.groupName}
                      </small>
                    </span>
                  </Button>
                ))}
              {tabLimit > 20 && (
                <Button
                  variant="ghost"
                  size="1"
                  onClick={() =>
                    setTabLimit((value) => Math.max(5, value - 20))
                  }
                >
                  Previous tabs
                </Button>
              )}
              {!all && visibleTabs.length > tabLimit && (
                <Button
                  variant="ghost"
                  size="1"
                  onClick={() => setTabLimit((value) => value + 20)}
                >
                  View more tabs
                </Button>
              )}
            </section>
          )}
          {!showCurrent &&
            !showHooks &&
            !showGroups &&
            !showTabs &&
            (filter !== 'Hooks' || browseStatus === 'idle') && (
              <p role="status" className="ai-context-empty">
                {search
                  ? 'No matches found.'
                  : 'No ' +
                    (all ? 'items' : filter.toLowerCase()) +
                    ' available.'}
              </p>
            )}
        </div>
        <div className="ai-context-menu-files">
          <Button
            variant="ghost"
            size="1"
            aria-label="Upload files from computer"
            disabled={filesDisabled}
            onClick={() => {
              setOpen(false);
              onFiles();
            }}
          >
            <Paperclip size={16} />
            Upload files
            <small>
              {filesDisabled ? 'Limit reached' : '8 files · 20 MB each'}
            </small>
          </Button>
        </div>
      </PanelPopoverContent>
    </Popover.Root>
  );
}
AIContextPicker.defaultProps = { activeTabId: undefined };
