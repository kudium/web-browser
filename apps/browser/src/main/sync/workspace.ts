import type { SyncCategories } from '../../browser/cloudSync';
import type { IncomingSnapshot } from './snapshot';
import { validateIncomingSnapshot } from './snapshot';

export type WorkspaceKind = 'space' | 'folder' | 'tab' | 'open' | 'preference';
export interface WorkspaceEntry {
  kind: WorkspaceKind;
  id: string;
  spaceId?: string;
  clock: number;
  actor: string;
  order: number;
  orderClock?: number;
  orderActor?: string;
  value?: Record<string, any>;
  fields?: Record<string, { clock: number; actor: string }>;
}
export interface WorkspaceDocument {
  kind: 'kudium-workspace';
  version: 1;
  deviceId: string;
  entries: WorkspaceEntry[];
}
export interface WorkspaceContinuity {
  entries: WorkspaceEntry[];
  baseline: WorkspaceEntry[];
  categories: Pick<SyncCategories, 'workspace' | 'openTabs' | 'preferences'>;
  revision?: number;
}
const identity = (entry: WorkspaceEntry) => JSON.stringify([entry.kind, entry.spaceId || '', entry.id]);
export const workspaceKindEnabled = (kind: WorkspaceKind, categories: SyncCategories) =>
  kind === 'open' ? categories.openTabs : kind === 'preference' ? categories.preferences : categories.workspace;
const content = (entry: WorkspaceEntry) => JSON.stringify(entry.value);
const fieldVersion = (entry: WorkspaceEntry, key: string) => entry.fields?.[key] || { clock: entry.clock, actor: entry.actor };
const newer = (a: { clock: number; actor: string }, b: { clock: number; actor: string }) =>
  a.clock > b.clock || (a.clock === b.clock && a.actor > b.actor);
export function workspaceEntries(snapshot: IncomingSnapshot): WorkspaceEntry[] {
  const entries: WorkspaceEntry[] = [];
  const add = (kind: WorkspaceKind, value: Record<string, any>, order: number, spaceId?: string) =>
    entries.push({ kind, id: value.id, ...(spaceId ? { spaceId } : {}), clock: snapshot.createdAt, actor: snapshot.deviceId, order, value });
  snapshot.workspace?.spaces.forEach((space, index) => {
    add('space', { ...space, folders: [] }, index);
    space.folders.forEach((folder, order) => add('folder', folder, order, space.id));
  });
  snapshot.workspace?.apps.forEach((tab, index) => add('tab', tab, index));
  snapshot.openTabs?.forEach((tab, index) => add('open', tab, index));
  Object.entries(snapshot.preferences || {}).forEach(([key, setting], index) => add('preference', { id: key, setting }, index));
  return entries;
}

/** Field registers preserve unrelated edits. Entity clocks resolve removal
 * versus a deliberate edit/recreation; ordering has an independent register. */
export function mergeWorkspaceEntries(...lists: WorkspaceEntry[][]): WorkspaceEntry[] {
  const entries = new Map<string, WorkspaceEntry>();
  for (const list of lists) for (const entry of list) {
    const key = identity(entry);
    const prior = entries.get(key);
    const wins = !prior || entry.clock > prior.clock ||
        (entry.clock === prior.clock && (entry.actor > prior.actor ||
          (entry.actor === prior.actor && String(content(entry)) > String(content(prior)))));
    let value = wins ? entry : prior!;
    if (entry.value && prior?.value) {
      const data: Record<string, any> = {};
      const fields: NonNullable<WorkspaceEntry['fields']> = {};
      const keys = [...new Set([...Object.keys(entry.value), ...Object.keys(prior.value),
        ...Object.keys(entry.fields || {}), ...Object.keys(prior.fields || {})])].sort();
      for (const field of keys) {
        const a = fieldVersion(entry, field), b = fieldVersion(prior, field);
        const source = newer(a, b) ? entry : newer(b, a) ? prior
          : String(JSON.stringify(entry.value[field])) > String(JSON.stringify(prior.value[field])) ? entry : prior;
        fields[field] = fieldVersion(source, field);
        if (Object.prototype.hasOwnProperty.call(source.value, field)) data[field] = source.value![field];
      }
      value = { ...value, value: data, fields };
    } else if (value.value) {
      value = { ...value, fields: Object.fromEntries([...new Set([...Object.keys(value.value), ...Object.keys(value.fields || {})])]
        .sort().map((field) => [field, fieldVersion(value, field)])) };
    }
    const entryOrderClock = entry.orderClock ?? entry.clock;
    const priorOrderClock = prior?.orderClock ?? prior?.clock ?? -1;
    const order = !prior || entryOrderClock > priorOrderClock ||
      (entryOrderClock === priorOrderClock && (entry.orderActor || entry.actor) > (prior.orderActor || prior.actor)) ? entry : prior;
    entries.set(key, { ...value, order: order.order, orderClock: order.orderClock ?? order.clock, orderActor: order.orderActor || order.actor });
  }
  if (entries.size > 20000) throw new Error('Synced workspace history is too large.');
  return [...entries.values()].sort((a, b) => identity(a).localeCompare(identity(b)));
}

export function updateWorkspaceContinuity(
  prior: WorkspaceContinuity | undefined, snapshot: IncomingSnapshot, categories: SyncCategories,
): WorkspaceContinuity {
  const current = workspaceEntries(snapshot);
  const selected = { workspace: categories.workspace, openTabs: categories.openTabs, preferences: categories.preferences };
  if (!prior) return { entries: mergeWorkspaceEntries(current.map((entry) => ({ ...entry, clock: 0 }))), baseline: current, categories: selected };
  const old = new Map(prior.baseline.map((entry) => [identity(entry), entry]));
  const next = new Map(current.map((entry) => [identity(entry), entry]));
  const changes: WorkspaceEntry[] = [];
  const existing = new Map(prior.entries.map((entry) => [identity(entry), entry]));
  const clock = Math.max(Date.now(), ...prior.entries.flatMap((entry) => [entry.clock, entry.orderClock || 0])) + 1;
  for (const entry of current) {
    const wasEnabled = workspaceKindEnabled(entry.kind, prior.categories as SyncCategories);
    const before = old.get(identity(entry));
    if (!wasEnabled) changes.push({ ...entry, clock: 0 });
    else if (!before || content(before) !== content(entry)) {
      const remote = existing.get(identity(entry));
      const value = { ...(remote?.value || entry.value) };
      const fields = { ...(remote?.fields || {}) };
      for (const field of new Set([...Object.keys(before?.value || {}), ...Object.keys(entry.value || {})])) {
        if (!before || JSON.stringify(before.value?.[field]) !== JSON.stringify(entry.value?.[field])) {
          if (Object.prototype.hasOwnProperty.call(entry.value, field)) value[field] = entry.value![field];
          else delete value[field];
          fields[field] = { clock, actor: snapshot.deviceId };
        } else if (!fields[field] && remote) fields[field] = fieldVersion(remote, field);
      }
      changes.push({ ...entry, value, fields, clock,
        orderClock: before?.order === entry.order ? remote?.orderClock ?? 0 : clock });
    }
    else if (before.order !== entry.order) changes.push({ ...(existing.get(identity(entry)) || entry),
      order: entry.order, orderClock: clock, orderActor: snapshot.deviceId });
  }
  for (const entry of prior.baseline) if (workspaceKindEnabled(entry.kind, categories) && !next.has(identity(entry)))
    changes.push({ ...entry, value: undefined, clock, actor: snapshot.deviceId });
  return { ...prior, entries: mergeWorkspaceEntries(prior.entries, changes), baseline: current, categories: selected };
}

export function workspaceSnapshot(entries: WorkspaceEntry[], deviceId: string, categories: SyncCategories): IncomingSnapshot {
  const values = (kind: WorkspaceKind) => entries.filter((entry) => entry.kind === kind && entry.value)
    .sort((a, b) => a.order - b.order || identity(a).localeCompare(identity(b))).map((entry) => entry.value!);
  const folders = entries.filter((entry) => entry.kind === 'folder' && entry.value);
  const spaces = values('space').map((space) => ({ ...space, folders: folders
    .filter((entry) => entry.spaceId === space.id)
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)).map((entry) => entry.value) }));
  return validateIncomingSnapshot({ version: 1, deviceId, createdAt: 0,
    ...(categories.workspace ? { workspace: { spaces, apps: values('tab') } } : {}),
    ...(categories.openTabs ? { openTabs: values('open') } : {}),
    ...(categories.preferences ? { preferences: Object.fromEntries(values('preference').map((entry) => [entry.id, entry.setting])) } : {}) });
}

/** Validate every register, including superseded values, before merging. */
export function validateWorkspaceDocument(value: unknown): WorkspaceDocument {
  const doc = value as WorkspaceDocument;
  const validId = (id: unknown) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id);
  if (!doc || doc.kind !== 'kudium-workspace' || doc.version !== 1 || !validId(doc.deviceId) ||
      Object.keys(doc).some((key) => !['kind', 'version', 'deviceId', 'entries'].includes(key)) ||
      !Array.isArray(doc.entries) || doc.entries.length > 20000) throw new Error('Invalid workspace continuity record');
  const seen = new Set<string>();
  for (const entry of doc.entries) {
    if (!entry || !['space', 'folder', 'tab', 'open', 'preference'].includes(entry.kind) || !validId(entry.id) || !validId(entry.actor) ||
        !Number.isSafeInteger(entry.clock) || entry.clock < 0 || entry.clock >= Number.MAX_SAFE_INTEGER - 1 ||
        !Number.isSafeInteger(entry.order) || entry.order < 0 || entry.order > 20000 ||
        (entry.orderClock !== undefined && (!Number.isSafeInteger(entry.orderClock) || entry.orderClock < 0 || entry.orderClock >= Number.MAX_SAFE_INTEGER - 1)) ||
        (entry.orderActor !== undefined && !validId(entry.orderActor)) ||
        (entry.kind === 'folder' ? !validId(entry.spaceId) : entry.spaceId !== undefined) ||
        Object.keys(entry).some((key) => !['kind', 'id', 'spaceId', 'clock', 'actor', 'order', 'orderClock', 'orderActor', 'value', 'fields'].includes(key)) ||
        seen.has(identity(entry))) throw new Error('Invalid workspace register');
    seen.add(identity(entry));
    if (entry.fields !== undefined) {
      const allowed = entry.kind === 'space' ? ['id','name','color','ambient','autoTidyTabs','useWebsiteColors','icon','iconEmoji','customColor','folders'] :
        entry.kind === 'folder' ? ['id','name'] : entry.kind === 'preference' ? ['id','setting'] :
        entry.kind === 'open' ? ['id','sessionId','spaceId','title','url'] :
        ['id','sessionId','spaceId','folderId','name','sessionName','sessionSlug','customName','tabPinned','parentTabId','tabLinksCollapsed','groupDisplay','sessionMode','tabDefaultURL','sessionHomeURL','homeUrl','favorite','tabFavorite','favoriteOrder','tabFavoriteOrder','pinned','archived'];
      if (!entry.fields || typeof entry.fields !== 'object' || Array.isArray(entry.fields) ||
          Object.keys(entry.fields).some((key) => !allowed.includes(key))) throw new Error('Invalid workspace field clocks');
      for (const field of Object.values(entry.fields)) if (!field || !Number.isSafeInteger(field.clock) ||
        field.clock < 0 || field.clock >= Number.MAX_SAFE_INTEGER - 1 || !validId(field.actor) ||
        Object.keys(field).some((key) => !['clock','actor'].includes(key))) throw new Error('Invalid workspace field clock');
    }
    if (entry.value === undefined) continue;
    if (!entry.value || typeof entry.value !== 'object' || Array.isArray(entry.value)) throw new Error('Invalid workspace value');
    if (entry.value.id !== entry.id) throw new Error('Workspace identity mismatch');
    if (entry.kind === 'preference') {
      if (Object.keys(entry.value).some((key) => !['id', 'setting'].includes(key))) throw new Error('Invalid synced preference');
      validateIncomingSnapshot({ version: 1, deviceId: doc.deviceId, createdAt: 0, preferences: { [entry.id]: entry.value.setting } });
    } else if (entry.kind === 'folder') {
      validateIncomingSnapshot({ version: 1, deviceId: doc.deviceId, createdAt: 0,
        workspace: { spaces: [{ id: entry.spaceId, name: '', color: 'iris', folders: [entry.value] }], apps: [] } });
    } else workspaceSnapshot([entry], doc.deviceId, { workspace: true, openTabs: true, preferences: true });
  }
  return doc;
}
