import type { WebContents } from 'electron';

/** Refresh cached policy only when the main page is ready or changes route. */
export function watchAutofillNavigation(
  contents: WebContents,
  refresh: () => void,
) {
  const ready = () => {
    if (!contents.isDestroyed()) refresh();
  };
  const route = (_event: unknown, _url: string, mainFrame: boolean) => {
    if (mainFrame) ready();
  };
  const dispose = () => {
    contents.removeListener('dom-ready', ready);
    contents.removeListener('did-navigate-in-page', route);
    contents.removeListener('destroyed', dispose);
  };
  contents.on('dom-ready', ready);
  contents.on('did-navigate-in-page', route);
  contents.once('destroyed', dispose);
  return dispose;
}
