// Shared by regular, private and external AI. Keep the user's existing pause
// and approval policy separate from the temporary browser lock.
let locked = false;
const stops = new Set<() => void>();
let access = new AbortController();

export const browserLocked = () => locked;
export const browserAIBlocked = () => access.signal.aborted;
export const browserAISignal = () => access.signal;
export function requireBrowserAI() {
  if (browserAIBlocked())
    throw new Error('AI access is disabled while Kudium is locked.');
}

export function setBrowserLockAccess(next: boolean, allowAI: boolean) {
  locked = next;
  if (locked && !allowAI) {
    if (!browserAIBlocked()) {
      access.abort(new Error('Kudium is locked.'));
      for (const stop of stops) {
        try {
          stop();
        } catch {
          /* A closing controller must not prevent locking. */
        }
      }
    }
  } else if (browserAIBlocked()) {
    access = new AbortController();
  }
}

export function onBrowserAIBlocked(stop: () => void) {
  stops.add(stop);
  return () => {
    stops.delete(stop);
  };
}
