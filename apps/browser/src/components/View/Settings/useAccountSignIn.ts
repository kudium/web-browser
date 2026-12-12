import { useEffect, useRef, useState } from 'react';
import { browser } from '../../../browser/client';
import {
  accountSyncErrorMessage,
  type AccountSyncStatus,
} from '../../../browser/accountSync';
import { requestDeadline } from '../../../browser/requestDeadline';

/** Reuse the main-process device authorization, never a second account session. */
export function useAccountSignIn(active: boolean) {
  const [status, setStatus] = useState<AccountSyncStatus>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const current = useRef(0);
  const acting = useRef(false);
  const cancellation = useRef(new AbortController());
  useEffect(() => {
    cancellation.current = new AbortController();
    acting.current = false;
    setBusy(false);
    setError('');
    if (!active) setStatus(undefined);
    return () => {
      current.current++;
      cancellation.current.abort();
    };
  }, [active]);
  const action = async (name: 'connect' | 'cancel') => {
    if (!active || acting.current) return;
    acting.current = true;
    const revision = ++current.current;
    setBusy(true);
    setError('');
    try {
      const value = await requestDeadline(
        browser.accountSync(
          name,
          name === 'connect' ? { authMode: 'sign-in' } : undefined,
        ),
        25000,
        cancellation.current.signal,
      );
      if (revision === current.current && 'phase' in value) setStatus(value);
    } catch (reason) {
      if (revision === current.current)
        setError(accountSyncErrorMessage(reason));
    } finally {
      if (revision === current.current) {
        acting.current = false;
        setBusy(false);
      }
    }
  };
  useEffect(() => {
    if (!active || status?.phase !== 'connecting') return undefined;
    let alive = true;
    let refreshing = false;
    const refresh = async () => {
      if (refreshing || acting.current) return;
      refreshing = true;
      const revision = current.current;
      try {
        const value = await requestDeadline(
          browser.accountSync('status'),
          5000,
          cancellation.current.signal,
        );
        if (alive && revision === current.current && 'phase' in value) {
          setStatus(value);
          setError('');
        }
      } catch (reason) {
        if (alive && revision === current.current)
          setError(accountSyncErrorMessage(reason));
      } finally {
        refreshing = false;
      }
    };
    void refresh();
    const timer = setInterval(refresh, 2000);
    window.addEventListener('focus', refresh);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [active, status?.phase]);
  return {
    status,
    busy,
    error: error || (status?.phase === 'error' ? status.message : ''),
    action,
  };
}
