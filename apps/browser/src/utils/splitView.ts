import type { IApp } from '../types';
import { PANEL_GAP } from '../browser/panelFrame';

/** Identifies a page's panel; its tab can change while the panel stays. */
export type PaneKey = string;
export interface SplitPane {
  key: PaneKey;
  id: string;
  /** Share of the width relative to the other panes. */
  weight: number;
}
/** Two or more pages side by side, in order. */
export interface SplitView {
  panes: SplitPane[];
  focused: PaneKey;
}
export type PagePlace = 'left' | 'right' | number;

export const MIN_PAGE_WIDTH = 240;
export const MAX_SPLIT_PAGES = 6;

let created = 0;
const newPane = (id: string, weight = 1): SplitPane => {
  created += 1;
  return { key: `pane-${created}`, id, weight };
};

export const splitIds = (split: SplitView | null) =>
  split ? split.panes.map((pane) => pane.id) : [];
export const splitWeights = (split: SplitView | null) =>
  split ? split.panes.map((pane) => pane.weight) : [1];
export const paneAt = (split: SplitView | null, key?: PaneKey) =>
  split?.panes.find((pane) => pane.key === key);
export const focusedPageId = (split: SplitView) =>
  paneAt(split, split.focused)?.id;

/** Window-local layout only. Regenerate keys so newly opened panes stay unique. */
export function restoreSplit(raw: string | null, apps: IApp[], selected?: string): SplitView | null {
  if (!raw || !selected) return null;
  try {
    const saved = JSON.parse(raw);
    if (!Array.isArray(saved) || saved.length < 2 || saved.length > MAX_SPLIT_PAGES) return null;
    const ids = new Set<string>();
    for (const pane of saved) {
      if (!pane || typeof pane.id !== 'string' || ids.has(pane.id) ||
          !Number.isFinite(pane.weight) || pane.weight <= 0 ||
          !apps.some(app => app.id === pane.id && !app.archived)) return null;
      ids.add(pane.id);
    }
    const panes: SplitPane[] = saved.map(({ id, weight }: SplitPane) => newPane(id, weight));
    const focus = panes.find(pane => pane.id === selected);
    return focus ? { panes, focused: focus.key } : null;
  } catch {
    return null;
  }
}

/** How many pages stay usable at this width; two are always possible. */
export const splitCapacity = (width: number) =>
  Math.max(
    2,
    Math.min(
      MAX_SPLIT_PAGES,
      Math.floor((width + PANEL_GAP) / (MIN_PAGE_WIDTH + PANEL_GAP)),
    ),
  );

/** Focus a page on screen, or show another tab in a pane. Never shows one twice. */
export function selectSplitTab(
  split: SplitView,
  id: string,
  key?: PaneKey,
): SplitView {
  const shown = split.panes.find((pane) => pane.id === id);
  const target =
    paneAt(split, key) ||
    shown ||
    paneAt(split, split.focused) ||
    split.panes[0];
  if (target.id === id)
    return target.key === split.focused
      ? split
      : { ...split, focused: target.key };
  return {
    focused: target.key,
    panes: split.panes.map((pane) => {
      if (pane === target) return { ...pane, id };
      return pane === shown ? { ...pane, id: target.id } : pane;
    }),
  };
}

const placeIndex = (split: SplitView, id: string, place: PagePlace) => {
  if (typeof place === 'number')
    return Math.max(0, Math.min(split.panes.length, place));
  const own = split.panes.findIndex((pane) => pane.id === id);
  if (own >= 0) {
    // A page already here moves one place; the index counts it as still present.
    return place === 'left'
      ? Math.max(0, own - 1)
      : Math.min(split.panes.length, own + 2);
  }
  const focused = split.panes.findIndex((pane) => pane.key === split.focused);
  return place === 'left' ? focused : focused + 1;
};

/**
 * Put a page at a place in the order, moving it when it is already shown.
 * Without room for another, it takes over the page beside that place.
 */
export function placeSplitTab(
  split: SplitView,
  id: string,
  place: PagePlace,
  capacity: number,
): { split: SplitView; replaced?: string } {
  const index = placeIndex(split, id, place);
  const own = split.panes.findIndex((pane) => pane.id === id);
  if (own >= 0) {
    const pane = split.panes[own];
    const panes = split.panes.filter((entry) => entry !== pane);
    panes.splice(index > own ? index - 1 : index, 0, pane);
    return { split: { panes, focused: pane.key } };
  }
  if (split.panes.length >= capacity) {
    const last = split.panes.length - 1;
    const pane =
      split.panes[
        Math.max(0, Math.min(last, place === 'left' ? index - 1 : index))
      ];
    return { split: selectSplitTab(split, id, pane.key), replaced: pane.id };
  }
  const average =
    splitWeights(split).reduce((sum, weight) => sum + weight, 0) /
    split.panes.length;
  const pane = newPane(id, average);
  const panes = [...split.panes];
  panes.splice(index, 0, pane);
  return { split: { panes, focused: pane.key } };
}

/** The first page stays; the second opens on the chosen side of it. */
export function createSplit(
  current: string,
  added: string,
  place: PagePlace,
): SplitView {
  const pane = newPane(added);
  const base = newPane(current);
  return {
    panes: place === 'left' || place === 0 ? [pane, base] : [base, pane],
    focused: pane.key,
  };
}

/** Remove panes, keeping focus nearby. Null once a single page is left. */
export function filterSplit(
  split: SplitView,
  keep: (pane: SplitPane) => boolean,
): SplitView | null {
  const panes = split.panes.filter(keep);
  if (panes.length === split.panes.length) return split;
  if (panes.length < 2) return null;
  if (panes.some((pane) => pane.key === split.focused))
    return { ...split, panes };
  const index = split.panes.findIndex((pane) => pane.key === split.focused);
  return { panes, focused: panes[Math.min(index, panes.length - 1)].key };
}

/** Closing a tab closes its panel; other tabs are never pulled in. */
export const repairSplitView = (split: SplitView, apps: IApp[]) =>
  filterSplit(split, (pane) =>
    apps.some((app) => app.id === pane.id && !app.archived),
  );

/** Move the divider after `index` so the page before it takes `share` of the pair. */
export function resizeSplit(
  weights: readonly number[],
  index: number,
  share: number,
): number[] {
  const pair = weights[index] + weights[index + 1];
  const next = [...weights];
  next[index] = pair * share;
  next[index + 1] = pair - next[index];
  return next;
}
