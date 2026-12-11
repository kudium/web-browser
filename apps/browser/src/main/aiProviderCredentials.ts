import { aiProviderURL } from '../browser/ai';

export type AIProviderCredentials = Record<
  string,
  { key: string; remembered: boolean }
>;

/** The existing OS-encrypted key field also holds remembered provider keys. */
export function readAIProviderCredentials(
  plaintext: string,
  legacyEndpoint: string,
): AIProviderCredentials {
  if (!plaintext.startsWith('{'))
    return { [legacyEndpoint]: { key: plaintext, remembered: true } };
  const saved = JSON.parse(plaintext);
  if (
    saved.format !== 'kudium-provider-keys-v1' ||
    !saved.keys ||
    typeof saved.keys !== 'object'
  )
    throw new Error('Invalid saved AI provider credentials.');
  const result: AIProviderCredentials = {};
  for (const [endpoint, key] of Object.entries(saved.keys)) {
    const normalized = aiProviderURL(endpoint).replace(/\/$/, '');
    if (typeof key !== 'string' || !key || key.length > 16384)
      throw new Error('Invalid saved AI provider credentials.');
    result[normalized] = { key, remembered: true };
  }
  return result;
}

export function rememberedAIProviderCredentials(
  credentials: AIProviderCredentials,
): string | undefined {
  const keys = Object.fromEntries(
    Object.entries(credentials)
      .filter(([, value]) => value.remembered && value.key)
      .map(([endpoint, value]) => [endpoint, value.key]),
  );
  return Object.keys(keys).length
    ? JSON.stringify({ format: 'kudium-provider-keys-v1', keys })
    : undefined;
}

export function readAIProviderModels(value: unknown): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).flatMap(([endpoint, model]) => {
      try {
        return typeof model === 'string' && model.trim() && model.length <= 120
          ? [[aiProviderURL(endpoint).replace(/\/$/, ''), model.trim()]]
          : [];
      } catch {
        return [];
      }
    }),
  );
}
