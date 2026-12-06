/* Function parameters supply optional prop defaults. */
/* eslint-disable react/require-default-props */
import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, TextField } from '@radix-ui/themes';
import {
  Cloud,
  ShieldCheck,
  CheckCircle2,
  KeyRound,
  Laptop,
  CircleAlert,
  LockKeyhole,
} from 'lucide-react';
import { PreferenceHint } from '../../UI/PreferenceHint';
import { browser } from '../../../browser/client';
import {
  AccountSyncAction,
  AccountSyncInput,
  AccountSyncStatus,
  accountSyncErrorMessage,
} from '../../../browser/accountSync';
import { AppManager } from '../../../utils/AppManager';
import { SpaceManager } from '../../../utils/SpaceManager';

export function AccountSyncSettings({
  enabled,
  onEnabled,
  passwordsEnabled = false,
  notesEnabled = false,
  personalDataEnabled = false,
}: {
  enabled: boolean;
  onEnabled: () => void;
  passwordsEnabled: boolean;
  notesEnabled?: boolean;
  personalDataEnabled?: boolean;
}) {
  const [status, setStatus] = useState<AccountSyncStatus>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusError, setStatusError] = useState('');
  const [notice, setNotice] = useState('');
  const revision = useRef(0);
  const acting = useRef(false);
  const [key, setKey] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    let alive = true;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing || acting.current) return;
      refreshing = true;
      const current = revision.current;
      try {
        const result = await browser.accountSync('status');
        if (alive && current === revision.current && 'phase' in result) {
          setStatus(result);
          setStatusError('');
        }
      } catch (reason) {
        if (alive && current === revision.current) setStatusError(accountSyncErrorMessage(reason));
      } finally { refreshing = false; }
    };
    void refresh();
    const timer = setInterval(refresh, 2000);
    return () => { alive = false; clearInterval(timer); };
  }, [enabled]);
  const action = async (name: AccountSyncAction, input?: AccountSyncInput) => {
    if (acting.current) return;
    acting.current = true;
    revision.current += 1;
    setBusy(true);
    setError('');
    setStatusError('');
    setNotice('');
    try {
      const result = await browser.accountSync(name, input);
      if ('phase' in result) {
        setStatus(result);
        if (name === 'disconnect' || name === 'cancel') {
          setKey('');
          setSaved(false);
        }
        if (name === 'enable') {
          setKey('');
          setSaved(false);
          onEnabled();
        }
      } else {
        const spaces = SpaceManager.getAll();
        SpaceManager.set([...spaces, ...result.spaces]);
        AppManager.set([...AppManager.getAll(), ...result.apps]);
        setNotice('Restored as new groups. Your existing tabs were kept.');
      }
    } catch (reason) {
      setError(accountSyncErrorMessage(reason));
    } finally {
      acting.current = false;
      setBusy(false);
    }
  };
  const failure = error || statusError || (status?.phase === 'error' ? status.message : '');
  const expired = status?.phase === 'error' && status.errorCode === 'session-expired';
  let stateLabel = enabled ? 'Connected' : 'Paused';
  if (enabled && status?.phase === 'ready' && status.lastSyncedAt) stateLabel = 'Synced';
  if (status?.phase === 'key-required' || status?.phase === 'recovery-required' || status?.message.startsWith('Workspace downloaded.')) stateLabel = 'Action required';
  if (status?.phase === 'syncing') stateLabel = 'Syncing…';
  if (failure) stateLabel = expired ? 'Sign in required' : 'Sync failed';
  return (
    <div className="account-sync-settings">
      {!status?.connected ? (
        <section
          className="preference-card sync-account-sign-in"
          aria-label="Kudium account"
        >
          <div className="preference-row">
            <div>
              <p>Sign in to start syncing.</p>
            </div>
            <div className="sync-sign-in-actions">
              <Button
                size="2"
                disabled={busy || status?.phase === 'connecting'}
                onClick={() => action('connect', { authMode: 'sign-in' })}
              >
                Sign in to Kudium
              </Button>
              <Button
                size="2"
                variant="ghost"
                disabled={busy || status?.phase === 'connecting'}
                onClick={() => action('connect', { authMode: 'sign-up' })}
              >
                Create account
              </Button>
            </div>
          </div>
        </section>
      ) : (
        <div className="preference-card sync-account-hero">
          <div className="preference-row">
            <div className="sync-account-identity">
              <span className="sync-account-avatar">
                <Cloud size={20} />
              </span>
              <div>
                <strong>{status.email}</strong>
              </div>
            </div>
            <div className="sync-account-actions">
              <span className="sync-state-pill" data-active={!failure && enabled && status.phase === 'ready'} data-error={Boolean(failure)}>
                {stateLabel}
              </span>
              {expired ? (
                <Button size="2" variant="soft" disabled={busy} onClick={() => action('connect', { authMode: 'sign-in' })}>Sign in again</Button>
              ) : enabled && status.phase !== 'key-required' && status.phase !== 'recovery-required' && status.phase !== 'connecting' ? (
                <Button size="2" variant="soft" disabled={busy} onClick={() => action('sync')}>{failure ? 'Retry sync' : 'Sync now'}</Button>
              ) : null}
              <Button size="2" variant="ghost" disabled={busy} onClick={() => action('disconnect')}>Sign out</Button>
            </div>
          </div>
        </div>
      )}
      {(failure || notice || status?.phase === 'syncing' || status?.message.startsWith('Workspace downloaded.') ||
        (passwordsEnabled && status?.message.includes('saved logins'))) && (
        <div className="sync-feedback">
          <p role={failure ? 'alert' : 'status'} className="sync-status-line" data-error={Boolean(failure)}>
            {failure ? <CircleAlert size={15} /> : <CheckCircle2 size={15} />}
            {failure || notice || status?.message}
          </p>
          {failure && status?.lastSyncedAt && <p className="preference-note">Last synced: {new Date(status.lastSyncedAt).toLocaleString()}</p>}
        </div>
      )}
      {status?.phase === 'connecting' && (
        <div className="sync-key-setup">
          <strong>
            <ShieldCheck size={18} />
            Compare the device code
          </strong>
          <p>
            Finish signing in on the website, then approve this code. This page
            will update automatically when your browser is connected.
          </p>
          <code>{status.userCode}</code>
          <div className="sync-sign-in-actions">
            <Button
              variant="soft"
              disabled={busy}
              onClick={() => action('connect')}
            >
              Continue on website
            </Button>
          </div>
          <Button
            variant="soft"
            disabled={busy}
            onClick={() => action('cancel')}
          >
            Cancel connection
          </Button>
        </div>
      )}
      {status?.phase === 'key-required' && (
        <div className="sync-key-setup">
          <strong>
            <KeyRound size={18} />
            Save your recovery key
          </strong>
          <p>
            This key unlocks your encrypted data on other devices. Store it in
            your password manager. Kudium’s server cannot recover it.
          </p>
          <TextField.Root
            aria-label="New sync recovery key"
            value={status.recoveryKey || ''}
            readOnly
          />
          <label htmlFor="saved-sync-recovery-key">
            <Checkbox
              id="saved-sync-recovery-key"
              checked={saved}
              onCheckedChange={(value) => setSaved(value === true)}
            />{' '}
            I saved my recovery key
          </label>
          <Button
            disabled={busy || !saved}
            onClick={() => action('enable', { savedRecoveryKey: saved })}
          >
            Start encrypted sync
          </Button>
        </div>
      )}
      {status?.phase === 'recovery-required' && (
        <div className="sync-key-setup">
          <strong>
            <LockKeyhole size={18} />
            Unlock your synced data
          </strong>
          <p>
            These older backups need the recovery key from your first device.
            Signing in cannot decrypt them without that key.
          </p>
          <TextField.Root
            type="password"
            autoComplete="off"
            aria-label="Sync recovery key"
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
          <Button
            disabled={busy || !key.trim()}
            onClick={() => action('enable', { recoveryKey: key })}
          >
            Unlock and start sync
          </Button>
          <details className="sync-details">
            <summary>I don’t have my recovery key</summary>
            <p>
              Reconnect on another device where sync still works; it may still
              have the key. You can also look in your password manager. You can
              also check whether your account can unlock the backups
              automatically.
            </p>
            <Button
              variant="soft"
              disabled={busy}
              onClick={() => action('unlock')}
            >
              Try account recovery
            </Button>
            <p>
              If the key is lost on every device, the old encrypted backups
              cannot be recovered. Resetting only deletes cloud backups. Your
              local tabs, groups, notes and passwords stay intact, ready for a
              fresh backup when you enable sync again.
            </p>
            <Button
              variant="soft"
              color="red"
              disabled={busy}
              onClick={() => action('reset-sync')}
            >
              Reset cloud sync…
            </Button>
          </details>
        </div>
      )}
      {status?.connected && (
        <details className="sync-details sync-advanced-actions">
          <summary>Backups and recovery</summary>
          <div className="sync-advanced-content">
            <div className="preference-card">
              <div className="preference-row">
                <div>
                  <strong>Personal notes</strong>
                  <p>
                    Select Personal notes under Included in sync to back up
                    encrypted Markdown notes. Restoring keeps existing notes and
                    turns AI access off for restored copies.
                  </p>
                </div>
                <Button
                  size="1"
                  variant="soft"
                  disabled={
                    busy ||
                    !enabled ||
                    !notesEnabled ||
                    status?.phase !== 'ready'
                  }
                  onClick={() => action('sync-notes')}
                >
                  Unlock & back up notes
                </Button>
              </div>
              {status?.noteDevices?.map((device) => (
                <Button
                  key={device.recordId}
                  size="1"
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    action('restore-notes', { recordId: device.recordId })
                  }
                >
                  Restore notes from {device.deviceId.slice(0, 8)}
                </Button>
              ))}
            </div>
            {personalDataEnabled && (
              <div className="preference-card">
                <div className="preference-row">
                  <div>
                    <strong>Personal details, forms &amp; documents</strong>
                    <p>
                      Sync saved information from all groups, including logins
                      and attached documents. View it in your web dashboard.
                    </p>
                  </div>
                  <Button
                    variant="soft"
                    disabled={busy || !enabled || status?.phase !== 'ready'}
                    onClick={() => action('sync-personal-data')}
                  >
                    Unlock &amp; sync personal data
                  </Button>
                </div>
              </div>
            )}
            {passwordsEnabled && (
              <div className="preference-card">
                <div className="preference-row">
                  <div>
                    <div className="preference-label">
                      <strong>Saved passwords</strong>
                      <PreferenceHint label="password sync">
                        Unlock Personal Data to encrypt and sync saved logins.
                        Restoring keeps your existing passwords.
                      </PreferenceHint>
                    </div>
                    <p>Sync your saved logins.</p>
                  </div>
                  <div className="sync-password-actions">
                    <Button
                      variant="soft"
                      disabled={
                        busy ||
                        !enabled ||
                        !status?.connected ||
                        status.phase === 'key-required' ||
                        status.phase === 'recovery-required'
                      }
                      onClick={() => action('sync-passwords')}
                    >
                      Unlock & sync passwords
                    </Button>
                    {status?.passwordDevices?.map((device) => (
                      <Button
                        key={device.recordId}
                        variant="soft"
                        disabled={busy || !enabled}
                        onClick={() =>
                          action('restore-passwords', {
                            recordId: device.recordId,
                          })
                        }
                      >
                        Restore logins from another device
                      </Button>
                    ))}
                  </div>
                </div>
              </div>
            )}
            {status?.lastSyncedAt && (
              <p className="preference-note">
                Last synced: {new Date(status.lastSyncedAt).toLocaleString()}
              </p>
            )}
            {status?.connected &&
              (status.phase === 'key-required' ||
                status.phase === 'recovery-required') && (
                <Button
                  variant="soft"
                  disabled={busy}
                  onClick={() => action('disconnect')}
                >
                  Set up later
                </Button>
              )}
            {Boolean(status?.remote.length) && (
              <details className="sync-details">
                <summary>
                  <Laptop size={16} /> Device backups · {status?.remote.length}
                </summary>
                {status?.remote.map((item) => (
                  <div className="preference-row" key={item.recordId}>
                    <div>
                      <strong>
                        <Laptop size={20} />
                        Workspace from another device
                      </strong>
                      <p className="preference-note">
                        {item.groups} groups · {item.tabs} tabs ·{' '}
                        {new Date(item.updatedAt).toLocaleString()}
                      </p>
                    </div>
                    <Button
                      variant="soft"
                      disabled={busy}
                      onClick={() =>
                        action('restore', { recordId: item.recordId })
                      }
                    >
                      Restore a copy
                    </Button>
                    <Button
                      variant="soft"
                      disabled={busy}
                      onClick={async () => {
                        if (
                          await browser.confirm({
                            message: 'Use synced browser preferences?',
                            detail:
                              'Replace portable search, font, zoom, language, and shortcut preferences with this device’s synced choices.',
                            confirm: 'Use preferences',
                          })
                        )
                          action('apply-preferences', {
                            recordId: item.recordId,
                          });
                      }}
                    >
                      Use preferences…
                    </Button>
                  </div>
                ))}
              </details>
            )}
            {status?.connected && (
              <details className="sync-details">
                <summary>Account options</summary>
                <Button
                  variant="ghost"
                  color="red"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await browser.confirm({
                        message: 'Delete cloud sync data?',
                        detail:
                          'Remove all encrypted data from your Kudium account and disconnect this device. Local groups stay on your devices.',
                        confirm: 'Delete cloud data',
                      })
                    )
                      action('delete-data');
                  }}
                >
                  Delete cloud data…
                </Button>
              </details>
            )}
          </div>
        </details>
      )}
    </div>
  );
}
