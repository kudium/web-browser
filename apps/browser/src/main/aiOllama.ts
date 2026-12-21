export const OLLAMA_API = 'http://127.0.0.1:11434';

export const OLLAMA_ENDPOINT = 'http://localhost:11434/v1';

export async function ollamaTags(request: typeof fetch = fetch) {
  const response = await request(OLLAMA_API + '/api/tags', {
    signal: AbortSignal.timeout(1500),
    redirect: 'error',
  });
  if (!response.ok) throw new Error('Ollama is unavailable.');
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty Ollama catalog.');
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if ((bytes += value.length) > 2 * 1024 * 1024) {
      await reader.cancel();
      throw new Error('Ollama catalog exceeds 2 MiB.');
    }
    chunks.push(value);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString('utf8')) as {
    models?: { name?: string }[];
  };
  return (data.models ?? [])
    .map((item) => item?.name)
    .filter((name): name is string => typeof name === 'string' && !!name);
}

// OpenCode expands configuration placeholders. Accept only model identifiers.
export function ollamaModelName(name: string) {
  return (
    /^[a-z0-9][a-z0-9._/-]{0,190}(:[a-z0-9][a-z0-9._-]{0,45})?$/i.test(name) &&
    !name.includes('..') &&
    !/[:-]cloud$/i.test(name)
  );
}

export function ollamaProvider(name: string) {
  if (!ollamaModelName(name)) throw new Error('Invalid local Ollama model.');
  return {
    npm: '@ai-sdk/openai-compatible',
    name: 'Ollama',
    options: { baseURL: OLLAMA_ENDPOINT },
    models: { [name]: { name, tool_call: true } },
  };
}
