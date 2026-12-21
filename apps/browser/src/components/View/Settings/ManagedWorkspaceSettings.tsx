import { useState } from 'react';
import { Button } from '@radix-ui/themes';
import { browser } from '../../../browser/client';
import type {
  WorkspaceAction,
  WorkspaceInfo,
  WorkspaceOptions,
} from '../../../browser/kudiumWorkspace';
import { storageBytes } from '../../../browser/siteStorage';
import { SelectControl } from '../../UI/FormControls';

export function ManagedWorkspaceSettings() {
  const [info, setInfo] = useState<WorkspaceInfo>();
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  async function run(action: WorkspaceAction) {
    if (pending) return;
    setPending(true);
    setError('');
    setStatus('');
    try {
      const next = await browser.managedWorkspace(action);
      setInfo((previous) => ({
        ...next,
        usage: action === 'clear' ? undefined : (next.usage ?? previous?.usage),
      }));
      if (action === 'clear') setStatus('Temporary AI downloads cleared.');
    } catch (reason) {
      setError((reason as Error).message || 'Workspace unavailable.');
    } finally {
      setPending(false);
      setConfirm(false);
    }
  }
  return (
    <details
      className="managed-workspace-settings storage-profile-list"
      onToggle={(event) => {
        if (!event.currentTarget.open) setConfirm(false);
        else if (!info) void run('get');
      }}
    >
      <summary>Kudium Workspace</summary>
      <div className="managed-workspace-body" aria-busy={pending}>
        {info && (
          <>
            <div className="managed-workspace-row">
              <span className="storage-status">{info.path}</span>
              <Button
                size="1"
                color="gray"
                variant="soft"
                disabled={pending}
                onClick={() => run('open')}
              >
                Open in Finder
              </Button>
            </div>
            <fieldset disabled={pending}>
              <label className="managed-workspace-row">
                Keep AI downloads
                <SelectControl
                  label="Keep AI downloads"
                  value={String(info.retentionDays)}
                  onChange={(value) =>
                    run({
                      retentionDays: Number(
                        value,
                      ) as WorkspaceOptions['retentionDays'],
                    })
                  }
                  options={[1, 7, 30].map((days) => ({
                    value: String(days),
                    label: days === 1 ? '1 day' : days + ' days',
                  }))}
                />
              </label>
              <label className="managed-workspace-row">
                Browser-wide AI access to group files
                <SelectControl
                  label="Browser-wide AI access to group files"
                  value={info.groupAccess}
                  onChange={(value) =>
                    run({ groupAccess: value === 'ask' ? 'ask' : 'off' })
                  }
                  options={[
                    { value: 'ask', label: 'Ask each time' },
                    { value: 'off', label: 'Off' },
                  ]}
                />
              </label>
            </fieldset>
            <p className="storage-help">
              Keep a download in Files to prevent automatic deletion. Saved
              files and linked projects stay on your Mac.
            </p>
            {info.usage?.map(({ name, bytes }, index) => (
              <div className="storage-profile-row" key={index}>
                <div>
                  <strong>{name}</strong>
                </div>
                <span>{storageBytes(bytes)}</span>
              </div>
            ))}
            {confirm ? (
              <div role="group" aria-label="Clear temporary AI downloads">
                <p>
                  Delete inactive AI downloads across all groups? Kept files and
                  active downloads stay.
                </p>
                <div className="workspace-link-actions">
                  <Button
                    size="1"
                    variant="soft"
                    color="gray"
                    disabled={pending}
                    onClick={() => setConfirm(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="1"
                    color="red"
                    disabled={pending}
                    onClick={() => run('clear')}
                  >
                    Delete downloads
                  </Button>
                </div>
              </div>
            ) : (
              <div className="workspace-link-actions">
                <Button
                  size="1"
                  variant="soft"
                  color="gray"
                  disabled={pending}
                  onClick={() => run('measure')}
                >
                  {info.usage ? 'Refresh usage' : 'Measure storage'}
                </Button>
                <Button
                  size="1"
                  variant="soft"
                  color="gray"
                  disabled={pending}
                  onClick={() => setConfirm(true)}
                >
                  Clear AI downloads…
                </Button>
              </div>
            )}
          </>
        )}
        {(pending || status) && (
          <p role="status" className="storage-status">
            {pending ? 'Working…' : status}
          </p>
        )}
        {error && (
          <p role="alert" className="storage-error">
            {error}
          </p>
        )}
        {!info && error && (
          <Button size="1" variant="soft" onClick={() => run('get')}>
            Try again
          </Button>
        )}
      </div>
    </details>
  );
}
