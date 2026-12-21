/** @jest-environment node */
import { azureProfile, serveAzureResponses } from '../main/aiManagedAzure';
import { AIOpenCode } from '../main/aiOpenCode';
import { ollamaProvider, ollamaTags } from '../main/aiOllama';

const subscription = '11111111-1111-1111-1111-111111111111';
const profile = {
  base_url: 'https://fixture.cognitiveservices.azure.com/openai/v1',
  wire_api: 'responses',
  auth: {
    command: 'az',
    args: [
      'account',
      'get-access-token',
      '--resource',
      'https://cognitiveservices.azure.com/',
      '--subscription',
      subscription,
      '--query',
      'accessToken',
      '--output',
      'tsv',
    ],
  },
};
test('only the selected Azure Responses profile with a recognized CLI sign-in is supported', () => {
  const read = (overrides: object) =>
    azureProfile({
      model_provider: 'selected',
      model_providers: { selected: { ...profile, ...overrides } },
    });
  expect(read({})).toEqual({
    url: profile.base_url + '/responses',
    subscription,
  });
  expect(read({ base_url: profile.base_url + '.invalid' })).toBeUndefined();
  expect(read({ base_url: 'https://example.test/openai/v1' })).toBeUndefined();
  expect(read({ wire_api: 'chat' })).toBeUndefined();
  expect(
    read({ auth: { ...profile.auth, command: 'custom' } }),
  ).toBeUndefined();
  expect(
    read({ auth: { ...profile.auth, args: [...profile.auth.args, 'other'] } }),
  ).toBeUndefined();
});

test('the per-turn connection streams only the selected deployment and closes on cancellation', async () => {
  const controller = new AbortController();
  const send = jest.fn(
    async () =>
      new Response('data: ok\n\n', { headers: { 'X-Private': 'fixture' } }),
  );
  const server = await serveAzureResponses('selected', controller.signal, send);
  const post = (model: string, route = '/responses') =>
    fetch(server.url + route, {
      method: 'POST',
      body: JSON.stringify({ model, stream: true }),
    });
  try {
    expect((await post('selected', '/other')).status).toBe(404);
    expect((await post('other')).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
    const result = await post('selected');
    expect(result.headers.get('X-Private')).toBeNull();
    expect(await result.text()).toBe('data: ok\n\n');
    expect(send).toHaveBeenCalledTimes(1);
    controller.abort();
    await expect(post('selected')).rejects.toThrow();
  } finally {
    server.dispose();
  }
});

test('managed Ollama discovery is cached, local only and preserves explicit configuration', async () => {
  const models = jest
    .spyOn(AIOpenCode.prototype, 'models')
    .mockResolvedValue(['other/one']);
  const request = jest
    .spyOn(global, 'fetch')
    .mockImplementation(async () =>
      Response.json({
        models: [
          { name: 'qwen:latest' },
          { name: '{env:OTHER}' },
          { name: 'example:cloud' },
        ],
      }),
    );
  const engine = new AIOpenCode({ configuration: { provider: {} } });
  const configured = new AIOpenCode({
    configuration: { provider: { ollama: {} } },
  });
  try {
    expect(await engine.managedModels()).toEqual([
      'other/one',
      'ollama/qwen:latest',
    ]);
    expect(await engine.managedModels()).toEqual([
      'other/one',
      'ollama/qwen:latest',
    ]);
    expect(await configured.managedModels()).toEqual(['other/one']);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith(
      'http://127.0.0.1:11434/api/tags',
      expect.objectContaining({ redirect: 'error' }),
    );
    expect(ollamaProvider('qwen:latest').options.baseURL).toBe(
      'http://localhost:11434/v1',
    );
    expect(() => ollamaProvider('{env:OTHER}')).toThrow();
  } finally {
    engine.dispose();
    configured.dispose();
    models.mockRestore();
    request.mockRestore();
  }
});

test('unavailable or oversized local catalogs cannot hide connected OpenCode providers', async () => {
  await expect(
    ollamaTags(async () => new Response('x'.repeat(2097153))),
  ).rejects.toThrow('2 MiB');
  const models = jest
    .spyOn(AIOpenCode.prototype, 'models')
    .mockResolvedValue(['other/one']);
  const request = jest
    .spyOn(global, 'fetch')
    .mockRejectedValue(new Error('offline'));
  const engine = new AIOpenCode({ configuration: { provider: {} } });
  try {
    expect(await engine.managedModels()).toEqual(['other/one']);
  } finally {
    engine.dispose();
    models.mockRestore();
    request.mockRestore();
  }
});
