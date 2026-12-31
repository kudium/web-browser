import { openActivityDestination } from '../../browser/activity';
import { useAssistantPanelVisible } from './AssistantPanelContext';
import { Popover, SegmentedControl, Select, Switch, Text } from '@radix-ui/themes';
import { memo, useCallback, useEffect, useId, useRef, useState } from 'react';
import type { RefObject } from 'react';
import {
  Copy,
  Trash2,
  Power,
  Sparkles,
  ChevronDown,
  Settings2,
  Code2,
  Play,
  ArrowUpRight,
} from 'lucide-react';
import {
  activitySounds,
  validActivitySound,
  ActivitySoundName,
} from '../../browser/activitySound';
import { AssistantPageHeader } from './AssistantPageHeader';
import { PreferenceHint } from './PreferenceHint';
import { ChromeIconButton } from './ChromeIconButton';
import { browser } from '../../browser/client';
import { AppIcon } from './AppIcon/AppIcon';
import { tabSnapshot } from '../../utils/tabSnapshot';
import type { IApp } from '../../types';
import { loginProfileKey } from '../../utils/groups';
import { savedSiteIcon } from '../../utils/siteIcon';
import type {
  BrowserActivity,
  HookActivityTrigger,
} from '../../browser/activity';

/** Rows drawn at first and added by Show more. */
const PAGE_SIZE = 100;
// Building a formatter costs far more than using one.
const shortDate = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
});
const dateTime = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'short',
  timeStyle: 'medium',
});

function hookSource(trigger: HookActivityTrigger, tabs: readonly IApp[]) {
  return tabs.find(
    (tab) =>
      !tab.archived &&
      loginProfileKey(tab) === trigger.profile &&
      (trigger.sourceId
        ? tab.id === trigger.sourceId
        : tab.url.startsWith(`${trigger.origin}/`))
  );
}
function activitySiteIcon(entry: BrowserActivity, tabs: readonly IApp[]) {
  const source = entry.trigger ? hookSource(entry.trigger, tabs) : undefined;
  if (source?.icon) return source.icon;
  return savedSiteIcon(
    tabs as IApp[],
    entry.trigger?.origin || entry.url || '',
    entry.trigger?.profile
  );
}

function activityTime(timestamp: number) {
  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
  if (minutes < 1) return 'Now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  return shortDate.format(timestamp);
}

interface ActivityRowActions {
  open: (entry: BrowserActivity) => void;
  showHook: (entry: BrowserActivity) => void;
  copy: (entry: BrowserActivity) => void;
  disableHook: (entry: BrowserActivity) => void;
  remove: (entry: BrowserActivity) => void;
}

/** Rows redraw only when something they show changes. */
const ActivityRow = memo(function ActivityRow({
  entry,
  time,
  tabs,
  selected,
  hookDisabled,
  actions,
}: {
  entry: BrowserActivity;
  time: string;
  tabs: readonly IApp[];
  selected: boolean;
  hookDisabled: boolean;
  actions: RefObject<ActivityRowActions | null>;
}) {
  const site = entry.hookRun && entry.trigger?.origin.replace(/^https?:\/\//, '');
  const title = site || entry.title;
  return (
    <article
      id={`activity-${entry.id}`}
      className={`activity-item${
        selected ? ' activity-selected' : ''
      }`}
    >
      <button
        type="button"
        className="activity-summary"
        aria-label={title}
        onClick={() => actions.current?.open(entry)}
        aria-expanded={
          entry.noteId || entry.url ? undefined : selected
        }
      >
        {entry.source === 'hook' && (
          <span
            className="activity-site-icon"
            title={entry.trigger?.origin}
            aria-hidden="true"
          >
            <AppIcon icon={activitySiteIcon(entry, tabs)} title="" />
          </span>
        )}
        <span className="activity-title">{title}</span>
        {!entry.asRead && (
          <span
            className="notes-unread-dot"
            aria-label="Unread activity"
          />
        )}
        <time
          dateTime={new Date(entry.createdAt).toISOString()}
          title={dateTime.format(entry.createdAt)}
        >
          {time}
        </time>
      </button>
      <p className="activity-message">{site ? entry.title : entry.message}</p>
      <div className="activity-actions">
        {entry.source === 'hook' && entry.trigger ? (
          <button
            type="button"
            className="activity-source activity-source-link"
            title={`${entry.trigger.hookName} · ${entry.trigger.origin}`}
            aria-label={`Open hook: ${entry.trigger.hookName}`}
            onClick={() => actions.current?.showHook(entry)}
          >
            <Code2 size={12} aria-hidden="true" />
            Page hook
          </button>
        ) : (
          <small className="activity-source">
            {entry.source === 'hook' ? 'Page hook' : 'Assistant'}
          </small>
        )}
        {(entry.noteId || entry.url) && (
          <span className="activity-destination">
            {entry.noteId ? 'Note' : 'Page'}
          </span>
        )}
        <ChromeIconButton
          icon={Copy}
          label="Copy link"
          className="activity-copy"
          onClick={() => actions.current?.copy(entry)}
        />
        {entry.trigger && !entry.hookRun && (
          <ChromeIconButton
            icon={Power}
            label={
              hookDisabled ? 'Hook disabled' : 'Disable hook'
            }
            className="activity-disable"
            disabled={hookDisabled}
            onClick={() => actions.current?.disableHook(entry)}
          />
        )}
        <ChromeIconButton
          icon={Trash2}
          label="Delete activity"
          className="activity-delete"
          onClick={() => actions.current?.remove(entry)}
        />
      </div>
    </article>
  );
});

export function ActivityPage({
  active: requestedActive,
  onAskAI,
}: {
  active: boolean;
  onAskAI?: () => void;
}) {
  const panelVisible = useAssistantPanelVisible();
  const active = requestedActive && panelVisible;
  const [history, setHistory] = useState<BrowserActivity[]>([]);
  const [hookRuns, setHookRuns] = useState(false);
  const entries = history.filter(entry => !!entry.hookRun === hookRuns);
  const body = useRef<HTMLDivElement>(null);
  const revision = useRef(0);
  const [selected, setSelected] = useState<string>();
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [showExample, setShowExample] = useState(false);
  const soundId = useId();
  const [soundName, setSoundName] = useState<ActivitySoundName>('system');
  const notificationsId = useId();
  const [notifications, setNotifications] = useState(false);
  const toastsId = useId();
  const [toasts, setToasts] = useState(false);
  const [sound, setSound] = useState(false);
  const [soundReady, setSoundReady] = useState(false);
  const [savingSound, setSavingSound] = useState(false);
  useEffect(() => {
    let disposed = false;
    const load = async () => {
      try {
        const preferences = await browser.preferences('get');
        if (!disposed) {
          setSound(preferences.activitySound);
          setSoundName(preferences.activitySoundName || 'system');
          setNotifications(preferences.activityNotifications);
          setToasts(preferences.activityToasts === true);
          setSoundReady(true);
        }
      } catch {
        /* Activity remains usable if preferences are unavailable. */
      }
    };
    load();
    return () => {
      disposed = true;
    };
  }, []);
  const [disabledTriggers, setDisabledTriggers] = useState<string[]>([]);
  const target = useRef<string | undefined>(undefined);
  const refresh = useCallback(async () => {
    if (!window.electron.activity) return;
    const request = ++revision.current;
    try {
      const next: BrowserActivity[] =
        (await window.electron.activity({ action: 'list' })) || [];
      if (request !== revision.current) return;
      setLoaded(true);
      setError(previous => previous === 'Activity is unavailable.' ? '' : previous);
      const linked = target.current && next.find(entry => entry.id === target.current);
      if (linked) setHookRuns(!!linked.hookRun);
      // Only its read state changes once an entry exists, so keep known ones.
      setHistory((previous) => {
        const known = new Map(previous.map((entry) => [entry.id, entry]));
        return next.map((entry) => {
          const old = known.get(entry.id);
          return old?.asRead === entry.asRead ? old : entry;
        });
      });
    } catch {
      if (request === revision.current) setError('Activity is unavailable.');
    }
  }, []);
  const read = useCallback(
    async (id: string) => {
      try {
        await window.electron.activity({ action: 'read', id });
        setSelected(id);
        setError('');
        await refresh();
      } catch {
        setError('Activity could not be opened.');
      }
    },
    [refresh]
  );
  useEffect(() => {
    if (!active) return undefined;
    refresh();
    return window.electron.onActivityChanged?.(refresh, hookRuns);
  }, [active, refresh, hookRuns]);
  useEffect(() => {
    const open = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (typeof id !== 'string') return;
      target.current = id;
      read(id);
    };
    window.addEventListener('kudiumbrowser-open-activity', open);
    return () => {
      window.removeEventListener('kudiumbrowser-open-activity', open);
    };
  }, [refresh, read]);
  useEffect(() => {
    if (!active || !target.current) return;
    const row = document.getElementById(`activity-${target.current}`);
    if (!row) return;
    target.current = undefined;
    row.scrollIntoView?.({ block: 'nearest' });
  }, [active, history, hookRuns, selected]);
  const [limit, setLimit] = useState(PAGE_SIZE);
  // A linked entry is always drawn, however old it is.
  const shown = entries.slice(
    0,
    Math.max(limit, entries.findIndex((entry) => entry.id === selected) + 1)
  );
  const tabs = tabSnapshot();
  const rowActions = useRef<ActivityRowActions>(null);
  rowActions.current = {
    open: (entry) => {
      if (entry.noteId || entry.url) {
        if (!entry.asRead) read(entry.id);
        openActivityDestination(entry);
      } else if (selected === entry.id) setSelected(undefined);
      else read(entry.id);
    },
    showHook: ({ trigger }) => {
      const source = trigger && hookSource(trigger, tabSnapshot());
      if (!source) {
        setError(
          'The source tab is closed. Reopen its page to manage this hook.'
        );
        return;
      }
      browser.command({
        id: source.id,
        action: 'open-site-developer',
        url: trigger.origin,
        hookId: trigger.hookId,
      });
    },
    copy: async (entry) => {
      try {
        await navigator.clipboard.writeText(
          `#kudiumbrowser-activity-${entry.id}`
        );
      } catch {
        setError('Link could not be copied.');
      }
    },
    disableHook: async (entry) => {
      try {
        await window.electron.activity({ action: 'disableHook', id: entry.id });
        setDisabledTriggers((previous) => [...previous, entry.id]);
        setError('');
      } catch {
        setError('The triggering hook could not be disabled.');
      }
    },
    remove: async (entry) => {
      try {
        await window.electron.activity({ action: 'delete', id: entry.id });
        if (selected === entry.id) setSelected(undefined);
        setError('');
        await refresh();
      } catch {
        setError('Activity could not be deleted.');
      }
    },
  };
  return (
    <section className="activity-page" aria-label="Activity workspace">
      <AssistantPageHeader className="activity-heading">
        <h2>Activity</h2>
        <div className="activity-heading-actions">
          {!hookRuns && <button
            type="button"
            className="activity-read-all"
            disabled={!entries.some((entry) => !entry.asRead)}
            onClick={async () => {
              try {
                await window.electron.activity({ action: 'readAll' });
                await refresh();
              } catch {
                setError('Activity could not be marked read.');
              }
            }}
          >
            Mark all read
          </button>}
          <button
            type="button"
            className="activity-read-all"
            disabled={!entries.length || clearing}
            onClick={async () => {
              setClearing(true);
              try {
                await window.electron.activity({ action: 'clearAll', ...(hookRuns && { hookRuns: true }) });
                setSelected(undefined);
                target.current = undefined;
                setDisabledTriggers([]);
                setError('');
                await refresh();
              } catch {
                setError('Activity could not be cleared.');
              } finally {
                setClearing(false);
              }
            }}
          >
            {hookRuns ? 'Clear runs' : 'Clear all'}
          </button>
        </div>
        <Popover.Root>
          <Popover.Trigger>
            <ChromeIconButton icon={Settings2} label="Activity settings" />
          </Popover.Trigger>
          <Popover.Content width="250px" className="activity-settings-popover">
            <h3>Activity settings</h3>
            <div className="activity-sound-setting">
              <Text as="label" htmlFor={soundId}>
                Notification sound
              </Text>
              <div className="activity-setting-controls">
                <PreferenceHint label="Notification sound">
                  <p>Play the selected sound for new unread activity.</p>
                </PreferenceHint>
                <Switch
                  id={soundId}
                  size="1"
                  checked={sound}
                  disabled={!soundReady || savingSound}
                  onCheckedChange={async (checked) => {
                    setSavingSound(true);
                    try {
                      const preferences = await browser.preferences('update', {
                        activitySound: checked,
                      });
                      setSound(preferences.activitySound);
                      setNotifications(preferences.activityNotifications);
                      setToasts(preferences.activityToasts === true);
                      setError('');
                    } catch {
                      setError('Sound preference could not be saved.');
                    } finally {
                      setSavingSound(false);
                    }
                  }}
                />
              </div>
            </div>
            <div className="activity-sound-picker">
              <Select.Root
                value={
                  window.electron.platform === 'darwin'
                    ? soundName
                    : 'system'
                }
                disabled={!soundReady || savingSound}
                onValueChange={async (value) => {
                  if (!validActivitySound(value)) return;
                  setSavingSound(true);
                  try {
                    const preferences = await browser.preferences('update', {
                      activitySoundName: value,
                    });
                    setSoundName(preferences.activitySoundName);
                    setError('');
                  } catch {
                    setError('Sound selection could not be saved.');
                  } finally {
                    setSavingSound(false);
                  }
                }}
              >
                <Select.Trigger aria-label="Activity sound" variant="surface" />
                <Select.Content>
                  {Object.entries(activitySounds)
                    .filter(
                      ([value]) =>
                        window.electron.platform === 'darwin' ||
                        value === 'system'
                    )
                    .map(([value, label]) => (
                      <Select.Item key={value} value={value}>
                        {label}
                      </Select.Item>
                    ))}
                </Select.Content>
              </Select.Root>
              <ChromeIconButton
                icon={Play}
                label="Preview sound"
                className="activity-sound-preview"
                disabled={!soundReady || savingSound}
                onClick={async () => {
                  try {
                    await window.electron.activity({ action: 'testSound' });
                  } catch {
                    setError('Sound could not be played.');
                  }
                }}
              />
            </div>
            <div className="activity-sound-setting activity-banner-setting">
              <Text as="label" htmlFor={toastsId}>Browser toasts</Text>
              <div className="activity-setting-controls">
                <PreferenceHint label="Browser toasts">
                  <p>Show a toast for new unread activity. Dismiss or use its action to mark it read. Automatic expiry keeps it unread.</p>
                </PreferenceHint>
                <Switch id={toastsId} size="1" checked={toasts} disabled={!soundReady || savingSound}
                  onCheckedChange={async checked => {
                    setSavingSound(true);
                    try {
                      const preferences = await browser.preferences('update', {activityToasts:checked});
                      setToasts(preferences.activityToasts === true);
                      setError('');
                    } catch { setError('Toast preference could not be saved.'); }
                    finally { setSavingSound(false); }
                  }} />
              </div>
            </div>
            <div className="activity-sound-setting activity-banner-setting">
              <Text as="label" htmlFor={notificationsId}>
                System notifications
              </Text>
              <div className="activity-setting-controls">
                <PreferenceHint label="System notifications">
                  <p>
                    Show banners for new unread activity. Allow Kudium
                    notifications in your system settings.
                  </p>
                </PreferenceHint>
                <Switch
                  id={notificationsId}
                  size="1"
                  checked={notifications}
                  disabled={!soundReady || savingSound}
                  onCheckedChange={async (checked) => {
                    setSavingSound(true);
                    try {
                      const preferences = await browser.preferences('update', {
                        activityNotifications: checked,
                      });
                      setNotifications(preferences.activityNotifications);
                      setToasts(preferences.activityToasts === true);
                      setError('');
                    } catch {
                      setError('Notification preference could not be saved.');
                    } finally {
                      setSavingSound(false);
                    }
                  }}
                />
              </div>
            </div>
          </Popover.Content>
        </Popover.Root>
      </AssistantPageHeader>
      <SegmentedControl.Root
        size="1"
        className="activity-views"
        aria-label="Activity view"
        value={hookRuns ? 'runs' : 'updates'}
        disabled={clearing}
        onValueChange={value => {
          target.current = undefined;
          setSelected(undefined);
          setError('');
          setLimit(PAGE_SIZE);
          setHookRuns(value === 'runs');
          if (body.current) body.current.scrollTop = 0;
        }}
      >
        <SegmentedControl.Item value="updates">Updates</SegmentedControl.Item>
        <SegmentedControl.Item value="runs">Hook runs</SegmentedControl.Item>
      </SegmentedControl.Root>
      <div className="activity-page-body" ref={body} aria-busy={!loaded && !error}>
      {error && <p role="alert">{error}</p>}
      {loaded && hookRuns && !entries.length && !error && (
        <div className="activity-empty">
          <h3>No hook runs yet</h3>
          <p>Successful page hook runs appear here. Failures stay in Updates.</p>
        </div>
      )}
      {loaded && !hookRuns && !entries.length && !error && (
        <div className="activity-empty">
          <h3>No activity yet</h3>
          <p>Get updates from your pages with a hook.</p>
          <div className="activity-empty-actions">
            {onAskAI && (
              <button type="button" onClick={onAskAI}>
                <Sparkles size={14} />
                Ask AI to set up
              </button>
            )}
            <button
              type="button"
              aria-expanded={showExample}
              aria-controls="activity-hook-example"
              onClick={() => setShowExample((shown) => !shown)}
            >
              {showExample ? 'Hide example' : 'View how'}
              <ChevronDown
                size={12}
                className={
                  showExample
                    ? 'activity-example-chevron open'
                    : 'activity-example-chevron'
                }
              />
            </button>
            <a
              href="https://browser.kudium.com/docs/notes-and-activity"
              target="_blank"
              rel="noopener noreferrer"
            >
              Hook guide <ArrowUpRight size={13} aria-hidden="true" />
            </a>
          </div>
          {showExample && (
            <div id="activity-hook-example" className="activity-empty-example">
              <p>
                Add this to a page hook and enable it. Hooks run while their
                page is loaded. The URL links the alert back to this page.
              </p>
              <pre aria-label="Hook activity example">
                <code className="language-javascript">
                  <span className="hljs-keyword">await</span>
                  {' context.activity.'}
                  <span className="hljs-title">create</span>
                  {'({\n  '}
                  <span className="hljs-attr">title</span>
                  {': '}
                  <span className="hljs-string">
                    &quot;Something changed&quot;
                  </span>
                  {',\n  '}
                  <span className="hljs-attr">message</span>
                  {': '}
                  <span className="hljs-string">
                    &quot;Here’s what’s new.&quot;
                  </span>
                  {',\n  '}
                  <span className="hljs-attr">url</span>
                  {': location.href\n});'}
                </code>
              </pre>
            </div>
          )}
        </div>
      )}
      <div className="activity-list">
        {shown.map((entry) => (
          <ActivityRow
            key={entry.id}
            entry={entry}
            time={activityTime(entry.createdAt)}
            tabs={tabs}
            selected={selected === entry.id}
            hookDisabled={disabledTriggers.includes(entry.id)}
            actions={rowActions}
          />
        ))}
        {entries.length > shown.length && (
          <button
            type="button"
            className="activity-read-all activity-show-more"
            onClick={() => setLimit(shown.length + PAGE_SIZE)}
          >
            Show more
          </button>
        )}
      </div>
      </div>
    </section>
  );
}
