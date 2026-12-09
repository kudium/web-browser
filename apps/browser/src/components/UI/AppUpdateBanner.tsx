import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useAppUpdates } from '../../utils/useAppUpdates';
import { WhatsNewButton } from './WhatsNewButton';

const dismissalKey = 'kudiumbrowser-app-update-dismissed';
const dismissalEvent = 'kudiumbrowser-app-update-dismissed';
const dismissedVersion = () => {
  try {
    return localStorage.getItem(dismissalKey) || '';
  } catch {
    return '';
  }
};

export function AppUpdateBanner({
  compact = false,
  onWhatsNew,
}: {
  compact?: boolean;
  onWhatsNew?: (url: string) => boolean;
}) {
  const { state, busy, error, run } = useAppUpdates();
  const [dismissed, setDismissed] = useState(dismissedVersion);
  useEffect(() => {
    const dismissedHere = (event: Event) =>
      setDismissed((event as CustomEvent<string>).detail);
    const dismissedElsewhere = (event: StorageEvent) => {
      if (event.key === dismissalKey) setDismissed(event.newValue || '');
    };
    window.addEventListener(dismissalEvent, dismissedHere);
    window.addEventListener('storage', dismissedElsewhere);
    return () => {
      window.removeEventListener(dismissalEvent, dismissedHere);
      window.removeEventListener('storage', dismissedElsewhere);
    };
  }, []);
  if (state.status === 'unavailable') return null;
  if (
    !['available', 'downloading', 'ready', 'restarting'].includes(state.status)
  )
    return (
      <WhatsNewButton
        version={state.currentVersion}
        compact={compact}
        onOpen={onWhatsNew}
      />
    );
  const restarting = state.status === 'restarting';
  const reminder = state.version || `${state.currentVersion}:pending-update`;
  if (dismissed === reminder && !restarting) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(dismissalKey, reminder);
    } catch {
      /* Still dismiss for this session. */
    }
    setDismissed(reminder);
    window.dispatchEvent(new CustomEvent(dismissalEvent, { detail: reminder }));
  };
  const ready = state.status === 'ready';
  const downloading = state.status === 'downloading';
  const action = restarting
    ? 'Restarting browser…'
    : ready
      ? 'Restart to update'
      : downloading
        ? `Downloading${
            state.progress === undefined
              ? '…'
              : ` ${Math.round(state.progress)}%`
          }`
        : 'Download update';
  const title = restarting
    ? 'Applying update'
    : ready
      ? 'Update ready'
      : 'Update available';
  return (
    <div className={`app-update-banner${compact ? ' app-update-compact' : ''}`}>
      <div className={compact ? undefined : 'app-update-reminder'}>
        <button
          className="app-update-button"
          type="button"
          aria-label={`${title}. ${action}`}
          title={`${title}${
            state.version ? ` · ${state.version}` : ''
          }. ${action}${
            error || state.message ? `. ${error || state.message}` : ''
          }`}
          disabled={busy || downloading || restarting}
          onClick={() => void run(ready ? 'install' : 'download')}
        >
          <span
            className="app-update-copy"
            role={restarting ? 'status' : undefined}
            aria-live="polite"
          >
            {restarting && (
              <RefreshCw
                size={14}
                className="app-update-spinner"
                aria-hidden="true"
              />
            )}
            {compact ? (
              restarting ? (
                <span className="app-update-sr">Restarting browser…</span>
              ) : downloading ? (
                state.progress === undefined ? (
                  '…'
                ) : (
                  `${Math.round(state.progress)}%`
                )
              ) : (
                'New'
              )
            ) : ready || downloading || restarting ? (
              action
            ) : (
              title
            )}
          </span>
        </button>
        {!compact && !restarting && (
          <button
            type="button"
            className="chrome-icon-button workspace-row-action app-update-dismiss"
            aria-label="Dismiss update reminder"
            title="Dismiss update reminder"
            onClick={dismiss}
          >
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>
      {!compact && (error || state.message) && (
        <span className="app-update-error" role="status">
          {error || state.message}
        </span>
      )}
    </div>
  );
}
