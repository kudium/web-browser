export interface TabIdentity {
  id: string;
  title: string;
  url: string;
  customName?: string;
}

/** An empty page has no identity of its own, so never show its raw address. */
export const tabPageTitle = (title: string | undefined, fallback: string) => {
  const value = title || fallback;
  return value === 'about:blank' ? 'New tab' : value;
};

const isNewTab = (tab: TabIdentity) =>
  !tab.customName &&
  tab.url === 'about:blank' &&
  tabPageTitle(tab.title, 'New tab') === 'New tab';

/** Presentation only: keep stored titles and user names intact. */
export function smartTabLabels(
  tabs: TabIdentity[],
  enabled = true
): Map<string, string> {
  const labels = new Map<string, string>();
  tabs.forEach((tab) => {
    let label = isNewTab(tab) ? 'New tab' : tab.customName || tab.title;
    if (enabled && !tab.customName && !isNewTab(tab)) {
      const peers = tabs.filter(
        (peer) => peer.id !== tab.id && !peer.customName
      );
      let prefixLength = 0;
      peers.forEach((peer) => {
        if (peer.title === tab.title) return;
        let index = 0;
        while (
          index < Math.min(peer.title.length, tab.title.length) &&
          peer.title[index].toLowerCase() === tab.title[index].toLowerCase()
        )
          index += 1;
        const shared = tab.title.slice(0, index).replace(/\S+$/, '');
        if (shared.trim().length >= 4)
          prefixLength = Math.max(prefixLength, shared.length);
      });
      if (prefixLength)
        label =
          tab.title
            .slice(prefixLength)
            .replace(/^[\s:|–—-]+/, '')
            .trim() || tab.title;
      if (peers.some((peer) => peer.title === tab.title)) {
        try {
          const url = new URL(tab.url);
          const path = decodeURIComponent(url.pathname)
            .split('/')
            .filter(Boolean)
            .reverse()
            .join(' / ')
            .replace(/[-_]+/g, ' ');
          label = path || url.hostname;
        } catch {
          label = tab.title;
        }
      }
    }
    labels.set(tab.id, label);
  });
  const originalLabels = new Map(labels);
  if (enabled)
    tabs.forEach((tab) => {
      if (tab.customName || isNewTab(tab)) return;
      const label = labels.get(tab.id) || tab.title;
      const matches = tabs.filter(
        (peer) => originalLabels.get(peer.id) === label && !peer.customName
      );
      if (matches.length > 1)
        labels.set(
          tab.id,
          `${label} · ${matches.findIndex((peer) => peer.id === tab.id) + 1}`
        );
    });
  return labels;
}

/** Label work is per group; reuse it until that group's titles or order change. */
export function createTabLabelCache(limit = 64) {
  const cache = new Map<string, { signature: string; labels: Map<string, string> }>();
  return (key: string, tabs: TabIdentity[], enabled = true) => {
    const signature = JSON.stringify([
      enabled,
      ...tabs.map((tab) => [tab.id, tab.title, tab.url, tab.customName]),
    ]);
    const cached = cache.get(key);
    if (cached?.signature === signature) return cached.labels;
    const labels = smartTabLabels(tabs, enabled);
    cache.delete(key);
    if (cache.size >= limit) cache.delete(cache.keys().next().value!);
    cache.set(key, { signature, labels });
    return labels;
  };
}
