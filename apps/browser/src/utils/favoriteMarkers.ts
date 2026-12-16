export interface FavoriteIdentity {
  key: string;
  /** What the tile draws. Leave empty for locked or mixed-icon tiles. */
  icon?: string;
  name: string;
}

/** Tell apart tiles that draw the same icon: by initial, or by number when initials match. */
export function favoriteMarkers(items: FavoriteIdentity[]): Map<string, string> {
  const alike = new Map<string, FavoriteIdentity[]>();
  items.forEach((item) => {
    if (!item.icon) return;
    const group = alike.get(item.icon);
    if (group) group.push(item);
    else alike.set(item.icon, [item]);
  });
  const markers = new Map<string, string>();
  alike.forEach((group) => {
    if (group.length < 2) return;
    const initials = group.map(
      ({ name }) => name.match(/[\p{L}\p{N}]/u)?.[0].toLocaleUpperCase() || '',
    );
    const distinct =
      initials.every(Boolean) && new Set(initials).size === group.length;
    group.forEach((item, index) =>
      markers.set(item.key, distinct ? initials[index] : String(index + 1)),
    );
  });
  return markers;
}
