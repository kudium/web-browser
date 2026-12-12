/** A failed request must leave settings actionable, even if IPC never settles. */
export async function requestDeadline<T>(
  request: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cancel: (() => void) | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<never>((_resolve, reject) => {
        cancel = () => reject(new Error('Relay request cancelled.'));
        if (signal?.aborted) {
          cancel();
          return;
        }
        signal?.addEventListener('abort', cancel, { once: true });
        timer = setTimeout(
          () => reject(new Error('Kudium did not respond. Try again.')),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
    if (cancel) signal?.removeEventListener('abort', cancel);
  }
}
