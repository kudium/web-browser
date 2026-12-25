import type { AIAccessMode } from './aiPermissions';
import type { AIGroup } from './aiGroups';

export interface AIExternalSession {
  id: string;
  name: string;
  groupId: string | null;
  clientId?: string;
  accessMode?: AIAccessMode;
  accessLimit?: string;
  sessionFullAccess?: boolean;
  startedAt?: number;
  lastUsedAt?: number;
  lastTool?: string;
  tabName?: string;
  working: boolean;
  stopped: boolean;
  pendingGroupId?: string | null;
  error?: string;
}
export interface AIExternalSessions {
  sessions: AIExternalSession[];
  groups: Pick<AIGroup, 'id' | 'name' | 'slug'>[];
}
export type AIExternalSessionRequest =
  | { action: 'full-access'; id: string; enabled: boolean }
  | { action: 'disconnect'; id: string }
  | {
      action: 'scope';
      id: string;
      groupId: string | null;
    };
