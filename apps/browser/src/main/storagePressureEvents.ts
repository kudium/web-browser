type StorageSignal = { kind: 'full' } | { kind: 'check'; directory: string };
const listeners = new Set<(signal: StorageSignal) => void>();
function publish(signal: StorageSignal) {
  for (const listener of listeners) {
    try {
      listener(signal);
    } catch {
      /* Reporting must never replace a write error. */
    }
  }
}
/** Only native filesystem error codes establish device storage exhaustion. */
export function reportStorageFailure(error: unknown) {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  if (code === 'ENOSPC' || code === 'EDQUOT') publish({ kind: 'full' });
}
/** Interrupted downloads can have many causes; check their volume before warning. */
export function requestStorageCheck(directory: string) {
  publish({ kind: 'check', directory });
}
export function onStoragePressure(listener: (signal: StorageSignal) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
