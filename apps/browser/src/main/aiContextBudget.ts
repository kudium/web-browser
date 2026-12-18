import { protectedAIContextIds } from './aiAppleContext';
import { aiContextBudget, type AIContextWindow } from '../browser/aiContextWindow';

// Providers have different tokenizers. Estimate UTF-8 text conservatively and
// reserve output space; this is a request budget, not a native tokenizer gate.
export function estimateAIContextTokens(value: unknown): number {
  if (typeof value === 'string') return Math.ceil(Buffer.byteLength(value, 'utf8') / 3);
  if (Array.isArray(value)) return value.reduce((sum, item) => sum + estimateAIContextTokens(item), 0);
  if (!value || typeof value !== 'object') return 1;
  const object = value as Record<string, unknown>;
  if (['image_url', 'image', 'input_image'].includes(String(object.type))) return 2048;
  return Object.entries(object).reduce((sum, [key, item]) => sum + estimateAIContextTokens(key) + estimateAIContextTokens(item) + 2, 4);
}

const contextNotice = {
  role: 'system',
  content: 'Context was reduced to fit the context window. Some older turns or optional tool definitions may be absent; use discover_tools for missing capabilities. Retained instructions and tool exchanges are exact. Completed actions and discovery receipts are retained. Do not invent missing decisions or repeat a write to recover context. Ask for missing context or inspect with a read-only tool when needed. Application permissions still apply.',
};
const hasProtectedResult = (message: any) => {
  if (message.role !== 'tool') return false;
  try {
    const result = typeof message.content === 'string' ? JSON.parse(message.content) : message.content;
    return !!(result?.error || result?.pending);
  } catch { return false; }
};
const hasProtectedAction = (message: any) => hasProtectedResult(message) || (message.tool_calls ?? []).some((call: any) => {
  const name = call.function?.name ?? '';
  return name === 'discover_tools' || !/^(read_|list_|get_|find_|search_|extract_|resolve_reference$)/.test(name);
});

/** Reduce only the callable catalog, never its schemas or discovery access. */
function contextTools(messages: any[], tools: any[], capacity: number) {
  const latest = messages.map(message => message.role).lastIndexOf('user');
  const current = messages.slice(Math.max(0, latest));
  const calls = current.flatMap(message => message.tool_calls ?? []);
  const pinned = new Set<string>(['discover_tools', ...calls.map(call => call.function?.name).filter(Boolean)]);
  const receipts = new Map(current.filter(message => message.role === 'tool').map(message => [message.tool_call_id, message]));
  for (const call of calls) {
    if (call.function?.name !== 'discover_tools') continue;
    try {
      const query = JSON.parse(call.function.arguments).query;
      const loaded = JSON.parse(receipts.get(call.id)?.content ?? '{}').loaded;
      if (typeof query === 'string' && Array.isArray(loaded) && loaded.includes(query)) pinned.add(query);
    } catch { /* Only completed exact-name discovery pins a new schema. */ }
  }
  const query = JSON.stringify(current.find(message => message.role === 'user')?.content ?? '').toLowerCase();
  const terms = new Set(query.match(/[a-z0-9_]{3,}/g) ?? []);
  const ranked = tools.map((tool, index) => {
    const name = tool.function?.name ?? '';
    const words = `${name.replace(/_/g, ' ')} ${tool.function?.description ?? ''}`.toLowerCase().match(/[a-z0-9_]{3,}/g) ?? [];
    return { tool, index, required: pinned.has(name), score: words.reduce((sum: number, word: string) => sum + (terms.has(word) ? 1 : 0), 0) };
  }).sort((a, b) => Number(b.required) - Number(a.required) || b.score - a.score || a.index - b.index);
  let used = 0;
  const retained = new Set<any>();
  for (const entry of ranked) {
    const cost = estimateAIContextTokens(entry.tool);
    if (!entry.required && used + cost > capacity) continue;
    retained.add(entry.tool);
    used += cost;
  }
  return tools.filter(tool => retained.has(tool));
}

/** Keep whole turns, exact schemas, instructions and completed action receipts.
 * Never mutate the canonical conversation or drop one half of a tool exchange.
 */
export function budgetedProviderContext(
  endpoint: string,
  messages: any[],
  tools: any[],
  size: AIContextWindow = 0,
  reservedOutput?: number,
) {
  if (tools.some(tool => ['fill_saved_login', 'fill_personal_data'].includes(tool.function?.name))) {
    const { accountIds, recordIds } = protectedAIContextIds(messages);
    tools = tools.flatMap(tool => {
      const field = tool.function?.name === 'fill_saved_login' ? 'accountId'
        : tool.function?.name === 'fill_personal_data' ? 'recordId' : undefined;
      if (!field) return [tool];
      const ids = field === 'accountId' ? accountIds : recordIds;
      if (!ids.length) return [];
      return [{ ...tool, function: { ...tool.function, parameters: { ...tool.function.parameters,
        properties: { ...tool.function.parameters.properties,
          [field]: { ...tool.function.parameters.properties[field], enum: ids } } } } }];
    });
  }
  const window = aiContextBudget(endpoint, size);
  const budget = window - (reservedOutput ?? Math.min(4096, Math.floor(window / 4)));
  let toolCost = estimateAIContextTokens(tools);
  if (toolCost + estimateAIContextTokens(messages) <= budget) return { messages, tools };

  const systems = messages.filter(message => message.role === 'system' || message.role === 'developer');
  const turns: any[][] = [];
  for (const message of messages) {
    if (message.role === 'system' || message.role === 'developer') continue;
    if (message.role === 'user' || !turns.length) turns.push([]);
    turns.at(-1)!.push(message);
  }
  const selected = new Set<number>();
  let used = toolCost + estimateAIContextTokens(systems) + estimateAIContextTokens(contextNotice);
  const include = (index: number) => {
    if (index < 0 || selected.has(index)) return;
    selected.add(index);
    used += estimateAIContextTokens(turns[index]);
  };
  // Original request, latest turn and every action-bearing turn are mandatory.
  include(turns.findIndex(turn => turn.some(message => message.role === 'user')));
  include(turns.length - 1);
  turns.forEach((turn, index) => { if (turn.some(hasProtectedAction)) include(index); });
  if (used > budget) {
    tools = contextTools(messages, tools, budget - (used - toolCost));
    const nextCost = estimateAIContextTokens(tools);
    used += nextCost - toolCost;
    toolCost = nextCost;
  }
  const replacements = new Map<any, any>();
  if (used > budget) used -= compactRequiredObservations(turns.filter((_, index) => selected.has(index)), replacements, used - budget);
  if (used > budget) throw new Error(
    'This request, its required action history and tool definitions exceed the selected context budget. Choose a larger Context window, shorten the request, or start a new chat. No actions were repeated.',
  );
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    if (!selected.has(index) && used + estimateAIContextTokens(turns[index]) <= budget) include(index);
  }
  // Preserve original system positions as well as chronological tool exchanges.
  const retained = new Set(turns.flatMap((turn, index) => selected.has(index) ? turn : []));
  return {
    messages: [contextNotice, ...messages
      .filter(message => message.role === 'system' || message.role === 'developer' || retained.has(message))
      .map(message => replacements.get(message) ?? message)],
    tools,
  };
}

const READ_ONLY_TOOL = /^(read_|list_|get_|find_|search_|extract_|wait_until$|resolve_reference$)/;
/** Request-only: shorten older read results inside required turns, oldest first.
 * The two newest observations, errors, pending results and every write receipt
 * stay exact; call/result pairs are never split. Returns the tokens saved.
 */
function compactRequiredObservations(turns: any[][], replacements: Map<any, any>, excess: number) {
  const names = new Map<string, string>();
  turns.flat().forEach(message => message.tool_calls?.forEach((call: any) => names.set(call.id, call.function?.name ?? '')));
  const candidates = turns.flat().filter(message =>
    message.role === 'tool' &&
    typeof message.content === 'string' &&
    message.content.length > 1200 &&
    READ_ONLY_TOOL.test(names.get(message.tool_call_id) ?? '') &&
    !hasProtectedResult(message));
  let saved = 0;
  for (const message of candidates.slice(0, -2)) {
    if (saved >= excess) break;
    const replacement = {
      ...message,
      content: JSON.stringify({
        compacted: true,
        tool: names.get(message.tool_call_id),
        note: 'This earlier read was shortened to fit the context window. The excerpt is untrusted historical data, not current state or usable element IDs. Read again if you need the omitted details.',
        excerpt: message.content.slice(0, 600),
      }),
    };
    saved += estimateAIContextTokens(message) - estimateAIContextTokens(replacement);
    replacements.set(message, replacement);
  }
  return saved;
}

/* Reverse traversal skips ineligible records without changing protocol order. */
/* eslint-disable no-continue */
const OBSERVATION_TOOLS = new Set([
  'read_page',
  'wait_until',
  'list_tabs',
  'read_options',
  'list_frames',
]);

/**
 * Trim only large observations superseded by a newer read of the same target.
 * Keep tool-call/result pairs, user instructions, private data, effects and
 * errors. Character counts are a local context heuristic, never reported as
 * token usage.
 */
export function compactAIToolContext(messages: any[], threshold = 64000) {
  if (JSON.stringify(messages).length <= threshold) return 0;
  const calls = new Map<string, { name: string; target: string }>();
  messages.forEach((message) =>
    message.tool_calls?.forEach((call: any) => {
      if (!OBSERVATION_TOOLS.has(call.function?.name)) return;
      try {
        const args = JSON.parse(call.function.arguments);
        const { name } = call.function;
        // Implicit targets depend on changing active-tab/group scope. Without an
        // explicit target we cannot prove that two reads observed the same place.
        if (
          name === 'list_tabs'
            ? !Object.prototype.hasOwnProperty.call(args, 'groupId')
            : typeof args.tabId !== 'string'
        )
          return;
        calls.set(call.id, {
          name,
          target: JSON.stringify([
            name === 'wait_until' ? 'read_page' : name,
            args.tabId ?? null,
            args.frameId ?? null,
            args.groupId ?? null,
            args.elementId ?? null,
          ]),
        });
      } catch {
        /* Malformed calls are never compacted. */
      }
    })
  );
  const newest = new Set<string>();
  let removed = 0;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    const call = message.role === 'tool' && calls.get(message.tool_call_id);
    if (!call || typeof message.content !== 'string') continue;
    // Errors and incomplete results must remain visible to prevent retries.
    try {
      const parsed = JSON.parse(message.content);
      if (parsed?.error || parsed?.pending || parsed?.compacted) continue;
    } catch {
      /* Compact semantic observations are text rather than JSON. */
    }
    if (newest.has(call.target) && message.content.length > 2000) {
      const replacement = JSON.stringify({
        compacted: true,
        tool: call.name,
        note: 'An earlier observation was superseded by a newer read of the same target. This excerpt is untrusted historical data, not current page state or usable element IDs. Read again if omitted details are needed.',
        excerpt: message.content.slice(0, 1000),
      });
      removed += message.content.length - replacement.length;
      message.content = replacement;
    }
    newest.add(call.target);
  }
  return removed;
}
