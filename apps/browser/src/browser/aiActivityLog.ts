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
  summary: string;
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
  clear() {
    this.entries = [];
    this.clearedThrough = this.sequence;
    return this.clearedThrough;
  }
  read() {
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
