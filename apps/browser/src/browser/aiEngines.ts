export type AIEngine = 'direct' | 'opencode' | 't3';
export const AI_ENGINES = [
  { id: 'direct', label: 'Direct API' },
  { id: 'opencode', label: 'OpenCode' },
  { id: 't3', label: 'T3 Code' },
];
export const aiEngine = (value: unknown): AIEngine =>
  value === 'opencode' || value === 't3' ? value : 'direct';
export function openCodeModel(value: string, engine = 'OpenCode') {
  const separator = value.indexOf('/');
  if (separator < 1 || separator === value.length - 1 || value.length > 240)
    throw new Error(`Choose a ${engine} provider and model.`);
  return {
    providerID: value.slice(0, separator),
    modelID: value.slice(separator + 1),
  };
}
