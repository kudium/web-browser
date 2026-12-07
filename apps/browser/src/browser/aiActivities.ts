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
  const next = { ...previous };
  const current = previous[id]
    ? { ...previous[id] }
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
  next[id] =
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
  if (!next[id].workingTabIds.length && !next[id].feedbackId) delete next[id];
  return next;
}
