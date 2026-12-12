import { createHash } from 'node:crypto';
import { parse } from 'acorn';
import type { AIActivityLogEntry } from '../browser/aiActivityLog';

const REDACTED = '[redacted]';
const PRIVATE_FIELD = /password|pwd|secret|token|auth|cookie|headers?|credential|key|session|otp|code|cvv|card|ssn|signature|email|phone|address|text|value|body|content|data|base64|files?|paths?|directory|prompt|source|intent/i;
const IDENTIFIER_FIELD = /^(tabId|frameId|snapshotId|action|type|mode)$/;

/** Conservative input capture. Free text and file bytes never enter diagnostics. */
export function redactActivityArguments(args: unknown): string {
  let remaining = 128;
  const seen = new WeakSet<object>();
  const visit = (value: unknown, key = '', depth = 0): unknown => {
    if (--remaining < 0 || depth > 6) return '[omitted]';
    if (PRIVATE_FIELD.test(key)) return REDACTED;
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number') return !Number.isFinite(value) ? '[non-finite]' : Math.abs(value) > 999999 ? REDACTED : value;
    if (typeof value === 'string')
      return IDENTIFIER_FIELD.test(key) && /^[a-z0-9_.:-]{1,160}$/i.test(value) ? value : REDACTED;
    if (typeof value !== 'object') return '[omitted]';
    if (seen.has(value)) return '[circular]';
    seen.add(value);
    if (Array.isArray(value)) return value.slice(0, 32).map(item => visit(item, key, depth + 1));
    const result: Record<string, unknown> = {};
    for (const [name, property] of Object.entries(Object.getOwnPropertyDescriptors(value)).slice(0, 32))
      Object.defineProperty(result, name.slice(0, 80), { enumerable: true, value: 'value' in property ? visit(property.value, name, depth + 1) : '[accessor omitted]' });
    return result;
  };
  try {
    const json = JSON.stringify(visit(args));
    return json.length <= 8192 ? json : '[Arguments omitted: capture exceeds 8 KiB]';
  } catch { return '[Arguments could not be captured]'; }
}

/** Preserve code structure, removing literals and comments before storage. */
export function redactActivityScript(source: string): string {
  if (source.length > 32768) return '[Script omitted: capture exceeds 32 KiB]';
  const spans: Array<{start: number; end: number; replacement: string}> = [];
  try {
    parse(source, {
      ecmaVersion: 'latest', allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true,
      onComment: (_block, _text, start, end) => spans.push({start,end,replacement:'/* redacted comment */'}),
      onToken: token => {
        if (['string', 'template', 'invalidTemplate', 'regexp', 'num'].includes(token.type.label))
          spans.push({start:token.start,end:token.end,replacement:token.type.label === 'num' ? '0 /* redacted */' : token.type.label.includes('emplate') ? '[redacted]' : '"[redacted]"'});
      },
    });
    let output = '', cursor = 0;
    for (const span of spans.sort((a,b)=>a.start-b.start)) {
      output += source.slice(cursor, span.start) + span.replacement;
      cursor = span.end;
    }
    output += source.slice(cursor);
    return output.length <= 32768 ? output : '[Script omitted: redacted capture exceeds 32 KiB]';
  } catch { return '[Script omitted: unable to safely parse source]'; }
}

export function aiActivityToolMetadata(tool: string, args: Record<string, unknown>): Partial<AIActivityLogEntry> {
  if (tool !== 'evaluate' || typeof args.source !== 'string') return {};
  return {
    sourceSha256: createHash('sha256').update(args.source).digest('hex'),
    ...(typeof args.intent === 'string' ? {intent:args.intent.slice(0,200)} : {}),
    ...(typeof args.frameId === 'string' ? {frameId:args.frameId.slice(0,160)} : {}),
  };
}
export function aiActivityDebugCapture(tool: string, args: unknown): NonNullable<AIActivityLogEntry['debug']> {
  const source = tool === 'evaluate' && args && typeof args === 'object' ? (args as Record<string, unknown>).source : undefined;
  return {
    arguments: redactActivityArguments(args),
    ...(typeof source === 'string' ? {script:redactActivityScript(source)} : {}),
  };
}
