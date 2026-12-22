import type { WebContents } from 'electron';
import type { IApp } from '../types';
import { AI_STILL_LOADING_HINT } from '../browser/aiChallenges';
import { tabLinkMarkdown } from '../browser/tabReferences';
import { groupKey } from '../utils/groups';
import { isGroupLocked } from './groupLocks';

/** The browser tab access the AI registrar receives from its window. */
export interface AITabStateAccess {
  tabs: () => IApp[];
  contents: (id: string) => WebContents | undefined;
  loadFailure?: (id: string) => { code: number; message: string; url: string } | undefined;
}

/** Tab load state, loading hints and tab links for AI receipts. */
export function createAITabState(access: AITabStateAccess) {
  /**
   * Whether a tab is ready, still loading, asleep or showing a load error,
   * so the AI does not mistake a slow page for a missing one.
   */
  const tabLoadState = (id: string) => {
    const contents = access.contents(id);
    if (!contents || contents.isDestroyed()) return { state: 'sleeping' as const };
    const failure = access.loadFailure?.(id);
    if (failure) return { state: 'failed' as const, loadError: failure.message.slice(0, 160) };
    return { state: contents.isLoading() ? 'loading' as const : 'ready' as const };
  };
  /** Explain lookup failures on pages that are still loading, so the AI waits and retries. */
  const withLoadingHint = (error: unknown, tabId?: string) => {
    if (!tabId || !(error instanceof Error) || /still loading/i.test(error.message)) return error;
    if (!/not found|no (visible )?element|no match|matched 0|stale|unavailable|missing|not visible|detached/i.test(error.message)) return error;
    if (tabLoadState(tabId).state !== 'loading') return error;
    error.message = `${error.message} ${AI_STILL_LOADING_HINT}`;
    return error;
  };
  const tabLocation = (tab: IApp) => {
    const contents = access.contents(tab.id);
    const title = isGroupLocked(tab) ? '' : tab.customName || (contents && !contents.isDestroyed() ? contents.getTitle() : '') || tab.name;
    const first = access.tabs().find((item) => !item.archived && groupKey(item) === groupKey(tab) && (item.spaceId || 'default') === (tab.spaceId || 'default'));
    return { title, group: first?.sessionName || first?.name || '' };
  };
  /** A Markdown link that brings the user to this tab. Locked groups never show the page title. */
  const aiTabLink = (tabId: string | undefined) => {
    const tab = tabId ? access.tabs().find(item => item.id === tabId && !item.archived) : undefined;
    if (!tab) return undefined;
    const { title, group } = tabLocation(tab);
    return tabLinkMarkdown(tab, title, group);
  };
  return { tabLoadState, withLoadingHint, aiTabLink, tabLocation };
}
