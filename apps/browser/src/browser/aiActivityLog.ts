import {deviceTools} from './devices';
/** Metadata by default; optional debug inputs are redacted in the main process. */
export interface AIActivityLogEntry {
  id: number;
  revision?: number;
  time: number;
  source: 'internal' | 'external';
  agent: string;
  controllerId?: string;
  conversationId?: string;
  tabId?: string;
  groupId?: string;
  groupName?: string;
  tabName?: string;
  tool?: string;
  intent?: string;
  frameId?: string;
  sourceSha256?: string;
  debug?: { arguments: string; script?: string };
  kind: 'tool' | 'approval' | 'scope' | 'error' | 'lifecycle' | 'inference';
  model?: string;
  toolCalls?: number;
  requestedTools?: string[];
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  durationMs?: number;
  files?: string[];
  downloadId?: string;
  transferState?: string;
  receivedBytes?: number;
  /** How the action was allowed: without a prompt, by the person, or by an earlier approval. */
  allowedBy?: AIActivityAllowance;
  accessMode?: 'ask' | 'standard' | 'full';
  /** Website host the action ran on. */
  site?: string;
  /** Visible label of the control acted on; typed values are never recorded. */
  target?: string;
  /** Actions worth a look when they ran without asking. */
  sensitive?: boolean;
  summary: string;
}
export type AIActivityAllowance = 'automatic' | 'trusted' | 'remembered' | 'approved' | 'not-needed';
export const AI_ACTIVITY_ALLOWANCE_LABELS: Record<AIActivityAllowance, string> = {
  automatic: 'Automatic (Full access)',
  trusted: 'Automatic (trusted group)',
  remembered: 'Earlier approval',
  approved: 'Approved by you',
  'not-needed': 'No approval needed',
};
/** Changes that matter if they happened without the person seeing a prompt. */
export const AI_SENSITIVE_ACTIVITY = new Set([
  ...deviceTools,
  'type', 'fill_form', 'fill_saved_login', 'fill_personal_data', 'attach_personal_document',
  'upload_files', 'upload_chat_attachment', 'download_file', 'evaluate', 'run_script', 'act',
  'project_terminal', 'project_files', 'project_scripts', 'close_tab', 'set_preferences', 'update_config', 'reset_config', 'update_todo',
  'apply_workspace_config', 'setup_project', 'configure_site_hooks', 'save_global_hook',
  'save_personal_data', 'write_clipboard', 'read_clipboard', 'handle_dialog', 'request_access', 'set_scope',
]);

const clean = (value: unknown, limit = 80) =>
  typeof value === 'string'
    ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit)
    : '';
/** A label from a selector like text=Pay or role=button[name=Pay]. */
const selectorLabel = (selector: unknown) => {
  const value = clean(selector, 200);
  const named = /\[name=["']?([^"'\]]+)["']?\]/.exec(value)?.[1];
  if (named) return clean(named);
  const text = /^text=(.+)$/.exec(value)?.[1];
  return text ? clean(text.replace(/^["']|["']$/g, '')) : '';
};
const hostOf = (value: unknown) => {
  try {
    return typeof value === 'string' ? new URL(value).host : '';
  } catch {
    return '';
  }
};

/**
 * One readable line per action, e.g. "Clicked “Pay”". Built only from the
 * tool name, a control's visible label and host names, never typed text,
 * scripts, commands or values.
 */
export function aiActivitySummary(tool: string, args: Record<string, unknown> = {}, target = '') {
  const label = clean(target) || selectorLabel(args.selector);
  const quoted = label ? ` “${label}”` : '';
  const count = (value: unknown, noun: string) =>
    Array.isArray(value) && value.length ? `${value.length} ${noun}${value.length === 1 ? '' : 's'}` : `${noun}s`;
  switch (tool) {
    case 'click': case 'click_at': return `Clicked${quoted || ' on the page'}`;
    case 'double_click': return `Double-clicked${quoted || ' on the page'}`;
    case 'hover': return `Pointed at${quoted || ' the page'}`;
    case 'type': return `Typed into${quoted || ' a field'}`;
    case 'press_key': return `Pressed ${clean(args.key, 20) || 'a key'}${label ? ` in${quoted}` : ''}`;
    case 'select_options': return `Chose an option${label ? ` in${quoted}` : ''}`;
    case 'fill_form': return 'Filled a form';
    case 'fill_saved_login': return 'Filled a saved login';
    case 'fill_personal_data': return 'Filled saved details';
    case 'attach_personal_document': return 'Attached a saved document';
    case 'upload_files': return `Uploaded ${count(args.paths, 'file')}`;
    case 'download_file': return `Downloaded a file${hostOf(args.url) ? ` from ${hostOf(args.url)}` : ''}`;
    case 'navigate': return `Opened ${hostOf(args.url) || 'a page'}`;
    case 'new_tab': return `Opened a new tab${hostOf(args.url) ? ` on ${hostOf(args.url)}` : ''}`;
    case 'back': return 'Went back';
    case 'forward': return 'Went forward';
    case 'reload': return 'Reloaded the page';
    case 'close_tab': return 'Closed a tab';
    case 'scroll': case 'wheel': return 'Scrolled';
    case 'read_page': case 'find_element': case 'extract_rows': case 'read_options': return 'Read the page';
    case 'screenshot': return 'Took a screenshot';
    case 'wait_until': case 'wait_event': return 'Waited for the page';
    case 'evaluate': return 'Ran a script on the page';
    case 'run_script': case 'act': return 'Ran several steps';
    case 'project_terminal': return 'Ran a terminal command';
    case 'project_files': return 'Worked with project files';
    case 'hand_off': return 'Handed control to you';
    case 'request_user_feedback': return 'Asked you a question';
    case 'handle_dialog': return 'Answered a website dialog';
    case 'get_config_schema': return 'Checked available browser settings';
    case 'get_config': return 'Read browser settings';
    case 'get_config_history': return 'Checked browser settings history';
    case 'update_config':
    case 'reset_config': return args.preview ? 'Previewed browser settings' : 'Changed browser settings';
    case 'set_preferences': return 'Changed browser settings';
    case 'write_clipboard': return 'Copied to the clipboard';
    case 'read_clipboard': return 'Read the clipboard';
    case 'list_tabs': case 'get_current_tab': case 'find_tabs': return 'Checked open tabs';
    case 'select_tab': return 'Switched tabs';
    case 'create_todo': return 'Added a todo';
    case 'update_todo': return args.todoChange === 'complete' ? 'Completed a todo' : args.todoChange === 'undo' ? 'Reopened a todo' : 'Moved a todo to another day';
    case 'list_todos': return 'Checked your todos';
    default: return tool.replace(/_/g, ' ').replace(/^./, (first) => first.toUpperCase());
  }
}
export const AI_ACTIVITY_LOG_LIMIT = 500;
export class AIActivityLogStore {
  debugCapture = false;
  private sequence = 0;
  clearedThrough = 0;
  private entries: AIActivityLogEntry[] = [];
  append(value: Omit<AIActivityLogEntry, 'id' | 'time'>) {
    const entry = { ...value, ...(!this.debugCapture && {debug: undefined}), id: ++this.sequence, time: Date.now() };
    this.entries.push(entry);
    if (this.entries.length > AI_ACTIVITY_LOG_LIMIT)
      this.entries.splice(0, this.entries.length - AI_ACTIVITY_LOG_LIMIT);
    return entry;
  }
  update(id: number, value: Partial<AIActivityLogEntry>) {
    const index = this.entries.findIndex((entry) => entry.id === id);
    if (index < 0) return undefined;
    const previous = this.entries[index];
    const entry = {
      ...previous,
      ...value,
      ...(!this.debugCapture && {debug: undefined}),
      id,
      time: previous.time,
      revision: (previous.revision || 0) + 1,
    };
    this.entries[index] = entry;
    return entry;
  }
  setDebugCapture(enabled: boolean) {
    this.debugCapture = enabled;
    if (!enabled) this.entries = this.entries.map(({debug: _debug, ...entry}) => ({...entry, revision:(entry.revision || 0) + 1}));
  }
  readMetadata() {
    return this.entries.map(({debug: _debug, ...entry}) => entry);
  }
  /** Entries kept from an earlier run, oldest first. */
  restore(entries: AIActivityLogEntry[]) {
    this.entries = entries.slice(-AI_ACTIVITY_LOG_LIMIT);
    this.sequence = Math.max(this.sequence, ...this.entries.map((entry) => entry.id));
  }
  clear() {
    this.entries = [];
    this.clearedThrough = this.sequence;
    return this.clearedThrough;
  }
  /** Entries from `cutoff` on; older ones are dropped. */
  read(cutoff = 0) {
    if (this.entries.some((entry) => entry.time < cutoff))
      this.entries = this.entries.filter((entry) => entry.time >= cutoff);
    return this.entries.slice();
  }
}
export function mergeAIActivityLog(
  current: AIActivityLogEntry[],
  incoming: AIActivityLogEntry[],
) {
  const entries = new Map(current.map((entry) => [entry.id, entry]));
  incoming.forEach((entry) => {
    if ((entries.get(entry.id)?.revision || 0) <= (entry.revision || 0))
      entries.set(entry.id, entry);
  });
  return [...entries.values()]
    .sort((a, b) => a.id - b.id)
    .slice(-AI_ACTIVITY_LOG_LIMIT);
}

/** File-transfer metadata is allowlisted separately from sensitive tool payloads. */
export function aiTransferLogMetadata(
  tool: string,
  args: Record<string, unknown>,
  result?: unknown,
): Partial<AIActivityLogEntry> {
  const filename = (value: string) =>
    value
      .split(/[\\/]/)
      .pop()!
      .replace(/[\u0000-\u001f]/g, '')
      .slice(0, 160);
  if (tool === 'upload_files' && Array.isArray(args.paths))
    return {
      files: args.paths
        .filter(
          (value): value is string =>
            typeof value === 'string' &&
            (/^\//.test(value) || /^[a-z]:[\\/]/i.test(value)),
        )
        .slice(0, 100)
        .map(filename),
    };
  if (
    !['download_file', 'get_download', 'control_download'].includes(tool) ||
    !result ||
    typeof result !== 'object'
  )
    return {};
  const value = result as Record<string, unknown>;
  const id = value.downloadId || value.id;
  return {
    ...(typeof value.name === 'string'
      ? { files: [filename(value.name)] }
      : {}),
    ...(typeof id === 'string' && /^[a-z0-9_-]{1,100}$/i.test(id)
      ? { downloadId: id }
      : {}),
    ...(typeof value.state === 'string' &&
    [
      'pending',
      'progressing',
      'completed',
      'cancelled',
      'interrupted',
    ].includes(value.state)
      ? { transferState: value.state }
      : {}),
    ...(typeof value.receivedBytes === 'number' &&
    Number.isFinite(value.receivedBytes) &&
    value.receivedBytes >= 0
      ? { receivedBytes: value.receivedBytes }
      : {}),
  };
}
