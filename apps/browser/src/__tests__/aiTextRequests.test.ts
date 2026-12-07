/** @jest-environment node */
import { registerAITextRequests, requestAIText } from '../main/aiTextRequests';
import { requestAIProvider } from '../main/aiProviderRequest';
import { providerRequest } from '../main/aiTransport';
import type { WebContents } from 'electron';
jest.mock('../main/aiProviderRequest', () => ({
  requestAIProvider: jest.fn(),
}));
jest.mock('../main/aiTransport', () => ({
  providerHeaders: (_endpoint: string, key: string) => ({ Authorization: key }),
  providerRequest: jest.fn((
    _endpoint: string,
    model: string,
    messages: unknown[],
    tools: unknown[],
  ) => ({ model, messages, tools })),
  providerMessage: (_endpoint: string, payload: any) =>
    payload.choices?.[0]?.message,
}));
const provider = requestAIProvider as jest.Mock;
const host = { id: 1234, isDestroyed: () => false } as WebContents;
const response = (content: string) => ({ choices: [{ message: { content } }] });
it('uses the selected context window for text features and rejects results after it changes', async () => {
  let contextWindow: 8192 | 32768 = 32768;
  const dispose = registerAITextRequests(host, () => ({
    endpoint: 'http://localhost:11434/v1', model: 'qwen', key: '', contextWindow,
  }));
  const request = { system: 'Commit instruction', input: 'patch', signal: new AbortController().signal };
  try {
    provider.mockResolvedValue(response('feat: example'));
    await requestAIText(host, request);
    expect(providerRequest).toHaveBeenLastCalledWith(
      'http://localhost:11434/v1', 'qwen', expect.any(Array), [],
      { contextManagement: false, contextWindow: 32768 },
    );
    provider.mockImplementation(async () => {
      contextWindow = 8192;
      return response('feat: stale');
    });
    await expect(requestAIText(host, request)).rejects.toThrow('configuration changed');
  } finally { dispose(); }
});
it('uses current credentials and model without chat history or tools, and rejects stale configuration', async () => {
  let configuration = {
    endpoint: 'https://api.openai.com/v1',
    model: 'first',
    key: 'fixture-key',
  };
  const dispose = registerAITextRequests(host, () => configuration);
  provider.mockResolvedValue(response('feat: first'));
  const request = {
    system: 'Commit instruction',
    input: 'staged patch',
    signal: new AbortController().signal,
  };
  try {
    expect(await requestAIText(host, request)).toBe('feat: first');
    const init = provider.mock.calls.at(-1)[1];
    expect(JSON.parse(init.body)).toEqual({
      model: 'first',
      messages: [
        { role: 'system', content: request.system },
        { role: 'user', content: request.input },
      ],
    });
    expect(init.headers.Authorization).toBe('fixture-key');
    configuration = {
      ...configuration,
      model: 'second',
      key: 'new-fixture-key',
    };
    await requestAIText(host, request);
    expect(JSON.parse(provider.mock.calls.at(-1)[1].body).model).toBe('second');
    provider.mockImplementation(async () => {
      configuration = { ...configuration, model: 'third' };
      return response('feat: stale');
    });
    await expect(requestAIText(host, request)).rejects.toThrow(
      'configuration changed',
    );
  } finally {
    dispose();
  }
});
it('aborts pending requests on workspace disposal and never accepts tool calls', async () => {
  const dispose = registerAITextRequests(host, () => ({
    endpoint: 'https://api.openai.com/v1',
    model: 'fixture',
    key: 'fixture-key',
  }));
  provider.mockResolvedValue({
    choices: [{ message: { content: 'text', tool_calls: [{}] } }],
  });
  await expect(
    requestAIText(host, {
      system: 'system',
      input: 'input',
      signal: new AbortController().signal,
    }),
  ).rejects.toThrow('No actions');
  provider.mockImplementation(
    (_endpoint, _init, signal) =>
      new Promise((_resolve, reject) =>
        signal.addEventListener('abort', () => reject(new Error('aborted')), {
          once: true,
        }),
      ),
  );
  const pending = requestAIText(host, {
    system: 'system',
    input: 'input',
    signal: new AbortController().signal,
  });
  dispose();
  await expect(pending).rejects.toThrow('aborted');
  await expect(
    requestAIText(host, {
      system: 'system',
      input: 'input',
      signal: new AbortController().signal,
    }),
  ).rejects.toThrow('unavailable');
});
