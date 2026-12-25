import { groupSlots, type GroupSlot } from '../browser/shortcuts';
import type { IApp } from '../types';
import { groupKey } from './groups';

export type GroupAssignments = Partial<Record<GroupSlot, string>>;

export function parseAssignments(raw: string | null): GroupAssignments {
  try {
    const data = JSON.parse(raw || '{}');
    const result: GroupAssignments = {};
    const seen = new Set<string>();
    for (const n of groupSlots) {
      const id = data?.[n];
      if (typeof id === 'string' && id && !seen.has(id)) {
        result[n] = id;
        seen.add(id);
      }
    }
    return result;
  } catch { return {}; }
}

export function assignGroup(current: GroupAssignments, id: string, slot?: GroupSlot) {
  const next = { ...current };
  for (const n of groupSlots) if (next[n] === id) delete next[n];
  if (slot !== undefined) next[slot] = id;
  return next;
}

/** Match sidebar order, independent of transient filters and collapsed collections. */
export function groupNavigation(groups: IApp[], folders: { id: string }[], separateUnpinned: boolean,
  assignments: GroupAssignments) {
  const top: IApp[] = [];
  const bottom: IApp[] = [];
  const collections = new Map(folders.map(folder => [folder.id, [] as IApp[]]));
  for (const group of groups) {
    const collection = group.folderId && collections.get(group.folderId);
    if (collection) collection.push(group);
    else if (separateUnpinned && group.pinned === false) bottom.push(group);
    else top.push(group);
  }
  const ordered = [...top, ...Array.from(collections.values()).flat(), ...bottom];
  const byId = new Map(ordered.map(item => [groupKey(item), item]));
  const byGroup = new Map<string, GroupSlot>();
  const slots = new Map<GroupSlot, IApp>();
  for (const n of groupSlots) {
    const id = assignments[n];
    const item = id && byId.get(id);
    if (item) {
      slots.set(n, item);
      byGroup.set(groupKey(item), n);
    }
  }
  const free = groupSlots.filter(n => !slots.has(n));
  for (const item of ordered) {
    if (byGroup.has(groupKey(item))) continue;
    const n = free.shift();
    if (!n) break;
    slots.set(n, item);
    byGroup.set(groupKey(item), n);
  }
  return { ordered, byGroup, slots };
}
