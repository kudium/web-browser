import type { AIEvent } from './ai';

export interface AIActivity {
  agentId: string;
  agentName: string;
  conversationId?: string;
  workingTabIds: string[];
  activeTabId?: string;
  feedbackId?: string;
}
export function updateAIActivities(
  previous: Record<string, AIActivity>,
  event: AIEvent,
): Record<string, AIActivity> {
  const id = event.agentId || 'builtin';
  if (event.type === 'done' || event.type === 'handoff') {
    if (!previous[id]) return previous;
    const next = { ...previous };
    delete next[id];
    return next;
  }
  if (event.type !== 'activity' && event.type !== 'feedback') return previous;
  const prior = previous[id];
  const current = prior
    ? { ...prior }
    : {
        agentId: id,
        agentName:
          event.agentName || (id === 'builtin' ? 'Kudium AI' : 'External AI'),
        workingTabIds: [],
        conversationId:
          id === 'builtin' || id.startsWith('chat:')
            ? event.conversationId
            : undefined,
      };
  if (event.agentName) current.agentName = event.agentName;
  const updated =
    event.type === 'feedback'
      ? { ...current, feedbackId: event.feedbackId }
      : {
          ...current,
          conversationId:
            id === 'builtin' || id.startsWith('chat:')
              ? (event.conversationId ?? current.conversationId)
              : undefined,
          workingTabIds: event.workingTabIds || [],
          activeTabId: event.active ? event.tabId : undefined,
          feedbackId: event.feedbackId,
        };
  if (!updated.workingTabIds.length && !updated.feedbackId) {
    if (!prior) return previous;
    const next = { ...previous };
    delete next[id];
    return next;
  }
  // Consecutive tool steps often publish identical tab ownership. Reuse the
  // snapshot so React can skip rebuilding the tab strip and sidebar.
  if (
    prior &&
    prior.activeTabId === updated.activeTabId &&
    prior.feedbackId === updated.feedbackId &&
    prior.agentName === updated.agentName &&
    prior.conversationId === updated.conversationId &&
    prior.workingTabIds.length === updated.workingTabIds.length &&
    prior.workingTabIds.every((tab, i) => tab === updated.workingTabIds[i])
  )
    return previous;
  return { ...previous, [id]: updated };
}

/** Working tabs include earlier steps. Only live targets should animate. */
export function activeAIByTab(activities: Record<string, AIActivity>) {
  const names = new Map<string, Set<string>>();
  for (const { activeTabId, agentName, feedbackId } of Object.values(
    activities,
  )) {
    if (!activeTabId || feedbackId) continue;
    const agents = names.get(activeTabId) ?? new Set<string>();
    agents.add(agentName);
    names.set(activeTabId, agents);
  }
  const labels = new Map<string, string>();
  for (const [id, agents] of names)
    labels.set(id, `AI working: ${[...agents].join(', ')}`);
  return labels;
}
