import { randomUUID } from 'crypto';
import type { WebContents } from 'electron';

// One counter across all controllers and capture paths for this WebContents.
// A generation orders samples, it does not claim the DOM stayed unchanged.
const documents = new WeakMap<
  WebContents,
  { id: string; generation: number }
>();
export function observationStamp(contents: WebContents, tabId: string) {
  let state = documents.get(contents);
  if (!state) {
    const current = { id: randomUUID(), generation: 0 };
    documents.set(contents, current);
    contents.on('did-navigate', () => {
      current.id = randomUUID();
    });
    state = current;
  }
  return {
    tabId,
    documentId: state.id,
    generation: ++state.generation,
    observedAt: Date.now(),
  };
}

export async function observeStampedPage<T>(
  contents: WebContents,
  tabId: string,
  signal: AbortSignal,
  read: (executionSignal: AbortSignal) => Promise<T>,
) {
  const stamp = observationStamp(contents, tabId);
  const value = await observeAIPage(contents, signal, read);
  return { ...value, ...stamp };
}

export const AI_OBSERVATION_TIMEOUT = 15000;

/** Bound read-only page programs without stopping a human-owned navigation. */
export function observeAIPage<T>(
  contents: WebContents,
  signal: AbortSignal,
  read: (executionSignal: AbortSignal) => Promise<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const execution = new AbortController();
    let finished = false;
    let timer: ReturnType<typeof setTimeout>;
    let abort: () => void;
    let destroyed: () => void;
    let crashed: () => void;
    let navigating: (
      _event: unknown,
      _url: string,
      _inPlace: boolean,
      mainFrame: boolean,
    ) => void;
    const initialURL = contents.getURL();
    const cleanup = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      contents.removeListener('destroyed', destroyed);
      contents.removeListener('render-process-gone', crashed);
      contents.removeListener('did-start-navigation', navigating);
      contents.removeListener('did-navigate', committed);
      contents.removeListener('did-navigate-in-page', inPage);
    };
    const fail = (error: Error) => {
      if (finished) return;
      finished = true;
      cleanup();
      execution.abort();
      reject(error);
    };
    abort = () => fail(new Error('Stopped. Page observation cancelled.'));
    destroyed = () => fail(new Error('Tab closed during observation.'));
    crashed = () =>
      fail(
        new Error(
          'Page renderer exited during observation. Reload the tab before continuing.',
        ),
      );
    navigating = (
      _event: unknown,
      _url: string,
      _inPlace: boolean,
      mainFrame: boolean,
    ) => {
      if (mainFrame)
        fail(
          new Error(
            'Page changed during observation. Read the current page again.',
          ),
        );
    };
    // Navigation may already be in flight when the read starts. Even a
    // same-URL reload replaces the document and invalidates this observation.
    const inPage = (_event: unknown, _url: string, mainFrame: boolean) =>
      navigating(undefined, '', true, mainFrame);
    const committed = () => navigating(undefined, '', false, true);
    timer = setTimeout(
      () =>
        fail(
          new Error(
            'Page observation timed out. Read the page again before acting.',
          ),
        ),
      AI_OBSERVATION_TIMEOUT,
    );
    signal.addEventListener('abort', abort, { once: true });
    contents.once('destroyed', destroyed);
    contents.once('render-process-gone', crashed);
    contents.on('did-start-navigation', navigating);
    contents.on('did-navigate', committed);
    contents.on('did-navigate-in-page', inPage);
    if (signal.aborted) {
      abort();
      return;
    }
    if (contents.isDestroyed()) {
      destroyed();
      return;
    }
    // Deferring dispatch also prevents already-cancelled reads from running.
    Promise.resolve()
      .then(() => (finished ? undefined : read(execution.signal)))
      .then((value) => {
        if (finished) return undefined;
        if (contents.getURL() !== initialURL) {
          fail(
            new Error(
              'Page changed during observation. Read the current page again.',
            ),
          );
          return undefined;
        }
        finished = true;
        cleanup();
        resolve(value as T);
        return undefined;
      })
      .catch((error) => fail(error));
  });
}
