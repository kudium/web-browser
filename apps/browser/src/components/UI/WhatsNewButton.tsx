import { useState } from 'react';
import { X } from 'lucide-react';

const storageKey = 'kudiumbrowser-whats-new-seen';

export function WhatsNewButton({
  version,
  compact = false,
  onOpen,
}: {
  version: string;
  compact?: boolean;
  onOpen?: (url: string) => boolean;
}) {
  const [seen, setSeen] = useState(() => {
    try {
      return localStorage.getItem(storageKey) || '';
    } catch {
      return '';
    }
  });
  if (!version || seen === version) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(storageKey, version);
    } catch {
      /* Keep usable without storage. */
    }
    setSeen(version);
  };
  const open = () => {
    if (
      onOpen?.(
        `https://browser.kudium.com/whats-new#release-${encodeURIComponent(version)}`,
      )
    )
      dismiss();
  };
  return (
    <div className={`app-update-banner${compact ? ' app-update-compact' : ''}`}>
      <div className={compact ? undefined : 'app-update-reminder'}>
        <button
          type="button"
          className="app-update-button"
          title={`What’s New in ${version}`}
          aria-label={`What’s New in ${version}`}
          onClick={open}
        >
          <span className="app-update-copy">
            {compact ? 'New' : 'What’s New'}
          </span>
        </button>
        {!compact && (
          <button
            type="button"
            className="chrome-icon-button workspace-row-action app-update-dismiss"
            aria-label="Dismiss what’s new"
            title="Dismiss what’s new"
            onClick={dismiss}
          >
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}
