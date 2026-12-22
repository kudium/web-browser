import {deviceTools} from './devices';
import type { AICapabilityOutcome } from './aiCapabilityContracts';
import type { AIThinking } from './aiThinking';
import { AI_PROVIDERS } from './aiProviders';
export interface AISettings {
  engine?: import('./aiEngines').AIEngine;
  openCodeModel?: string;
  t3Model?: string;
  engineProviders?: Array<{id:string;label:string}>;
  endpoint: string;
  model: string;
  hasKey: boolean;
  remembered: boolean;
  providers?: Array<{ endpoint: string; model: string; hasKey: boolean; remembered: boolean }>;
  thinking?: AIThinking;
  contextManagement?: boolean;
  richResponses?: boolean;
  groupContextPolicy?: import('./aiGroupContextPolicy').AIGroupContextPolicy;
  contextWindow?: import('./aiContextWindow').AIContextWindow;
}
export interface AIUsage {
  /** Local schema characters, not provider-reported tokens. */
  toolSchemaCharacters?: number;
  toolDiscoveryCalls?: number;
  toolDiscoveryMisses?: number;
  requestAttempts?: number;
  streamingFallbacks?: number;
  requestsWithUsage?: number;
  firstTextMs?: number;
  requests: number;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
  cacheWriteTokens?: number;
  durationMs: number;
  toolCalls: number;
  usageReported: boolean;
}
export interface AIExecution {
  capabilityOutcomes?: AICapabilityOutcome[];
  incomplete: boolean;
  pendingActions: number;
  observations: number;
  applied: number;
  verifiedWrites: number;
  startedCommands: number;
  reviewedCommands: number;
  successfulCommands?: number;
  failedCommands?: number;
  unfinishedCommands?: number;
  errors: number;
}
export type AIReaction = 'helpful' | 'unhelpful' | 'love';
export interface AIEvent {
  messageId?: string;
  reaction?: AIReaction;
  feedbackId?: string;
  suggestions?: string[];
  execution?: AIExecution;
  usage?: AIUsage;
  workingTabIds?: string[];
  agentId?: string;
  agentName?: string;
  conversationId?: string;
  source?: 'external';
  tabId?: string;
  active?: boolean;
  resumable?: boolean;
  type:
    | 'status'
    | 'partial'
    | 'message'
    | 'error'
    | 'handoff'
    | 'done'
    | 'activity'
    | 'feedback'
    /** The tab where the AI needs the person; no tabId clears it. */
    | 'attention';
  contextNotice?: string;
  text: string;
}

export interface AITaskStatus {
  conversationId?: string;
  externalBusy?: boolean;
  activities?: Array<{ agentId: string; agentName: string; conversationId?: string; workingTabIds: string[]; activeTabId?: string; feedbackId?: string }>;
  workingTabIds?: string[];
  activeTabId?: string;
  feedbackId?: string;
  busy: boolean;
  resumable: boolean;
  reason?: string;
  history?: Array<AIEvent | { type: 'user'; text: string }>;
}
export const AI_DEFAULTS = {
  endpoint: AI_PROVIDERS[0].endpoint,
  model: AI_PROVIDERS[0].model,
};
export const AI_PROJECT_TOOLS = [
  'get_project',
  'project_files',
  'project_scripts',
  'project_terminal',
] as const;
export type AIProjectTool = (typeof AI_PROJECT_TOOLS)[number];
/** Group configuration as one document (kudium.workspace.json) and browser preferences. */
export const AI_WORKSPACE_TOOLS = [
  'get_workspace_config',
  'apply_workspace_config',
  'setup_project',
  'get_config_schema',
  'get_config',
  'update_config',
  'reset_config',
  'get_config_history',
  'get_preferences',
  ...deviceTools,
  'set_preferences',
] as const;
export type AIWorkspaceTool = (typeof AI_WORKSPACE_TOOLS)[number];
export const AI_TOOLS = [
  'read_chat_ui',
  'list_skills',
  'read_skill',
  ...AI_PROJECT_TOOLS,
  ...AI_WORKSPACE_TOOLS,
  'export_audit_log',
  'request_user_feedback',
  'request_personal_data',
  'read_hook_api',
  'read_global_hooks',
  'save_global_hook',
  'hook_session',
  'test_hook',
  'read_site_hooks',
  'configure_site_hooks',
  'find_hook_personal_data',
  'search_personal_data',
  'read_personal_data',
  'fill_personal_data',
  'save_personal_data',
  'manage_note',
  'create_todo',
  'update_todo',
  'list_notes',
  'list_todos',
  'create_activity',
  'create_email_alias',
  'get_email_context',
  'list_email_aliases',
  'wait_for_email',
  'capture_personal_form',
  'attach_personal_document',
  'upload_chat_attachment',

  'list_autofill_data',
  'list_saved_logins',
  'fill_saved_login',
  'get_access',
  'request_access',
  'list_groups',
  'find_tabs',
  'switch_group',
  'save_flow',
  'read_clipboard',
  'write_clipboard',
  'read_activity_log',
  'get_operation',
  'stage_upload',
  'set_scope',
  'resolve_reference',
  'create_task',
  'hand_off',
  'resume_control',
  'set_page_appearance',
  'read_page',
  'evaluate',
  'read_options',
  'extract_rows',
  'screenshot',
  'handle_dialog',
  'list_tabs',
  'get_current_tab',
  'create_group',
  'new_tab',
  'select_tab',
  'navigate',
  'click',
  'click_at',
  'fill_form',
  'type',
  'select_options',
  'upload_files',
  'download_file',
  'read_download',
  'list_downloads',
  'get_download',
  'control_download',
  'scroll',
  'back',
  'forward',
  'reload',
  'hover',
  'double_click',
  'press_key',
  'wait_until',
  'drag',
  'drag_at',
  'wheel',
  'list_frames',
  'find_element',
  'close_tab',
  'act',
  'run_script',
  'wait_event',
  'read_console',
  'read_requests',
  'set_viewport',
] as const;
export type AITool = (typeof AI_TOOLS)[number];
export function aiURL(value: unknown): string {
  if (typeof value !== 'string') throw new Error('A URL is required.');
  const url = new URL(value);
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error(
      'Only HTTP and HTTPS URLs without credentials are supported.'
    );
  return url.href;
}

/** Provider credentials and conversations require TLS outside local models. */
export function aiProviderURL(value: unknown): string {
  const url = new URL(aiURL(value));
  if (
    url.protocol !== 'https:' &&
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  )
    throw new Error(
      'AI providers require HTTPS. HTTP is supported only on localhost, 127.0.0.1, or ::1 for local models.'
    );
  return url.href;
}
