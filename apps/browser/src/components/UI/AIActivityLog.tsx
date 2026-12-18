/* eslint-disable react/require-default-props */
import { CSSProperties, useEffect, useRef, useState } from 'react';
import { Bug, Copy, Search, Trash2, X } from 'lucide-react';
import {
  AIActivityLogEntry,
  AI_ACTIVITY_ALLOWANCE_LABELS,
  mergeAIActivityLog,
} from '../../browser/aiActivityLog';

/** Sensitive actions that ran without a prompt: the ones worth reviewing. */
export const doneWithoutAsking = (entry: AIActivityLogEntry) =>
  !!entry.sensitive && entry.status !== 'cancelled' && (entry.allowedBy === 'automatic' || entry.allowedBy === 'trusted');
const dayLabel = (time: number, now = new Date()) => {
  const day = new Date(time);
  const start = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const difference = Math.round((start(now) - start(day)) / 86400000);
  if (difference === 0) return 'Today';
  if (difference === 1) return 'Yesterday';
  return day.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
};
const targetLine = (entry: AIActivityLogEntry) =>
  [entry.groupName, entry.tabName, entry.site].filter(Boolean).join(' · ');
import { SidebarResizeHandle } from './SidebarResizeHandle';
import { EmptyState } from './EmptyState';
import { frameResizeObserver } from '../../utils/frameResizeObserver';

export function AIActivityLog({
  open,
  onClose,
  onFocusTab,
}: {
  open: boolean;
  onClose: () => void;
  onFocusTab?: (id: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [entries, setEntries] = useState<AIActivityLogEntry[]>([]);
  const clearedThrough = useRef(0);
  const mounted = useRef(false);
  const [clearing, setClearing] = useState(false);
  const [debugCapture, setDebugCapture] = useState(false);
  const [changingDebug, setChangingDebug] = useState(false);
  const debugEnabled = useRef(false);
  const debugRevision = useRef(0);
  const safeEntry = (entry: AIActivityLogEntry) => {
    if (debugEnabled.current) return entry;
    const {debug: _debug, ...metadata} = entry;
    return metadata;
  };
  const applyDebug = (enabled: boolean) => {
    debugRevision.current++;
    debugEnabled.current = enabled;
    setDebugCapture(enabled);
    if (!enabled) setEntries(current => current.map(safeEntry));
  };
  const applyClear = (through: number) => {
    clearedThrough.current = Math.max(clearedThrough.current, through);
    setEntries((current) => current.filter((entry) => entry.id > clearedThrough.current));
  };
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [height, setHeight] = useState(() => {
    const saved = Number(localStorage.getItem('kudium-ai-log-height'));
    return Number.isFinite(saved) && saved >= 96 ? Math.min(saved, 600) : 220;
  });
  const [maximum, setMaximum] = useState(400);
  const [resizing, setResizing] = useState(false);
  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    const liveIds = new Set<number>();
    let snapshotPending = true;
    const cleanup = window.electron.ai.onActivityLog?.((entry) => {
      if (active && entry.id > clearedThrough.current) {
        if (snapshotPending) liveIds.add(entry.id);
        setEntries((current) => mergeAIActivityLog(current, [safeEntry(entry)]));
      }
    });
    const clearCleanup = window.electron.ai.onActivityLogCleared?.((through) => {
      if (active) applyClear(through);
    });
    const debugCleanup = window.electron.ai.onActivityDebug?.(enabled => {
      if (active) applyDebug(enabled);
    });
    const initialDebugRevision = debugRevision.current;
    const initialDebug = Promise.resolve(window.electron.ai.activityDebug?.() ?? false)
      .then(enabled => { if (active && debugRevision.current === initialDebugRevision) applyDebug(enabled); });
    Promise.all([window.electron.ai.activityLog?.() ?? [], initialDebug])
      .then(([value]) => {
        if (active) setEntries((current) => mergeAIActivityLog(current.filter((entry) => liveIds.has(entry.id)), value.filter((entry) => entry.id > clearedThrough.current).map(safeEntry)));
      })
      .catch(() => {
        if (active)
          setError('Activity could not be loaded. Close and reopen to retry.');
      })
      .finally(() => {
        snapshotPending = false;
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      cleanup?.();
      clearCleanup?.();
      debugCleanup?.();
    };
  }, [open]);
  useEffect(() => {
    if (!open || !root.current?.parentElement) return undefined;
    const parent = root.current.parentElement;
    const update = () =>
      setMaximum(Math.max(96, Math.floor(parent.clientHeight * 0.6)));
    update();
    const observer = frameResizeObserver(update);
    observer.observe(parent);
    return () => observer.disconnect();
  }, [open]);
  const search = query.trim().toLowerCase();
  const visible = entries.filter(
    (entry) =>
      (filter === 'all' ||
        (filter === 'errors'
          ? entry.status === 'failed'
          : filter === 'unasked'
          ? doneWithoutAsking(entry)
          : filter === 'approved'
          ? entry.allowedBy === 'approved'
          : entry.source === filter)) &&
      (!search ||
        [entry.summary, entry.agent, entry.groupName, entry.tabName, entry.site, entry.target]
          .some((value) => value?.toLowerCase().includes(search))),
  );
  const clear = async () => {
    setClearing(true);
    setError('');
    try {
      const through = await window.electron.ai.clearActivityLog();
      if (mounted.current) applyClear(through);
    } catch {
      if (mounted.current) setError('Could not clear activity. Try again.');
    } finally {
      if (mounted.current) setClearing(false);
    }
  };
  const toggleDebug = async () => {
    const revision = debugRevision.current;
    setChangingDebug(true);
    setError('');
    try {
      const enabled = await window.electron.ai.activityDebug(!debugEnabled.current);
      if (mounted.current && debugRevision.current <= revision + 1) applyDebug(enabled);
    } catch {
      if (mounted.current) setError('Could not change debug capture. Try again.');
    } finally {
      if (mounted.current) setChangingDebug(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        visible.map((entry) => JSON.stringify(entry)).join('\n'),
      );
    } catch {
      setError('Could not copy activity.');
    }
  };
  return (
    <div
      ref={root}
      hidden={!open}
      className={`ai-activity-log${resizing ? ' resizing' : ''}`}
      id="ai-chat-activity-log"
      role="region"
      aria-label="AI activity log"
      style={
        {
          height: 'var(--ai-log-height)',
          '--ai-log-height': `${Math.min(height, maximum)}px`,
        } as CSSProperties
      }
    >
      <SidebarResizeHandle
        side="right"
        axis="vertical"
        className="developer-terminal-resize"
        label="Resize activity log"
        width={Math.min(height, maximum)}
        minWidth={96}
        maxWidth={maximum}
        resetWidth={220}
        step={20}
        liveResize={{ target: root, property: '--ai-log-height' }}
        onResizingChange={setResizing}
        onChange={(value) => {
          setHeight(value);
          localStorage.setItem('kudium-ai-log-height', String(value));
        }}
      />
      <div className="ai-activity-log-toolbar">
        <strong>Activity</strong>
        <select
          aria-label="Filter AI activity"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
        >
          <option value="all">All</option>
          <option value="unasked">Done without asking</option>
          <option value="approved">Approved by you</option>
          <option value="internal">Internal</option>
          <option value="external">External</option>
          <option value="errors">Errors</option>
        </select>
        <label className="ai-activity-log-search">
          <Search size={12} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search"
            aria-label="Search AI activity"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <span className="ai-activity-log-count" aria-label={`${visible.length} entries`}>{visible.length}</span>
        <button type="button" aria-label="Debug capture" aria-pressed={debugCapture}
          title={debugCapture ? 'Disable debug capture and remove captured inputs' : 'Capture redacted tool inputs and scripts for this window'}
          disabled={changingDebug || !window.electron.ai.activityDebug} onClick={toggleDebug}>
          <Bug size={14} />
        </button>
        <button
          type="button"
          aria-label="Copy activity log"
          title="Copy log"
          disabled={!visible.length}
          onClick={copy}
        >
          <Copy size={14} />
        </button>
        <button
          type="button"
          aria-label="Clear activity log"
          title="Clear log"
          disabled={!entries.length || clearing}
          onClick={clear}
        >
          <Trash2 size={14} />
        </button>
        <button
          type="button"
          aria-label="Hide activity log"
          title="Hide activity"
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </div>
      <div
        className="ai-activity-log-list"
        role="log"
        aria-label="AI tool activity"
      >
        {debugCapture && <p className="ai-activity-log-retention">Debug capture is on. Inputs and script literals are redacted. Review before copying; turning capture off removes captured inputs.</p>}
        {error && <p role="alert">{error}</p>}
        {!visible.length && !error && (
          <EmptyState
            title={loading ? 'Loading activity…' : 'No activity yet'}
            description={entries.length ? 'Nothing matches this filter.' : 'Internal and external AI actions appear here and are kept after you quit.'}
          />
        )}
        {visible.length > 100 && (
          <p className="ai-activity-log-retention">
            Latest 100 of {visible.length}. Copy log includes all retained
            entries.
          </p>
        )}
        {visible
          .slice(-100)
          .reverse()
          .map((entry, index, list) => {
            const day = dayLabel(entry.time);
            const newDay = index === 0 || dayLabel(list[index - 1].time) !== day;
            const unasked = doneWithoutAsking(entry);
            const where = targetLine(entry);
            return (
              <div key={entry.id}>
                {newDay && <h4 className="ai-activity-log-day">{day}</h4>}
                <details className="ai-activity-log-entry" data-status={entry.status}>
                  <summary>
                    <span className="ai-activity-log-status" title={entry.status} aria-label={entry.status} />
                    <span className="ai-activity-log-summary">
                      <span>{entry.summary}</span>
                      {where && <small className="ai-activity-log-target" title={where}>{where}</small>}
                    </span>
                    {unasked && <span className="ai-activity-log-badge" title="Ran without asking">Auto</span>}
                    <time dateTime={new Date(entry.time).toISOString()}>
                      {new Date(entry.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </time>
                  </summary>
                  <div className="ai-activity-log-details">
                    <dl>
                      <dt>By</dt>
                      <dd>{entry.agent} · {entry.source === 'external' ? 'External' : 'Internal'}</dd>
                      {entry.allowedBy && (<><dt>Allowed</dt><dd>{AI_ACTIVITY_ALLOWANCE_LABELS[entry.allowedBy]}</dd></>)}
                      {entry.files?.length ? (<><dt>Files</dt><dd>{entry.files.join(', ')}</dd></>) : null}
                      <dt>Result</dt>
                      <dd>
                        {{ running: 'Running', completed: 'Done', failed: 'Failed', cancelled: 'Stopped' }[entry.status]}
                        {entry.durationMs !== undefined ? ` · ${entry.durationMs < 1000 ? `${entry.durationMs} ms` : `${(entry.durationMs / 1000).toFixed(1)} s`}` : ''}
                        {' · '}
                        {new Date(entry.time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'medium' })}
                      </dd>
                    </dl>
                    {entry.tabId && (
                      <button type="button" className="ai-activity-log-open" onClick={() => onFocusTab?.(entry.tabId!)} disabled={!onFocusTab}>
                        Go to tab
                      </button>
                    )}
                    <details className="ai-activity-log-technical">
                      <summary>Technical details</summary>
                      <pre>{JSON.stringify((({debug: _debug, ...metadata}) => metadata)(entry), null, 2)}</pre>
                      {entry.debug && <details><summary>Captured inputs (redacted)</summary>
                        <pre>{entry.debug.arguments}</pre>
                        {entry.debug.script && <><strong>Script (literal values redacted)</strong><pre>{entry.debug.script}</pre></>}
                      </details>}
                    </details>
                  </div>
                </details>
              </div>
            );
          })}
      </div>
    </div>
  );
}
