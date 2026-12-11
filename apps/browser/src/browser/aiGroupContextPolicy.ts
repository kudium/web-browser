export const AI_GROUP_CONTEXT_POLICIES = [
  { id: 'ask-per-session', name: 'Ask per AI session' },
  { id: 'always-allow', name: 'Always allow' },
  { id: 'disallow', name: 'Disallow' },
  { id: 'ask-every-time', name: 'Ask every time' },
] as const;
export type AIGroupContextPolicy =
  (typeof AI_GROUP_CONTEXT_POLICIES)[number]['id'];
export const AI_GROUP_CONTEXT_DEFAULT: AIGroupContextPolicy = 'always-allow';
export const validAIGroupContextPolicy = (
  value: unknown,
): value is AIGroupContextPolicy =>
  AI_GROUP_CONTEXT_POLICIES.some((option) => option.id === value);
export const aiGroupContextPolicy = (value: unknown): AIGroupContextPolicy =>
  validAIGroupContextPolicy(value) ? value : AI_GROUP_CONTEXT_DEFAULT;
