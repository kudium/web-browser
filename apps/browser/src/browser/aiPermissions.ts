import { AITool } from './ai';

export const AI_ACCESS_MODES = [
  { id: 'ask', name: 'Ask first', detail: 'Approve each browser action.' },
  {
    id: 'standard',
    name: 'Standard',
    detail:
      'Browse and read automatically; approve page interactions and typing once per website and AI session, and review sensitive actions.',
  },
  {
    id: 'full',
    name: 'Full access',
    detail:
      'Automatically approve supported browser actions in scope, including actions using previously shared context.',
  },
] as const;
export type AIAccessMode = (typeof AI_ACCESS_MODES)[number]['id'];
/** Extra button on AI action reviews that also switches AI access to Full. */
export const AI_FULL_ACCESS_REVIEW_CHOICE = 'Allow and use Full access';
export const AI_FULL_ACCESS_REVIEW_DETAIL =
  'Allow and use Full access stops these questions: AI can act without asking for supported browser actions. Protected actions still ask. Change it anytime in the AI panel.';
export interface AIAccessStatus {
  mode: AIAccessMode;
  effectiveMode: AIAccessMode;
  taskOnly: boolean;
}
export function aiAccessMode(value: unknown): AIAccessMode {
  if (value !== 'ask' && value !== 'standard' && value !== 'full')
    throw new Error('Choose Ask first, Standard or Full access.');
  return value;
}

/** Read only the leading direct user instruction, never page/tool/model text. */
export function userTaskAccess(prompt: string): AIAccessMode | undefined {
  const match =
    /^(?:please\s+)?(?:use|enable|grant(?: you)?|i grant you|i give you|you have)\s+(full access|full control|standard(?: access)?|ask first)(?:\s+for (?:this|the) task)?(?:[.!:,;]|$)/i.exec(
      prompt.trim(),
    );
  if (match) {
    if (/^full/i.test(match[1])) return 'full';
    return /^standard/i.test(match[1]) ? 'standard' : 'ask';
  }
  if (
    /^(?:please\s+)?you (?:can|may) do anything(?:\s+for (?:this|the) task)?(?:[.!:,;]|$)/i.test(
      prompt.trim(),
    )
  )
    return 'full';
  return undefined;
}

export function requiresAIApproval(
  mode: AIAccessMode,
  tool: AITool,
  safeInteraction = false,
) {
  if (mode === 'full') return false;
  if (mode === 'ask') return true;
  if (
    [
      'new_tab',
      'select_tab',
      'navigate',
      'back',
      'forward',
      'reload',
      'scroll',
      'hover',
      'wheel',
      'set_page_appearance',
    ].includes(tool)
  )
    return false;
  // Page labels and native control types cannot prove that their handlers are
  // harmless. Heuristic safeInteraction hints never grant action authority.
  return true;
}

export function requiresAINavigationApproval(
  mode: AIAccessMode,
  source: string,
  destination: string,
) {
  if (mode === 'full') return false;
  if (mode === 'ask') return true;
  try {
    const from = new URL(source);
    const to = new URL(destination);
    return (
      !['http:', 'https:'].includes(from.protocol) || from.origin !== to.origin
    );
  } catch {
    return true;
  }
}

/** Local view changes do not send saved context to a website. */
export function requiresAIPrivateReview(tool: AITool): boolean {
  return !['select_tab', 'scroll', 'wheel', 'set_page_appearance'].includes(
    tool,
  );
}

/** Full access already delegates browser control, including explicit scope changes. */
export function aiScopeNeedsReview(
  current: string | null,
  next: string | null,
  mode: AIAccessMode,
): boolean {
  return current !== null && current !== next && mode !== 'full';
}

/** Shared effective mode for chat, local MCP, relay and their settings displays. */
export function aiEffectiveAccessMode(
  mode: AIAccessMode,
  ...ceilings: (AIAccessMode | undefined)[]
): AIAccessMode {
  const rank: Record<AIAccessMode, number> = { ask: 0, standard: 1, full: 2 };
  return ceilings.reduce<AIAccessMode>(
    (effective, ceiling) =>
      ceiling && rank[ceiling] < rank[effective] ? ceiling : effective,
    mode,
  );
}

/** External actions inherit the browser mode, never a cached chat/task override. */
export function aiExecutionAccessMode(request: {
  mode: AIAccessMode;
  taskMode?: AIAccessMode;
  external: boolean;
  trustedSession?: boolean;
  clientCeiling?: AIAccessMode;
  relayCeiling?: AIAccessMode;
}): AIAccessMode {
  return request.external
    ? aiEffectiveAccessMode(request.trustedSession ? 'full' : request.mode, request.clientCeiling, request.relayCeiling)
    : request.taskMode ?? request.mode;
}

/** Private context does not downgrade explicit Full browser access. */
export function requiresAIPrivateActionReview(
  mode: AIAccessMode,
  privateContext: boolean,
): boolean {
  return mode !== 'full' && privateContext;
}

/** One browser-action review decision. Dedicated vault and scope gates stay in their owners. */
export function requiresAIActionReview(request: {
  mode: AIAccessMode;
  tool: AITool;
  privateContext?: boolean;
  hardFloor?: boolean;
  scopeReview?: boolean;
  forceReview?: boolean;
  safeInteraction?: boolean;
}): boolean {
  if (request.hardFloor || request.scopeReview) return true;
  if (request.mode === 'full') return false;
  return (
    !!request.forceReview ||
    requiresAIPrivateActionReview(request.mode, !!request.privateContext) ||
    requiresAIApproval(request.mode, request.tool, request.safeInteraction)
  );
}

/**
 * Whether an action review offers "Allow and use Full access": only when Full
 * access would stop this kind of prompt and the client and relay limits allow
 * Full. Hard-floor and scope reviews still ask in Full access, so they never offer it.
 */
export function aiFullAccessReviewOffered(request: {
  mode: AIAccessMode;
  buttons?: readonly string[];
  clientCeiling?: AIAccessMode;
  relayCeiling?: AIAccessMode;
} & Omit<Parameters<typeof requiresAIActionReview>[0], 'mode'>): boolean {
  const { mode, buttons, clientCeiling, relayCeiling, ...review } = request;
  return (
    mode !== 'full' &&
    buttons?.length === 2 &&
    aiEffectiveAccessMode('full', clientCeiling, relayCeiling) === 'full' &&
    !requiresAIActionReview({ ...review, mode: 'full' })
  );
}

/** Non-element actions have only the page, script or dialog context to review. */
export function aiTransactionContext(...parts: string[]) {
  return parts.some(part =>
    /\b(pay|payment|purchase|checkout|transfer|withdraw|buy|sell|donate|refund|transaction|wallet|banking|swap|stake|subscribe)\b|place.?order|confirm.?order|send.?money|send.?funds|sign.?transaction|delete.?account|close.?account/i.test(part)
  );
}
