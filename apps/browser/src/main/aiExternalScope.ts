import type { IApp } from '../types';
import type { AIGroupContextPolicy } from '../browser/aiGroupContextPolicy';
import { aiGroupId, aiGroups, scopedAITabs } from '../browser/aiGroups';
import { parseTabReference, tabDeepLink } from '../browser/tabReferences';

/** Matches the MCP idle limit: an app that reconnects later starts fresh. */
export const EXTERNAL_SCOPE_MEMORY_MS = 30 * 60 * 1000;
const MAX_REMEMBERED = 64;

/**
 * Some apps open a new MCP session for every request, which would silently undo
 * set_scope. Remember the group per authenticated app, in memory only. Entries
 * come only from changes the Group context setting allowed or the user approved,
 * so reconnecting keeps that decision; moving to any other group is reviewed as
 * usual. Clear the memory when the setting changes.
 */
export class AIExternalScopeMemory {
  private entries = new Map<string, { groupId: string | null; at: number }>();

  constructor(private now: () => number = Date.now) {}

  remember(app: string, groupId: string | null) {
    this.entries.delete(app);
    this.entries.set(app, { groupId, at: this.now() });
    if (this.entries.size > MAX_REMEMBERED)
      this.entries.delete(this.entries.keys().next().value!);
  }

  /** Keep an app in use from expiring, without adopting another session's group. */
  touch(app: string, groupId: string | null) {
    const entry = this.entries.get(app);
    if (entry && entry.groupId === groupId) entry.at = this.now();
  }

  forget(app: string) {
    this.entries.delete(app);
  }

  clear() {
    this.entries.clear();
  }

  /** The group a new session starts in. Only free switching may widen `inherited`. */
  initial(
    app: string,
    options: {
      policy: AIGroupContextPolicy;
      tabs: IApp[];
      inherited: string | null;
      preferred: string | null;
    }
  ): string | null {
    const { policy, tabs, inherited, preferred } = options;
    const entry = this.entries.get(app);
    const candidates: (string | null)[] = [];
    if (entry && this.now() - entry.at < EXTERNAL_SCOPE_MEMORY_MS)
      candidates.push(entry.groupId);
    if (policy === 'always-allow') candidates.push(preferred);
    for (const candidate of candidates) {
      try {
        scopedAITabs(tabs, candidate);
        return candidate;
      } catch {
        /* The group was closed, moved or locked since. */
      }
    }
    return policy === 'always-allow' ? null : inherited;
  }
}

/** The group a shared link points to, when it is open but outside this scope. */
export function aiLinkedGroupOutsideScope(
  tabs: IApp[],
  reference: string,
  scope: string | null
): string | undefined {
  const link = parseTabReference(reference);
  if (!link || scope === null) return undefined;
  const id = JSON.stringify([link.group, link.space]);
  const matches = (list: IApp[]) =>
    list.some((tab) => !tab.archived && aiGroupId(tab) === id);
  return matches(tabs) && !matches(scopedAITabs(tabs, scope)) ? id : undefined;
}

/** Names and links only, so an app in one group can see where else it may switch. */
export function aiOtherGroups(tabs: IApp[], scope: string | null) {
  if (scope === null) return [];
  const inside = new Set(scopedAITabs(tabs, scope).map(aiGroupId));
  return aiGroups(tabs)
    .filter((group) => !inside.has(group.id))
    .map((group) => {
      const source = tabs.find(
        (tab) => !tab.archived && aiGroupId(tab) === group.id
      )!;
      return {
        id: group.id,
        name: group.name,
        collectionName: source.collectionName || null,
        deepLink: tabDeepLink(source, true),
      };
    });
}
