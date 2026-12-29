import { Button, IconButton, Popover } from '@radix-ui/themes';
import { ArrowDownToLine, ArrowUpRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { hasDownloadProgress, type DownloadRecord } from '../../browser/downloads';
import { Downloads } from '../View/Downloads/Downloads';

export function SpaceDownloadsButton({
  records,
  onOpen,
  unseenCount = 0,
  onViewed,
}: {
  records: DownloadRecord[];
  onOpen: () => void;
  unseenCount?: number;
  onViewed?: () => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) onViewed?.();
  }, [open, records, onViewed]);
  if (!records.some((record) => record.active || record.resuming || record.resumable || record.state === 'completed'))
    return null;
  const progressing = records.filter(hasDownloadProgress);
  const running = progressing.filter((record) => !record.paused);
  const active = running.length ? running : progressing;
  const unknown = active.some(
    (record) => record.totalBytes <= 0 || record.receivedBytes === 0,
  );
  const total = active.reduce((sum, record) => sum + record.totalBytes, 0);
  const received = active.reduce(
    (sum, record) => sum + Math.min(record.receivedBytes, record.totalBytes),
    0,
  );
  const progress = total > 0 ? Math.max(0, Math.min(1, received / total)) : 0;
  const label = active.length
    ? `Downloads — ${active.length} active${
        unknown ? '' : `, ${Math.round(progress * 100)}%`
      }${running.length ? '' : ', paused'}`
    : 'Downloads';
  return (
    <Popover.Root
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen && !open && unseenCount === 0) {
          onOpen();
          return;
        }
        setOpen(nextOpen);
      }}
    >
      <Popover.Trigger>
        <IconButton
          size="1"
          variant="ghost"
          className="space-downloads-button"
          aria-label={label}
          title={label}
        >
          <ArrowDownToLine size={14} aria-hidden="true" />
          {unseenCount > 0 && (
            <span
              className="system-space-download-badge"
              aria-label={`${unseenCount} new downloads`}
            >
              {unseenCount > 9 ? '9+' : unseenCount}
            </span>
          )}
          {active.length > 0 && (
            <svg
              className="space-downloads-progress"
              data-indeterminate={unknown && running.length ? true : undefined}
              viewBox="0 0 28 28"
              aria-hidden="true"
            >
              <circle
                className="space-downloads-track"
                cx="14"
                cy="14"
                r="11"
              />
              <circle
                cx="14"
                cy="14"
                r="11"
                pathLength="100"
                strokeDasharray={`${unknown ? 25 : progress * 100} 100`}
              />
            </svg>
          )}
        </IconButton>
      </Popover.Trigger>
      <Popover.Content
        className="recent-downloads-popover"
        side="top"
        align="start"
        sideOffset={10}
        aria-label="Recent downloads"
      >
        <Downloads embedded recent />
        <Popover.Close>
          <Button
            className="recent-downloads-view-all"
            variant="ghost"
            onClick={onOpen}
          >
            View all downloads <ArrowUpRight size={14} />
          </Button>
        </Popover.Close>
      </Popover.Content>
    </Popover.Root>
  );
}
