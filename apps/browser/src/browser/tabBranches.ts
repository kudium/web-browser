import { getDomain } from 'tldts';
import { groupTabs, isGroupHomeTab, loginProfileKey } from '../utils/groups';
import type { IApp } from '../types';

export interface TabBranch { tab: IApp; children: TabBranch[] }
const savedParentId = (tab: IApp) => tab.parentTabId === undefined ? tab.openerTabId : tab.parentTabId;
// A pin is always visible at the group root. Unpinning restores the saved link.
export const tabParentId = (tab: IApp) => tab.tabPinned ? undefined : savedParentId(tab);
/** Visual hierarchy only. Chromium continues to own opener and session state. */
export function tabBranches(tabs: IApp[]): TabBranch[] {
  const nodes = new Map(tabs.map(tab => [tab.id, { tab, children: [] } as TabBranch]));
  const roots: TabBranch[] = [];
  const visited = new Set<string>();
  const cyclic = new Set<string>();
  for (const node of nodes.values()) {
    const chain: string[] = [];
    const positions = new Map<string, number>();
    let current: TabBranch | undefined = node;
    while (current && !visited.has(current.tab.id)) {
      const position = positions.get(current.tab.id);
      if (position !== undefined) {
        chain.slice(position).forEach(id => cyclic.add(id));
        break;
      }
      positions.set(current.tab.id, chain.length);
      chain.push(current.tab.id);
      const parentId = tabParentId(current.tab);
      current = parentId ? nodes.get(parentId) : undefined;
    }
    chain.forEach(id => visited.add(id));
  }
  for (const node of nodes.values()) {
    const parentId = tabParentId(node.tab);
    const parent = parentId && nodes.get(parentId);
    if (parent && !cyclic.has(node.tab.id) && parent.tab.sessionId === node.tab.sessionId &&
      (parent.tab.spaceId || 'default') === (node.tab.spaceId || 'default')) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}
/** Change visual nesting only; Chromium's opener and login session stay intact. */
export function setTabParent(tabs: IApp[], sourceId: string, parentId: string | null): IApp[] {
  const source = tabs.find(tab => tab.id === sourceId && !tab.archived);
  if (!source) throw new Error('This tab is no longer open.');
  if (parentId !== null) {
    const parent = tabs.find(tab => tab.id === parentId && !tab.archived);
    if (!parent || parent.sessionId !== source.sessionId || (parent.spaceId || 'default') !== (source.spaceId || 'default'))
      throw new Error('Choose a parent in the same tab group.');
    const visited = new Set<string>();
    let current: IApp | undefined = parent;
    while (current) {
      if (current.id === sourceId || visited.has(current.id)) throw new Error('A tab cannot be nested inside itself.');
      visited.add(current.id);
      // Check dormant links too, so unpinning cannot create a cycle.
      const next = savedParentId(current);
      current = next ? tabs.find(tab => tab.id === next && !tab.archived) : undefined;
    }
  }
  return tabs.map(tab => tab.id === sourceId ? { ...tab, parentTabId: parentId } : tab);
}
/** Reordering a tab already on the main list is not a request to keep it there. */
export function dropTabParent(tabs: IApp[], source: IApp, parentId: string | null): IApp[] {
  if (source.tabPinned) return tabs;
  return parentId === null && !nestedTabParent(tabs, source) ? tabs : setTabParent(tabs, source.id, parentId);
}
/** Folder presentation stays one level deep without rewriting Chromium openers. */
export function folderTabBranches(tabs: IApp[], enabled = true): TabBranch[] {
  if (!enabled) return tabs.map(tab => ({ tab, children: [] }));
  const order = new Map(tabs.map((tab, index) => [tab.id, index]));
  return tabBranches(tabs).map(root => {
    const children: TabBranch[] = [];
    const pending = [...root.children];
    while (pending.length) {
      const node = pending.pop()!;
      children.push({ tab: node.tab, children: [] });
      pending.push(...node.children);
    }
    children.sort((a, b) => order.get(a.tab.id)! - order.get(b.tab.id)!);
    return { tab: root.tab, children };
  });
}
export function dismissTabLinks(tabs: IApp[], sourceId: string) {
  const source = tabs.find(tab => tab.id === sourceId && !tab.archived);
  const branches = tabBranches(tabs.filter(tab => !tab.archived && tab.sessionId === source?.sessionId));
  const find = (entries: TabBranch[]): TabBranch | undefined => {
    for (const entry of entries) {
      if (entry.tab.id === sourceId) return entry;
      const found = find(entry.children);
      if (found) return found;
    }
    return undefined;
  };
  const branch = source && find(branches);
  const ids = new Set(branch ? branchDescendants(branch).map(tab => tab.id) : []);
  return { source, ids: [...ids], tabs: tabs.map(tab => ids.has(tab.id) ? { ...tab, archived: true } : tab) };
}
export function branchDescendants(branch: TabBranch): IApp[] {
  return branch.children.flatMap(child => [child.tab, ...branchDescendants(child)]);
}

/** Only live, same-group links shown by the tree qualify for nested close.
 * In particular, a stale opener or a malformed cycle must not remove a root. */
export function nestedTabParent(tabs: IApp[], tab: IApp) {
  const id = tabParentId(tab);
  if (!id || tab.archived) return undefined;
  const members = tabs.filter(item => !item.archived && item.sessionId === tab.sessionId &&
    (item.spaceId || 'default') === (tab.spaceId || 'default'));
  const parent = members.find(item => item.id === id);
  if (!parent || tabBranches(members).some(root => root.tab.id === tab.id)) return undefined;
  return parent;
}

export function closeTabInTree(tabs: IApp[], tab: IApp, parent: IApp | undefined) {
  return tabs.map(item => {
    if (item.id === tab.id) return { ...item, archived: true };
    if (parent && !item.archived && tabParentId(item) === tab.id &&
        item.sessionId === tab.sessionId && (item.spaceId || 'default') === (tab.spaceId || 'default'))
      return { ...item, parentTabId: parent.id };
    return item;
  });
}


/** Nest related roots in a single workspace edit. Never rewrite a live opener.
 * Auto tidy passes the tabs it may move, and which are new: older tabs lead. */
export function tidyGroupTabs(tabs: IApp[], group: IApp, movable?: ReadonlySet<string>, fresh?: ReadonlySet<string>): IApp[] {
  const members = groupTabs(tabs, group);
  const roots = tabBranches(members);
  const memberIds = new Set(members.map(tab => tab.id));
  const sites = new Map<string, TabBranch[]>();
  const domains = new Map<string, string>();
  for (const branch of roots) {
    const { tab } = branch;
    // A manual move to the main list is an explicit opt-out from automatic nesting.
    if (movable && tab.parentTabId === null && !branch.children.length && !tab.tabPinned && !isGroupHomeTab(tab)) continue;
    // Skip cycles and pins that will return to a parent when unpinned.
    if (memberIds.has(savedParentId(tab) || '')) continue;
    let url: URL;
    try { url = new URL(tab.url); } catch { continue; }
    if (!['https:', 'http:'].includes(url.protocol)) continue;
    // Use the registrable domain, including private suffixes such as github.io.
    // Cache only for this pass, so the renderer retains no browsing history here.
    const host = url.hostname;
    let domain = domains.get(host);
    if (!domain) {
      domain = getDomain(host, { allowPrivateDomains: true }) || host;
      domains.set(host, domain);
    }
    const key = JSON.stringify([loginProfileKey(tab), domain, url.port]);
    const related = sites.get(key) || [];
    related.push(branch);
    sites.set(key, related);
  }
  const parents = new Map<string, string>();
  const protectedRoot = (tab: IApp) => tab.tabPinned || isGroupHomeTab(tab);
  for (const related of sites.values()) {
    if (related.length < 2) continue;
    const parent = related.find(branch => isGroupHomeTab(branch.tab)) ||
      related.find(branch => branch.tab.tabPinned) ||
      related.find(branch => branch.children.length) ||
      related.find(branch => !fresh?.has(branch.tab.id)) || related[0];
    for (const branch of related) {
      if (movable && !movable.has(branch.tab.id)) continue;
      // A branch moves whole: its own nested tabs keep their parent.
      if (branch !== parent && !protectedRoot(branch.tab))
        parents.set(branch.tab.id, parent.tab.id);
    }
  }
  if (!parents.size) return tabs;
  return tabs.map(tab => parents.has(tab.id) ? { ...tab, parentTabId: parents.get(tab.id)! } : tab);
}
