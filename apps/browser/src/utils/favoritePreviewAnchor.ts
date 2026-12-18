type Side = 'right' | 'left' | 'bottom';
type Measurable = { getBoundingClientRect: () => DOMRect };

/** Icon tiles in the Favorites grid, not the vertical Favorites list. */
export const isFavoriteIconTile = (anchor: HTMLElement) =>
  !!anchor.closest('.favorites-grid') &&
  !anchor.closest('.favorites-space-layout[data-layout="list"]');

/**
 * Hover previews for Favorites icon tiles open beside the sidebar, level with the
 * tile, so they never cover the neighbouring favorites or the group list the
 * pointer is heading for. Narrow windows without room on either side fall back
 * below the tile.
 */
export function favoriteTilePreviewPlacement(
  anchor: HTMLElement,
  popupWidth: number,
): { side: Side; anchor: Measurable } {
  const edge =
    anchor.closest<HTMLElement>('#workspace-sidebar') ||
    anchor.closest<HTMLElement>('.favorites-grid') ||
    anchor;
  const room = popupWidth + 16;
  const bounds = edge.getBoundingClientRect();
  const side: Side =
    bounds.right + room <= window.innerWidth
      ? 'right'
      : bounds.left - room >= 0
        ? 'left'
        : 'bottom';
  if (side === 'bottom') return { side, anchor: { getBoundingClientRect: () => anchor.getBoundingClientRect() } };
  return {
    side,
    anchor: {
      // Measured on every reposition so scrolling and resizing stay aligned.
      getBoundingClientRect: () => {
        const tile = anchor.getBoundingClientRect();
        const outer = edge.getBoundingClientRect();
        const x = side === 'right' ? outer.right : outer.left;
        return new DOMRect(x, tile.top, 0, tile.height);
      },
    },
  };
}
