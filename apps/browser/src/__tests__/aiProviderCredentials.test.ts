import {
  readAIProviderCredentials,
  rememberedAIProviderCredentials,
  readAIProviderModels,
} from '../main/aiProviderCredentials';

test('legacy provider credentials stay scoped to their original endpoint', () => {
  const endpoint = 'https://api.openai.com/v1';
  expect(readAIProviderCredentials('synthetic-key', endpoint)).toEqual({
    [endpoint]: { key: 'synthetic-key', remembered: true },
  });
});

test('only remembered provider keys enter the existing encrypted storage payload', () => {
  const remembered = 'https://api.openai.com/v1';
  const temporary = 'https://api.anthropic.com/v1';
  const payload = rememberedAIProviderCredentials({
    [remembered]: { key: 'synthetic-openai', remembered: true },
    [temporary]: { key: 'synthetic-temporary', remembered: false },
  })!;
  expect(payload).not.toContain('synthetic-temporary');
  expect(readAIProviderCredentials(payload, temporary)).toEqual({
    [remembered]: { key: 'synthetic-openai', remembered: true },
  });
  expect(
    rememberedAIProviderCredentials({
      [temporary]: { key: 'synthetic-temporary', remembered: false },
    }),
  ).toBeUndefined();
});

test('provider keys never cross endpoints, and invalid saved endpoints fail closed', () => {
  const payload = JSON.stringify({
    format: 'kudium-provider-keys-v1',
    keys: { 'https://api.openai.com/v1': 'synthetic-key' },
  });
  expect(
    readAIProviderCredentials(payload, 'https://api.anthropic.com/v1')[
      'https://api.anthropic.com/v1'
    ],
  ).toBeUndefined();
  expect(() =>
    readAIProviderCredentials(
      JSON.stringify({
        format: 'kudium-provider-keys-v1',
        keys: { 'http://example.com': 'bad' },
      }),
      '',
    ),
  ).toThrow();
  expect(
    readAIProviderModels({
      'http://example.com': 'unsafe',
      'https://api.openai.com/v1/': ' gpt-fixture ',
    }),
  ).toEqual({ 'https://api.openai.com/v1': 'gpt-fixture' });
});
