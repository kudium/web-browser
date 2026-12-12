import type { WebContents } from 'electron';

type Lease = {
  owner?: object;
  borrowed: boolean;
  pending: boolean;
  dispose: () => void;
};
const leases = new WeakMap<WebContents, Lease>();

/** A short protocol action can borrow our page-only media connection. */
export function borrowAIPageColorScheme(
  contents: WebContents,
): (() => void) | undefined {
  const lease = leases.get(contents);
  if (!lease) return undefined;
  if (lease.borrowed || lease.pending)
    throw new Error(
      'This tab is being debugged. Try the protocol action again.',
    );
  lease.borrowed = true;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    lease.borrowed = false;
    if (!lease.owner && !lease.pending) lease.dispose();
  };
}

export async function setAIPageColorScheme(
  contents: WebContents,
  owner: object,
  scheme?: 'light' | 'dark',
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  let lease = leases.get(contents);
  if (!scheme && (!lease || lease.owner !== owner)) return;
  if (contents.isDestroyed())
    throw new Error('Tab closed before its color scheme changed.');
  if (!lease) {
    if (contents.debugger.isAttached())
      throw new Error(
        'This tab is being debugged. Close its debugger before changing page appearance.',
      );
    contents.debugger.attach('1.3');
    const current: Lease = {
      borrowed: false,
      pending: false,
      dispose: () => {
        if (leases.get(contents) !== current) return;
        leases.delete(contents);
        contents.debugger.removeListener('detach', detached);
        if (!contents.isDestroyed() && contents.debugger.isAttached())
          contents.debugger.detach();
      },
    };
    const detached = () => {
      if (leases.get(contents) === current) leases.delete(contents);
      contents.debugger.removeListener('detach', detached);
    };
    contents.debugger.on('detach', detached);
    leases.set(contents, current);
    lease = current;
  }
  if (lease.pending || (scheme && lease.borrowed))
    throw new Error(
      'Page appearance is busy. Try again after the current action.',
    );
  if (lease.owner && lease.owner !== owner)
    throw new Error('Another AI run owns this tab’s appearance.');
  lease.pending = true;
  lease.owner = scheme ? owner : undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort = () => {};
  try {
    await Promise.race([
      contents.debugger.sendCommand('Emulation.setEmulatedMedia', {
        features: scheme
          ? [{ name: 'prefers-color-scheme', value: scheme }]
          : [],
      }),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error('Page color scheme change timed out.')),
          3000,
        );
        abort = () => reject(new Error('Stopped.'));
        signal?.addEventListener('abort', abort, { once: true });
        if (signal?.aborted) abort();
      }),
    ]);
    signal?.throwIfAborted();
    if (leases.get(contents) !== lease)
      throw new Error('Page appearance debugger disconnected.');
  } catch (error) {
    // Detaching our connection clears a failed or late media override. Never
    // detach a debugger that replaced it, or change the application's theme.
    lease.owner = undefined;
    if (!lease.borrowed) lease.dispose();
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    lease.pending = false;
    if (!lease.owner && !lease.borrowed) lease.dispose();
  }
}
