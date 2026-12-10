import type { AIGroup } from './aiGroups';

export interface AIExternalSession {
  id: string;
  name: string;
  groupId: string | null;
  working: boolean;
  stopped: boolean;
  pendingGroupId?: string | null;
  error?: string;
}
export interface AIExternalSessions {
  sessions: AIExternalSession[];
  groups: Pick<AIGroup, 'id' | 'name' | 'slug'>[];
}
export type AIExternalSessionRequest = {
  action: 'scope';
  id: string;
  groupId: string | null;
};
