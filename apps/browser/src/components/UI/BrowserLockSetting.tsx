import { Button, Select, Switch, TextField } from '@radix-ui/themes';
import { LockKeyhole } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  maxLockMinutes,
  type BrowserLockRequest,
  type BrowserLockState,
} from '../../browser/browserLock';

export const lockSearch =
  'Browser lock passcode password fingerprint Touch ID allow AI while locked auto lock inactivity idle sleep delay';

const presets = [1, 5, 10, 15, 30, 60, 120, 240];
function duration(minutes: number) {
  const hours = minutes % 60 === 0;
  const count = hours ? minutes / 60 : minutes;
  return `${count} ${hours ? 'hour' : 'minute'}${count === 1 ? '' : 's'}`;
}

function lockSummary(state: BrowserLockState) {
  const triggers = ['at launch'];
  if (state.idleMinutes)
    triggers.push(`after ${duration(state.idleMinutes)} of inactivity`);
  if (state.screenDelayMinutes !== null)
    triggers.push(
      state.screenDelayMinutes === 0
        ? 'when your computer locks or sleeps'
        : `${duration(state.screenDelayMinutes)} after your computer locks or sleeps`,
    );
  const last = triggers.pop();
  return `Locks ${triggers.length ? triggers.join(', ') + ' or ' : ''}${last}. AI access while locked is ${state.allowAI ? 'on' : 'off'}.`;
}

function LockDelay({
  screen,
  minutes,
  disabled,
}: {
  screen?: boolean;
  minutes: number | null;
  disabled: boolean;
}) {
  const title = screen
    ? 'When your computer locks or sleeps'
    : 'After browser inactivity';
  const name = screen ? 'screenDelayMinutes' : 'idleMinutes';
  const [value, setValue] = useState(
    minutes === null || (!screen && !minutes)
      ? 'never'
      : minutes === 0 || presets.includes(minutes)
        ? String(minutes)
        : 'custom',
  );
  return (
    <div className="preference-row">
      <div>
        <strong>{title}</strong>
        <p>
          {screen
            ? 'Returning before the delay ends cancels this timer.'
            : 'Counts time without keyboard or pointer activity in Kudium.'}
        </p>
      </div>
      <div className="browser-lock-delay">
        <Select.Root value={value} disabled={disabled} onValueChange={setValue}>
          <Select.Trigger aria-label={title} />
          <Select.Content>
            {screen && <Select.Item value="0">Immediately</Select.Item>}
            {presets.map((n) => (
              <Select.Item key={n} value={String(n)}>
                {duration(n)}
              </Select.Item>
            ))}
            <Select.Item value="custom">Custom…</Select.Item>
            <Select.Item value="never">Never</Select.Item>
          </Select.Content>
        </Select.Root>
        {value === 'custom' ? (
          <label htmlFor={name}>
            <TextField.Root
              id={name}
              name={name}
              type="number"
              min={1}
              max={maxLockMinutes}
              required
              step={1}
              defaultValue={minutes || 5}
              disabled={disabled}
              aria-label={title + ' in minutes'}
            />
            minutes
          </label>
        ) : (
          <input type="hidden" name={name} value={value} />
        )}
      </div>
    </div>
  );
}

export function BrowserLockSetting() {
  const [state, setState] = useState<BrowserLockState>();
  const [mode, setMode] = useState<'edit' | 'disable'>();
  const [touchID, setTouch] = useState(false);
  const [allowAI, setAI] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (mode) form.current?.querySelector('input')?.focus();
  }, [mode]);
  const api = window.electron?.browserLock;
  useEffect(() => {
    if (!api) return undefined;
    let live = true;
    const stop = api.onState((value) => {
      if (!live) return;
      setState(value);
      setMode(undefined);
      setError('');
    });
    api
      .request({ action: 'status' })
      .then((value) => {
        if (live) setState(value);
        return undefined;
      })
      .catch(() => {
        if (live) setError('Browser lock settings are unavailable.');
      });
    return () => {
      live = false;
      stop();
    };
  }, [api]);

  if (!api) return null;
  const enabled = state?.enabled;
  const open = (next: typeof mode) => {
    setMode(next);
    setError('');
    setTouch(!!state?.touchID && !!state.touchAvailable);
    setAI(!!state?.allowAI);
  };
  const submit = async (request: BrowserLockRequest) => {
    setBusy(true);
    setError('');
    try {
      const result = await api.request(request);
      setState(result);
      if (result.error) setError(result.error);
      else setMode(undefined);
    } catch {
      setError('Could not update browser lock. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="preference-card browser-lock-settings">
      <div className="preference-row">
        <div>
          <strong>
            <LockKeyhole size={15} aria-hidden="true" />
            Browser lock
          </strong>
          <p>
            {!state
              ? error || 'Checking browser lock…'
              : enabled
                ? lockSummary(state)
                : 'Protect all windows with a passcode and choose when Kudium locks.'}
          </p>
        </div>
        {state && !mode && (
          <div className="preference-actions">
            <Button variant="soft" disabled={busy} onClick={() => open('edit')}>
              {enabled ? 'Manage' : 'Set up'}
            </Button>
            {enabled && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => submit({ action: 'lock' })}
              >
                Lock now
              </Button>
            )}
          </div>
        )}
      </div>
      {mode && (
        <form
          key={mode}
          ref={form}
          autoComplete="off"
          onSubmit={(event) => {
            event.preventDefault();
            if (busy) return;
            const fields = new FormData(event.currentTarget);
            const passcode = String(fields.get('current') || '');
            const next = String(fields.get('next') || '');
            if (mode === 'disable')
              return void submit({ action: 'disable', passcode });
            if (next !== (fields.get('repeat') || ''))
              return setError('The new passcodes do not match.');
            const idle = fields.get('idleMinutes');
            const screenDelay = fields.get('screenDelayMinutes');
            void submit({
              action: 'save',
              idleMinutes: idle === 'never' ? 0 : Number(idle),
              screenDelayMinutes:
                screenDelay === 'never' ? null : Number(screenDelay),
              passcode,
              next: next || undefined,
              touchID,
              allowAI,
            });
          }}
        >
          <div className="lock-fields">
            {enabled && (
              <label htmlFor="lock-current">
                Current passcode
                <TextField.Root
                  id="lock-current"
                  name="current"
                  type="password"
                  autoComplete="current-password"
                  maxLength={128}
                  required
                  disabled={busy}
                />
              </label>
            )}
            {mode === 'edit' ? (
              <>
                <label htmlFor="lock-next">
                  {enabled ? 'New passcode (optional)' : 'Passcode'}
                  <TextField.Root
                    id="lock-next"
                    name="next"
                    type="password"
                    autoComplete="new-password"
                    placeholder="At least 6 characters"
                    minLength={6}
                    maxLength={128}
                    required={!enabled}
                    disabled={busy}
                  />
                </label>
                <label htmlFor="lock-repeat">
                  Confirm passcode
                  <TextField.Root
                    id="lock-repeat"
                    name="repeat"
                    type="password"
                    autoComplete="new-password"
                    required={!enabled}
                    maxLength={128}
                    disabled={busy}
                  />
                </label>
              </>
            ) : (
              <p>
                Turning off browser lock removes the passcode from this browser
                profile.
              </p>
            )}
          </div>
          {mode === 'edit' && (
            <>
              <LockDelay minutes={state?.idleMinutes ?? 0} disabled={busy} />
              <LockDelay
                screen
                minutes={state ? state.screenDelayMinutes : 0}
                disabled={busy}
              />
              <div className="preference-row">
                <div>
                  <strong>Unlock with Touch ID</strong>
                  <p>
                    {state?.touchAvailable
                      ? 'You can still use your passcode.'
                      : 'Touch ID is unavailable on this device.'}
                  </p>
                </div>
                <Switch
                  aria-label="Unlock with Touch ID"
                  checked={touchID}
                  onCheckedChange={setTouch}
                  disabled={!state?.touchAvailable || busy}
                />
              </div>
              <div className="preference-row">
                <div>
                  <strong>Allow AI while locked</strong>
                  <p>
                    Let the assistant, scheduled tasks and connected AI clients
                    keep working with their existing permissions. When off,
                    locking stops active AI work.
                  </p>
                </div>
                <Switch
                  aria-label="Allow AI while locked"
                  checked={allowAI}
                  onCheckedChange={setAI}
                  disabled={busy}
                />
              </div>
            </>
          )}
          {error && (
            <p className="preference-card-note" role="alert">
              {error}
            </p>
          )}
          <div className="lock-buttons">
            {enabled && mode === 'edit' && (
              <Button
                type="button"
                color="red"
                variant="ghost"
                disabled={busy}
                onClick={() => open('disable')}
              >
                Turn off…
              </Button>
            )}
            <Button
              type="button"
              variant="soft"
              color="gray"
              disabled={busy}
              onClick={() => open(undefined)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              color={mode === 'disable' ? 'red' : undefined}
              disabled={busy}
            >
              {busy
                ? 'Saving…'
                : mode === 'disable'
                  ? 'Turn off lock'
                  : enabled
                    ? 'Save changes'
                    : 'Enable lock'}
            </Button>
          </div>
        </form>
      )}
      {state && !mode && error && (
        <p className="preference-card-note" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
