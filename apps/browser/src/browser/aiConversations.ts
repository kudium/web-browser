import type { AIEvent, AIReaction } from './ai';
import type { AITaskMemory } from './aiTaskMemory';

export type AIConversationEvent =
  | AIEvent
  | {
      type: 'user';
      text: string;
      responseReaction?: AIReaction;
      responseDecision?: boolean;
      attachments?: Array<{
        id: string;
        name: string;
        kind: 'image' | 'document';
      }>;
      contexts?: Array<{ id: string; kind: 'tab' | 'group' | 'hook'; name: string }>;
    };
export interface AIConversationSummary {
  id: string;
  title: string;
  updatedAt: number;
  paused: boolean;
  running?: boolean;
}
export interface AIConversationsState {
  undoDeletion?: { id: string; title: string; expiresAt: number };
  taskMemory?: AITaskMemory;
  engineProject?: import('./aiEngines').AIEngineProject;
  workspaceScope?: string;
  groupId?: string | null;
  selectedId: string;
  busy?: boolean;
  feedbackId?: string;
  streamingText?: string;
  queue?: import('./aiComposer').AIQueueState;
  conversations: AIConversationSummary[];
  history: AIConversationEvent[];
  draft: string;
  storageNotice?: string;
}
type DraftChange = { draft?: string; expectedDraft?: string; fromId?: string };
export type AIConversationRequest =
  | { action: 'react'; id: string; messageId: string; reaction: AIReaction | null }
  | { action: 'clear-memory'; id: string }
  | { action: 'list' }
  | { action: 'reorder'; id: string; beforeId: string | null }
  | { action: 'rename'; id: string; title: string }
  | ({ action: 'create' } & DraftChange)
  | ({ action: 'workspace'; id: string; groupId: string | null } & DraftChange)
  | ({ action: 'select' | 'delete' | 'undo-delete'; id: string } & DraftChange)
  | { action: 'draft'; id: string; draft: string; expectedDraft?: string };
