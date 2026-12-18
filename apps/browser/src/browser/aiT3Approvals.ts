import { AI_TOOLS } from './ai';

/** Extra choice offered with T3 Code decisions; grants Full access for this task only. */
export const T3_FULL_ACCESS_CHOICE = 'Full access for this task';

type T3Option = { decision: string; label: string };

/**
 * The provider's allow choice that lasts for this T3 session only. Permanent
 * "Always allow" is never chosen automatically.
 */
export function t3SessionAllow(options: readonly T3Option[]) {
  return (
    options.find((option) => /\ballow\b.*\bthis session\b/i.test(option.label)) ||
    options.find((option) => /^(allow|approve|accept)( once)?$/i.test(option.label.trim()))
  );
}

/**
 * T3 Code asks before each new tool of every MCP server. Kudium's own tools
 * already pass Kudium's access mode, approvals and scope checks, so asking
 * again in T3 only repeats the question.
 */
export function isKudiumToolApproval(prompt: string | undefined) {
  const match = /\bthe (kudium-?browser|kudiumbrowser) MCP server to run tool "([a-z_]+)"/i.exec(prompt || '');
  return !!match && (AI_TOOLS as readonly string[]).includes(match[2]);
}

/** Answer a T3 Code approval without the user when Kudium already governs it. */
export function automaticT3Decision(
  request: { type: 'approval' | 'question'; prompt?: string; options?: readonly T3Option[] },
  taskFullAccess: boolean
) {
  if (request.type !== 'approval') return undefined;
  const allow = t3SessionAllow(request.options || []);
  if (!allow) return undefined;
  return taskFullAccess || isKudiumToolApproval(request.prompt) ? allow.decision : undefined;
}
