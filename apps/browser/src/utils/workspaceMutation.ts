import type { IApp } from '../types';
import { AppManager } from './AppManager';

/** Commit the trusted main process's group import through the ordinary workspace save. */
export function applyWorkspaceMutation(
  changes: { id: string; changes: Partial<IApp> }[],
  additions: IApp[] = [],
  order?: string[]
) {
  const patches = new Map(changes.map((patch) => [patch.id, patch.changes]));
  const apps = AppManager.getAll();
  if (
    (!patches.size && !additions.length && !order) ||
    [...patches.keys()].some((id) => !apps.some((app) => app.id === id))
  )
    throw new Error('Tab is unavailable in this window');
  const ids = new Set(apps.map((app) => app.id));
  for (const app of additions) {
    if (ids.has(app.id)) throw new Error('Duplicate workspace tab');
    ids.add(app.id);
  }
  const next = [
    ...apps.map((app) =>
      patches.has(app.id) ? { ...app, ...patches.get(app.id) } : app
    ),
    ...additions,
  ];
  if (order) {
    if (order.length !== next.length || new Set(order).size !== next.length || order.some(id => !ids.has(id))) throw new Error('Workspace order changed.');
    const records = new Map(next.map(app => [app.id,app]));
    AppManager.set(order.map(id => records.get(id)!));
  } else AppManager.set(next);
}
