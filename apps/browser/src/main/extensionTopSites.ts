import { getBrowsingHistory } from './history';
import type { ElectronChromeExtensions } from 'electron-chrome-extensions';

export function attachExtensionTopSites(api: ElectronChromeExtensions, profile: string) {
  const ctx = (api as unknown as { ctx: { router: { apiHandler(): (name: string, callback: () => unknown, options: {permission: string}) => void } } }).ctx;
  ctx.router.apiHandler()('topSites.get', () => {
    const sites = new Map<string, {url: string; title: string; visits: number; last: number}>();
    for (const entry of getBrowsingHistory()) {
      if (entry.profile !== profile) continue;
      try {
        const url = new URL(entry.url);
        if (!/^https?:$/.test(url.protocol) || url.username || url.password) continue;
        const previous = sites.get(url.origin);
        sites.set(url.origin, {url: url.origin + '/', title: !previous || entry.visitedAt >= previous.last ? entry.title : previous.title, visits: (previous?.visits || 0) + 1, last: Math.max(previous?.last || 0, entry.visitedAt)});
      } catch {}
    }
    return [...sites.values()].sort((a,b) => b.visits-a.visits || b.last-a.last).slice(0,20).map(({url,title})=>({url,title}));
  }, {permission:'topSites'});
}
