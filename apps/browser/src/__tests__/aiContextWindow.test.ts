import {
  aiContextWindow,
  readAIContextWindows,
  updateAIContextWindow,
} from '../browser/aiContextWindow';
import { providerRequest } from '../main/aiTransport';

const ollama = 'http://localhost:11434/v1';

it('restores independent model and endpoint sizes, preserving them across unrelated updates', () => {
  let saved = updateAIContextWindow(undefined, ollama, 'qwen', 32768);
  saved = updateAIContextWindow(saved, ollama, 'other', 8192);
  saved = updateAIContextWindow(
    saved,
    'http://127.0.0.1:11434/v1',
    'qwen',
    16384,
  );
  saved = updateAIContextWindow(saved, ollama, 'qwen', undefined);
  const restored = readAIContextWindows(JSON.parse(JSON.stringify(saved)));
  expect(aiContextWindow(restored, `${ollama}/`, 'qwen')).toBe(32768);
  expect(aiContextWindow(restored, ollama, 'other')).toBe(8192);
  expect(aiContextWindow(restored, 'http://127.0.0.1:11434/v1', 'qwen')).toBe(
    16384,
  );
  expect(aiContextWindow(restored, ollama, 'new')).toBe(0);
  expect(
    aiContextWindow(
      updateAIContextWindow(restored, ollama, 'qwen', 0),
      ollama,
      'qwen',
    ),
  ).toBe(0);
  expect(aiContextWindow(restored, ollama, 'qwen')).toBe(32768);
});

it('rejects invalid changes before saving and ignores corrupt saved values', () => {
  for (const value of [-1, 32768.5, 262144, '32768', null, true])
    expect(() => updateAIContextWindow({}, ollama, 'qwen', value)).toThrow(
      'supported context window',
    );
  expect(readAIContextWindows({ good: 8192, bad: '8192' })).toEqual({
    good: 8192,
  });
  expect(readAIContextWindows([8192])).toEqual({});
  const cloud = updateAIContextWindow({}, 'https://api.openai.com/v1', 'gpt', 8192);
  expect(aiContextWindow(cloud, 'https://api.openai.com/v1', 'gpt')).toBe(8192);
});

it('sends an explicit Ollama limit even with Auto thinking, preserving defaults and other providers', () => {
  const body = providerRequest(ollama, 'qwen', [], [], {
    contextWindow: 32768,
  });
  expect(body.kudium_context_window).toBe(32768);
  expect(body).not.toHaveProperty('think');
  expect(
    providerRequest(ollama, 'qwen', [], [], { contextWindow: 0 }),
  ).not.toHaveProperty('kudium_context_window');
  expect(
    providerRequest('https://api.openai.com/v1', 'gpt', [], [], {
      contextWindow: 32768,
    }),
  ).not.toHaveProperty('kudium_context_window');
});

it('keeps Apple at its native limit and ignores oversized restored selections', () => {
  const { APPLE_AI_ENDPOINT } = require('../browser/aiProviders');
  expect(() => updateAIContextWindow({}, APPLE_AI_ENDPOINT, 'apple-on-device', 8192)).toThrow('fixed 4K');
  const saved = updateAIContextWindow({}, APPLE_AI_ENDPOINT, 'apple-on-device', 4096);
  expect(aiContextWindow(saved, APPLE_AI_ENDPOINT, 'apple-on-device')).toBe(4096);
  expect(aiContextWindow({ ...saved, [JSON.stringify([APPLE_AI_ENDPOINT, 'apple-on-device'])]: 32768 }, APPLE_AI_ENDPOINT, 'apple-on-device')).toBe(0);
});
