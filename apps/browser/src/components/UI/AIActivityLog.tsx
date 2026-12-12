/* eslint-disable react/require-default-props */
import { CSSProperties, useEffect, useRef, useState } from 'react';
import { Bug, Copy, Trash2, X } from 'lucide-react';
import {
  AIActivityLogEntry,
  mergeAIActivityLog,
} from '../../browser/aiActivityLog';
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
  const visible = entries.filter(
    (entry) =>
      filter === 'all' ||
      (filter === 'errors'
        ? entry.status === 'failed'
        : entry.source === filter),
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
          <option value="internal">Internal</option>
          <option value="external">External</option>
          <option value="errors">Errors</option>
        </select>
        <span className="ai-activity-log-count">{visible.length}</span>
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
            description="Internal and external AI actions appear here."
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
          .map((entry) => (
            <details
              key={entry.id}
              className="ai-activity-log-entry"
              data-status={entry.status}
            >
              <summary>
                <span
                  className="ai-activity-log-status"
                  title={entry.status}
                  aria-label={entry.status}
                />
                <span className="ai-activity-log-summary">
                  <span>{entry.summary}</span>
                  {(entry.groupName || entry.tabName) && (
                    <small className="ai-activity-log-target" title={[entry.groupName, entry.tabName].filter(Boolean).join(' · ')}>
                      {[entry.groupName, entry.tabName].filter(Boolean).join(' · ')}
                    </small>
                  )}
                </span>
                <time dateTime={new Date(entry.time).toISOString()}>
                  {new Date(entry.time).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </time>
              </summary>
              <div className="ai-activity-log-details">
                <span>
                  {entry.source === 'external' ? 'External' : 'Internal'} ·{' '}
                  {entry.agent} · {entry.status}
                  {entry.durationMs !== undefined
                    ? ` · ${entry.durationMs} ms`
                    : ''}
                </span>
                {entry.tabId && (
                  <button
                    type="button"
                    onClick={() => onFocusTab?.(entry.tabId!)}
                    disabled={!onFocusTab}
                  >
                    Go to tab
                  </button>
                )}
                <pre>{JSON.stringify((({debug: _debug, ...metadata}) => metadata)(entry), null, 2)}</pre>
                {entry.debug && <details><summary>Captured inputs (redacted)</summary>
                  <pre>{entry.debug.arguments}</pre>
                  {entry.debug.script && <><strong>Script (literal values redacted)</strong><pre>{entry.debug.script}</pre></>}
                </details>}
              </div>
            </details>
          ))}
      </div>
    </div>
  );
}
