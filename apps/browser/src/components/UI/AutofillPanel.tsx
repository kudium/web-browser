import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { TextField } from '@radix-ui/themes';
import {
  TextCursorInput,
  Plus,
  KeyRound,
  LoaderCircle,
  Search,
  Settings2,
  ChevronRight,
} from 'lucide-react';
import type { IApp } from '../../types';
import type {
  AutofillPanelState,
  VaultSummary,
} from '../../browser/passwordManager';
import {
  isPersonalDataWebsite,
  personalDataWebsiteOrigin,
} from '../../browser/personalDataWebsite';
import { aiGroups } from '../../browser/aiGroups';
import { compareScopedAutofill, deduplicateAutofill } from '../../browser/autofillPriority';
import { autofillLabels } from '../../browser/autofillLabels';
import { personalDataScope } from '../../utils/groups';
import { lockedGroup, useGroupAccess } from '../../utils/groupAccess';
import { browser } from '../../browser/client';
import { AssistantPageHeader } from './AssistantPageHeader';
import {
  useAssistantPanelDocument,
  useAssistantPanelVisible,
} from './AssistantPanelContext';
import { ChromeIconButton } from './ChromeIconButton';
import { EmptyState } from './EmptyState';
import { GroupPicker } from './GroupPicker';
import { GroupIcon } from './GroupIcon';

export function AutofillPanel({
  tabs,
  currentTabId,
  currentURL,
  active = true,
  renderHeader,
}: {
  tabs: IApp[];
  currentTabId?: string;
  currentURL?: string;
  active?: boolean;
  renderHeader?: (children: ReactNode) => ReactNode;
}) {
  const visible = useAssistantPanelVisible() && active;
  const ownerDocument = useAssistantPanelDocument();
  const access = useGroupAccess();
  const [showSaved, setShowSaved] = useState<boolean>();
  const savedItemsId = useId();
  const groups = useMemo(
    () =>
      Array.from(
        new Map(
          tabs
            .filter((tab) => !tab.archived)
            .map((tab) => [personalDataScope(tab), tab]),
        ).entries(),
      ),
    [tabs],
  );
  const sourceGroups = useMemo(() => {
    const identities = aiGroups(tabs);
    const byTab = new Map(
      identities.flatMap((group) =>
        group.tabs.map((page) => [page.id, group] as const),
      ),
    );
    return new Map(
      groups.map(([id, tab]) => {
        const identity = byTab.get(tab.id);
        return [
          id,
          {
            tab,
            name: identity?.name || tab.sessionName || tab.name,
            slug: identity?.slug,
          },
        ];
      }),
    );
  }, [groups, tabs]);
  const currentTab = useMemo(
    () => tabs.find((tab) => tab.id === currentTabId),
    [tabs, currentTabId],
  );
  const groupOptions = useMemo(
    () => [
      { id: 'current', name: 'Current group first' },
      { id: 'browser', name: 'Browser data first' },
      ...groups.map(([id, tab]) => ({
        id,
        name: sourceGroups.get(id)?.name || tab.sessionName || tab.name,
        detail: sourceGroups.get(id)?.slug
          ? `@${sourceGroups.get(id)!.slug}`
          : undefined,
        group: tab,
        disabled: lockedGroup(tab, access),
      })),
    ],
    [groups, sourceGroups, access],
  );
  const [selection, setSelection] = useState('current');
  const scope =
    selection === 'current'
      ? currentTab && personalDataScope(currentTab)
      : selection === 'browser'
        ? undefined
        : selection;
  const groupLocked = !!(
    scope &&
    groups.some(([id, tab]) => id === scope && lockedGroup(tab, access))
  );
  const [query, setQuery] = useState('');
  const [value, setValue] = useState<AutofillPanelState>();
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);
  const fillEpoch = useRef(0);
  const current = useRef('');
  current.current = JSON.stringify([visible, currentTabId, currentURL, scope]);
  useEffect(() => {
    const version = ++generation.current;
    fillEpoch.current++;
    setValue(undefined);
    setError('');
    setNotice('');
    setBusy(undefined);
    if (!visible || groupLocked) {
      setLoading(false);
      return undefined;
    }
    let alive = true;
    const load = async () => {
      if (!alive) return;
      const request = ++generation.current;
      setLoading(true);
      try {
        const next = (await window.electron.passwordManager({
          action: 'autofillPanel',
          scope,
          tabId: currentTabId,
        })) as AutofillPanelState;
        if (alive && generation.current === request) {
          setValue(next);
          setError('');
        }
      } catch (reason) {
        if (alive && generation.current === request)
          setError(cleanError(reason));
      } finally {
        if (alive && generation.current === request) setLoading(false);
      }
    };
    const lock = () => {
      fillEpoch.current++;
      generation.current++;
      setValue(undefined);
      setBusy(undefined);
      setNotice('');
      void load();
    };
    void load();
    const off = window.electron.onPasswordManagerChanged(load);
    const offLock = window.electron.onPasswordManagerLock(lock);
    ownerDocument.defaultView?.addEventListener('focus', load);
    return () => {
      alive = false;
      generation.current = Math.max(generation.current, version) + 1;
      off();
      offLock();
      ownerDocument.defaultView?.removeEventListener('focus', load);
    };
  }, [
    visible,
    currentTabId,
    currentURL,
    scope,
    groupLocked,
    revision,
    ownerDocument,
  ]);
  const manage = () => {
    void browser
      .preferences('open', { section: 'passwords', personalDataScope: scope || 'browser' })
      .catch((reason) => setError(cleanError(reason)));
  };
  const target = value?.target;
  const targetCurrent =
    !!target &&
    target.tabId === currentTabId &&
    target.url === currentURL &&
    isPersonalDataWebsite(target.url);
  const targetOrigin = targetCurrent ? personalDataWebsiteOrigin(target!.url) : undefined;
  const matches = (item: VaultSummary) =>
    targetCurrent &&
    (!item.origin || item.origin === targetOrigin) &&
    !groupLocked;
  const fill = async (item: VaultSummary) => {
    if (!target || !targetCurrent || groupLocked || busy) return;
    const context = current.current;
    const version = fillEpoch.current;
    setBusy(item.id);
    setError('');
    setNotice('');
    try {
      const result = (await window.electron.passwordManager({
        action: 'fill',
        id: item.id,
        scope: target.scope,
        sourceScope: item.scope,
        reuse:
          !!item.origin &&
          item.origin !== personalDataWebsiteOrigin(target.url),
        pageId: target.pageId,
        expectedURL: target.url,
        tabId: target.tabId,
      })) as { filled: number };
      if (current.current === context && version === fillEpoch.current)
        setNotice(
          result.filled
            ? `Filled ${result.filled} ${result.filled === 1 ? 'field' : 'fields'}.`
            : 'No fields were filled.',
        );
    } catch (reason) {
      if (current.current === context && version === fillEpoch.current)
        setError(cleanError(reason));
    } finally {
      if (current.current === context) setBusy(undefined);
    }
  };
  const items = deduplicateAutofill(
    (value?.status.items || [])
      .slice()
      .sort((a, b) =>
        compareScopedAutofill(a, b, {
          scope,
          origin: targetOrigin,
        }),
      )
      .filter(
        (item) =>
          ['login', 'profile', 'payment', 'knowledge'].includes(item.kind) &&
          `${item.title} ${item.username} ${item.origin} ${item.scope ? sourceGroups.get(item.scope)?.name || '' : 'Browser data'} ${item.scope ? (sourceGroups.get(item.scope)?.slug ? `@${sourceGroups.get(item.scope)!.slug}` : '') : ''}`
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
      ),
    (item) => item.dedupeKey,
  );
  const suggested = items.filter(matches);
  const other = items.filter((item) => !matches(item));
  const savedExpanded = !!query.trim() || (showSaved ?? !suggested.length);
  const section = (title: string, records: VaultSummary[]) => {
    const sources = new Map<string, VaultSummary[]>();
    records.forEach((item) => {
      const key = item.scope || '';
      const entries = sources.get(key) || [];
      entries.push(item);
      sources.set(key, entries);
    });
    return (
      <section className="autofill-section" aria-label={title}>
        <h3>
          {title}
          <small>{records.length}</small>
        </h3>
        {Array.from(sources, ([source, entries]) => {
          const group = sourceGroups.get(source);
          const name = source ? group?.name || 'Saved group' : 'Browser data';
          return (
            <section
              className="autofill-source"
              key={source}
              aria-label={`${title}: ${name}${group?.slug ? ` @${group.slug}` : ''}`}
            >
              <h4
                className="autofill-source-heading"
                title={`${name}${group?.slug ? ` @${group.slug}` : ''}`}
              >
                {group && <GroupIcon item={group.tab} tabs={tabs} />}
                <span>
                  <strong>{name}</strong>
                  {group?.slug && <small>@{group.slug}</small>}
                </span>
              </h4>
              {entries.map((item) => {
                const canFill =
                  !!targetCurrent &&
                  !groupLocked &&
                  !!value?.status.enabled &&
                  !!value.status.autofill;
                return (
                  <div
                    className="autofill-record"
                    key={item.id}
                    data-pending={busy === item.id || undefined}
                  >
                    <button
                      type="button"
                      className="autofill-record-primary"
                      disabled={!canFill || !!busy}
                      onClick={() => {
                        void fill(item);
                      }}
                      title={
                        canFill
                          ? `Fill ${item.title}`
                          : 'Open a web page to fill this item'
                      }
                    >
                      <KeyRound size={17} aria-hidden="true" />
                      <span className="autofill-record-copy">
                        <strong>{item.title}</strong>
                        <span title={autofillLabels(item.fieldNames, item.kind)}>
                          {item.username ? `${item.username} · ` : ''}
                          {autofillLabels(item.fieldNames, item.kind)}
                        </span>
                      </span>
                    </button>
                    {canFill && (
                      <ChromeIconButton
                        className="workspace-row-action autofill-record-action"
                        icon={busy === item.id ? LoaderCircle : TextCursorInput}
                        label={`Fill ${item.title}`}
                        disabled={!!busy}
                        onClick={() => {
                          void fill(item);
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </section>
          );
        })}
      </section>
    );
  };
  const headerActions = (
    <>
      <GroupPicker
        label="Autofill group"
        value={selection}
        onChange={setSelection}
        disabled={!!busy}
        options={groupOptions}
      />
      <ChromeIconButton
        icon={Plus}
        label="Add new"
        disabled={!!busy || groupLocked}
        onClick={() => {
          void browser.preferences('open', {
            section: 'passwords',
            personalDataScope: scope || 'browser',
            personalDataAction: 'add',
          }).catch((reason) => setError(cleanError(reason)));
        }}
      />
      <ChromeIconButton
        icon={Settings2}
        label="Manage Personal Data"
        onClick={manage}
      />
    </>
  );
  return (
    <div
      className={`autofill-panel${renderHeader ? '' : ' assistant-page-body-wide'}`}
      aria-label="Autofill workspace"
    >
      {renderHeader ? (
        renderHeader(headerActions)
      ) : (
        <AssistantPageHeader edgeToEdge>
          <span className="autofill-panel-title">Autofill</span>
          {headerActions}
        </AssistantPageHeader>
      )}
      <div className="autofill-panel-body">
        <TextField.Root
          size="2"
          placeholder="Search saved items…"
          aria-label="Search Autofill"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        >
          <TextField.Slot>
            <Search size={16} />
          </TextField.Slot>
        </TextField.Root>
        <p className="autofill-page-label" title={currentURL}>
          {targetCurrent
            ? personalDataWebsiteOrigin(target!.url)
            : 'Open a web page to fill a form'}
        </p>
        {error && (
          <div role="alert" className="autofill-panel-error">
            {error}
            <button
              type="button"
              onClick={() => setRevision((value) => value + 1)}
            >
              Try again
            </button>
          </div>
        )}
        {notice && <p role="status">{notice}</p>}
        {loading && !value && <p role="status">Loading saved items…</p>}
        {groupLocked ? (
          <EmptyState
            icon={<KeyRound size={24} />}
            title="Group locked"
            description="Unlock this group to use its saved information."
          />
        ) : value && (!value.status.enabled || !value.status.autofill) ? (
          <EmptyState
            title="Autofill is turned off"
            description="Enable Autofill in Personal Data to fill forms."
            action={{ label: 'Open Personal Data', onClick: manage }}
          />
        ) : value && !items.length ? (
          <EmptyState
            icon={<KeyRound size={24} />}
            title={query ? 'No matching items' : 'No saved items'}
            description={
              query
                ? 'Try a different name, account or website.'
                : 'Add a login or profile in Personal Data to fill forms quickly.'
            }
            action={
              query
                ? undefined
                : {
                    label:
                      value.status.metadataReady === false
                        ? 'Unlock Personal Data'
                        : 'Add saved information',
                    onClick: manage,
                  }
            }
          />
        ) : (
          <>
            {suggested.length
              ? section('Suggestions for this page', suggested)
              : value && (
                  <p className="autofill-no-suggestions">
                    No saved items match this page.
                  </p>
                )}
            {other.length > 0 && (
              <div className="autofill-saved-disclosure">
                <button
                  type="button"
                  className="autofill-saved-toggle"
                  aria-expanded={savedExpanded}
                  aria-controls={savedItemsId}
                  onClick={() => setShowSaved(!savedExpanded)}
                >
                  <ChevronRight size={14} aria-hidden="true" />
                  <span>Saved items</span>
                  <small>{other.length}</small>
                </button>
                <div id={savedItemsId} hidden={!savedExpanded}>
                  {savedExpanded && section('Saved items', other)}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function cleanError(reason: unknown) {
  return (
    reason instanceof Error
      ? reason.message
      : 'Autofill could not load. Try again.'
  ).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}
