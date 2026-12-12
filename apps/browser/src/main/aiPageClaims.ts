// Shared across window-local AI coordinators. Only booleans/times leave main.
const claims = new Map<string, { owners: Set<object>; changedAt: number }>();
export function markAIPageClaim(tabId: string, owner: object, active: boolean) {
  let entry = claims.get(tabId);
  if (!entry && !active) return;
  if (!entry) { entry = { owners: new Set(), changedAt: Date.now() }; claims.set(tabId, entry); }
  const changed = active ? !entry.owners.has(owner) : entry.owners.has(owner);
  if (active) entry.owners.add(owner); else entry.owners.delete(owner);
  if (changed) entry.changedAt = Date.now();
  if (claims.size > 2048) for (const [id, value] of claims) {
    if (!value.owners.size && Date.now() - value.changedAt > 30 * 60 * 1000) claims.delete(id);
  }
}
export function aiPageClaim(tabId: string) {
  const entry = claims.get(tabId);
  return { busy: !!entry?.owners.size, changedAt: entry?.changedAt || 0 };
}
