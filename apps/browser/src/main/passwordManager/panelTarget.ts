import type { WebContents } from 'electron';

/** Capture before authentication, then revalidate before and after confirmation. */
export function captureAutofillPanelTarget(
  page: WebContents | undefined,
  request: {
    expectedURL?: string;
    tabId?: string;
    scope?: string;
  },
  context: {
    owns: (page: WebContents) => boolean;
    available: (page: WebContents) => boolean;
    active: (page: WebContents) => boolean;
    scope: (page: WebContents) => string | undefined;
    tabId: (page: WebContents) => string | undefined;
  },
) {
  const frame = page?.mainFrame;
  const scope = page && context.scope(page);
  return () => {
    if (
      typeof request.tabId !== 'string' ||
      !request.tabId ||
      !page ||
      page.isDestroyed() ||
      !context.owns(page) ||
      !context.available(page) ||
      !context.active(page) ||
      page.mainFrame !== frame ||
      page.getURL() !== request.expectedURL ||
      context.tabId(page) !== request.tabId ||
      context.scope(page) !== scope ||
      (request.scope && request.scope !== scope)
    )
      throw new Error('The page or group changed. Choose the item again.');
  };
}
