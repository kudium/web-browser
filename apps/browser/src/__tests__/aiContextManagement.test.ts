import {
  aiContextManagement,
  aiContextModelKey,
} from '../browser/aiContextManagement';
import { APPLE_AI_ENDPOINT } from '../browser/aiProviders';
import { providerRequest } from '../main/aiTransport';

it('defaults on for every provider and respects explicit overrides', () => {
  expect(aiContextManagement(APPLE_AI_ENDPOINT)).toBe(true);
  expect(aiContextManagement('https://api.openai.com/v1')).toBe(true);
  expect(aiContextManagement(APPLE_AI_ENDPOINT, false)).toBe(false);
  expect(aiContextManagement('http://localhost:11434/v1', true)).toBe(true);
});
it('keeps preferences distinct across models and endpoints', () => {
  expect(aiContextModelKey(APPLE_AI_ENDPOINT, 'apple-on-device')).not.toBe(
    aiContextModelKey('https://api.openai.com/v1', 'apple-on-device')
  );
  expect(aiContextModelKey('https://api.openai.com/v1/', 'small')).toBe(
    aiContextModelKey('https://api.openai.com/v1', 'small')
  );
  expect(aiContextModelKey('https://api.openai.com/v1', 'small')).not.toBe(
    aiContextModelKey('https://api.openai.com/v1', 'large')
  );
});
it('only sends the Apple internal preference to the native transport', () => {
  expect(
    providerRequest(APPLE_AI_ENDPOINT, 'apple-on-device', [], [], {
      contextManagement: false,
    })
  ).toHaveProperty('kudium_context_management', false);
  expect(
    providerRequest('https://api.openai.com/v1', 'small', [], [], {
      contextManagement: true,
    })
  ).not.toHaveProperty('kudium_context_management');
});
it('keeps complete tool exchanges unchanged when they fit, with an internal opt-out', () => {
  const messages = [
    { role: 'user', content: 'What tab am I on?' },
    {
      role: 'assistant',
      content: '',
      tool_calls: [
        {
          id: 'tabs',
          type: 'function',
          function: { name: 'list_tabs', arguments: '{}' },
        },
      ],
    },
    {
      role: 'tool',
      tool_call_id: 'tabs',
      content: '[{"id":"one","focused":true}]',
    },
  ];
  const endpoint = 'https://api.openai.com/v1';
  const disabled = providerRequest(endpoint, 'small', messages, [], {
    contextManagement: false,
  });
  expect(
    (disabled.messages as any[]).some((message) => message.role === 'tool')
  ).toBe(true);
  const enabled = providerRequest(endpoint, 'small', messages, [], {
    contextManagement: true,
  });
  expect(
    (enabled.messages as any[]).some(
      (message) => message.role === 'tool' || message.tool_calls?.length
    )
  ).toBe(true);
  expect(JSON.stringify(enabled.messages)).toContain('focused');
  expect(messages[2].role).toBe('tool');
});
it('preserves image blocks when managing a vision provider', () => {
  const image = {
    type: 'image_url',
    image_url: { url: 'data:image/png;base64,synthetic' },
  };
  const body = providerRequest(
    'https://api.openai.com/v1',
    'vision',
    [
      {
        role: 'user',
        content: [{ type: 'text', text: 'Describe this' }, image],
      },
    ],
    [],
    { contextManagement: true }
  );
  expect((body.messages as any[]).at(-1).content).toContainEqual(image);
});


it('keeps full selected schemas, discovery families and workflow guides when managed', () => {
  const { AIToolCatalog } = require('../main/aiToolCatalog');
  const { AI_SYSTEM_PROMPT } = require('../main/aiSystemPrompt');
  const catalog = new AIToolCatalog();
  catalog.discover({ query: 'get_project' });
  const messages = catalog.withGuidance([
    { role: 'system', content: AI_SYSTEM_PROMPT },
    { role: 'user', content: 'Inspect my linked project folder' },
    { role: 'assistant', tool_calls: [{ id: 'd', function: { name: 'discover_tools', arguments: '{"query":"get_project"}' } }] },
    { role: 'tool', tool_call_id: 'd', content: '{"loaded":["get_project"]}' },
  ]);
  const managed = providerRequest('http://localhost:11434/v1', 'small', messages, catalog.tools(), { contextManagement: true });
  for (const name of ['discover_tools', 'get_project']) {
    expect(managed.tools.find((tool: any) => tool.function.name === name))
      .toEqual(catalog.tools().find((tool: any) => tool.function.name === name));
  }
  expect(managed.messages.some((message: any) => message.content === catalog.guidance())).toBe(true);
  expect(JSON.stringify(managed.messages)).toContain('Commands always require local review');
});
