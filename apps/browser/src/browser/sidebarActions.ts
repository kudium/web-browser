export type NoteCreationAction = 'note' | 'todo' | 'today';
export interface NotesScopeRequest {
  scope: string;
  token: number;
  action?: NoteCreationAction;
}
export interface SidebarMenuRequest {
  pane: 'assistant' | 'tasks' | 'developer' | 'notes' | 'activity' | 'email';
  notesScope?: string;
  conversationId?: string;
  activityLog?: boolean;
  creation?: NoteCreationAction | 'chat';
  token: number;
}
