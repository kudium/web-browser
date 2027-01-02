import type { WebContents } from 'electron';

type Cause =
  | 'coop'
  | 'absent-at-creation'
  | 'source-closed'
  | 'kudium-recreated'
  | 'kudium-independent'
  | 'unknown';
interface Popup {
  source?: WeakRef<WebContents>;
  connected: boolean;
  cause?: Cause;
  phase?: 'creation' | 'before-adoption' | 'after-adoption' | 'recreation';
  adopted: boolean;
  policyURL?: string;
}
const popups = new WeakMap<WebContents, Popup>();
const children = new WeakMap<WebContents, Set<WebContents>>();

// Observe only the enforced policy on a committing main document. A redirect
// response or a report-only header is not evidence of a browsing context split.
export function notePopupPolicy(
  child: WebContents | undefined,
  url: string,
  status: number,
  headers: Record<string, string[]>,
) {
  const state = child && popups.get(child);
  if (!state || !state.connected || status < 200 || status >= 300) return;
  const key = Object.keys(headers).find(
    (name) => name.toLowerCase() === 'cross-origin-opener-policy',
  );
  state.policyURL =
    key && /^same-origin\s*(;|$)/i.test(headers[key][0]?.trim())
      ? url.split('#')[0]
      : undefined;
}

function inspect(child: WebContents, state: Popup, commit?: string) {
  if (child.isDestroyed()) return;
  const source = state.source?.deref();
  if (child.opener && source && !source.isDestroyed()) {
    state.connected = true;
    state.cause = undefined;
    state.phase = undefined;
    children.get(source)?.add(child);
  } else if (state.connected) {
    state.connected = false;
    if (source) children.get(source)?.delete(child);
    state.phase = state.adopted ? 'after-adoption' : 'before-adoption';
    state.cause = !source || source.isDestroyed() ? 'source-closed' : 'unknown';
    if (
      commit &&
      state.cause === 'unknown' &&
      state.policyURL === commit.split('#')[0] &&
      source
    ) {
      try {
        if (new URL(commit).origin !== new URL(source.getURL()).origin)
          state.cause = 'coop';
      } catch {
        /* Missing source origin is inconclusive. */
      }
    }
  }
  if (commit) state.policyURL = undefined;
}

/** Observe Chromium's native relationship, independently of tab tree metadata. */
export function trackPopup(child: WebContents, source: WebContents) {
  const state: Popup = {
    source: new WeakRef(source),
    adopted: false,
    connected: false,
    cause: 'absent-at-creation',
    phase: 'creation',
  };
  popups.set(child, state);
  if (!children.has(source)) children.set(source, new Set());
  inspect(child, state);
  child.on('did-navigate', (_, url) => inspect(child, state, url));
  child.once('destroyed', () => {
    const parent = state.source?.deref();
    if (parent) children.get(parent)?.delete(child);
  });
}

export function adoptPopup(child: WebContents, restored = false) {
  const state = popups.get(child);
  if (state) {
    inspect(child, state);
    state.adopted = true;
  } else {
    // A logical parent alone (e.g. a context-menu tab) does not prove a prior opener.
    popups.set(child, {
      adopted: false,
      connected: false,
      cause: restored ? 'kudium-recreated' : 'kudium-independent',
      phase: restored ? 'recreation' : 'creation',
    });
  }
}

export function popupOpener(child?: WebContents) {
  if (!child || child.isDestroyed()) return undefined;
  const state = popups.get(child);
  if (!state) return undefined;
  inspect(child, state);
  return state.connected
    ? { connected: true, adopted: state.adopted }
    : {
        connected: false,
        adopted: state.adopted,
        cause: state.cause,
        phase: state.phase,
      };
}

// Automatic memory saving would destroy the WebContents at either end. Manual
// closure, locks and explicit unloads continue through their normal lifecycle.
export function livePopupRelationship(contents: WebContents) {
  if (popupOpener(contents)?.connected) return true;
  for (const child of children.get(contents) || []) {
    if (popupOpener(child)?.connected) return true;
  }
  return false;
}
