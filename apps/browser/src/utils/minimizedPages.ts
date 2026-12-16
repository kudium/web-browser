/** A page set aside from a split. Its tab stays open; only its panel is away. */
export interface MinimizedPage {
  id: string;
  /** Its place in the split, so it returns to where it was. */
  index: number;
}
export const MINIMIZED_PAGE_LIMIT = 5;

/** Newest last. Beyond the limit the oldest simply returns to the tab list. */
export function minimizePage(
  pages: MinimizedPage[],
  page: MinimizedPage,
): MinimizedPage[] {
  return [...pages.filter((entry) => entry.id !== page.id), page].slice(
    -MINIMIZED_PAGE_LIMIT,
  );
}

/** Drop pages that are on screen or closed, keeping the array when unchanged. */
export function remainingMinimizedPages(
  pages: MinimizedPage[],
  visible: (string | undefined)[],
  open: (id: string) => boolean,
): MinimizedPage[] {
  const next = pages.filter(
    (page) => !visible.includes(page.id) && open(page.id),
  );
  return next.length === pages.length ? pages : next;
}
