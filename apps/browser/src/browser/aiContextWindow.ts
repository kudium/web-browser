import { isAppleAIEndpoint } from './aiProviders';
import { aiContextModelKey } from './aiContextManagement';

export const AI_CONTEXT_WINDOWS = [0, 4096, 8192, 16384, 32768, 65536] as const;
export type AIContextWindow = (typeof AI_CONTEXT_WINDOWS)[number];
export type AIContextWindows = Record<string, AIContextWindow>;

export function validAIContextWindow(value: unknown): value is AIContextWindow {
  return AI_CONTEXT_WINDOWS.some((size) => size === value);
}

export function readAIContextWindows(value: unknown): AIContextWindows {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, AIContextWindow] =>
      validAIContextWindow(entry[1]),
    ),
  );
}

export function aiContextWindow(
  windows: AIContextWindows | undefined,
  endpoint: string,
  model: string,
): AIContextWindow {
  const value = windows?.[aiContextModelKey(endpoint, model)] ?? 0;
  return isAppleAIEndpoint(endpoint) && value > 4096 ? 0 : value;
}

export function updateAIContextWindow(
  windows: AIContextWindows | undefined,
  endpoint: string,
  model: string,
  value: unknown,
): AIContextWindows {
  const next = { ...windows };
  if (value === undefined) return next;
  if (!validAIContextWindow(value))
    throw new Error('Choose a supported context window.');
  if (isAppleAIEndpoint(endpoint) && value > 4096)
    throw new Error('Apple on-device AI has a fixed 4K context window.');
  const key = aiContextModelKey(endpoint, model);
  if (value === 0) delete next[key];
  else next[key] = value;
  return next;
}

/** Request budgets, not claims about an unknown provider's native capacity. */
export function aiContextBudget(endpoint: string, size: AIContextWindow = 0): number {
  if (isAppleAIEndpoint(endpoint)) return 4096;
  return size || 32768;
}
