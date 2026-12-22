/** @jest-environment node */
import { mcpArguments } from '../main/mcp';
import { aiProviderTools } from '../browser/aiToolSchemas';

it('publishes all configuration tools and accepts their nested JSON over MCP', () => {
  const tools = aiProviderTools().map((tool) => tool.function.name);
  for (const [name, args] of Object.entries({
    get_config_schema: { category: 'search' },
    get_config: { keys: ['searchEngine'] },
    update_config: {
      patch: {
        searchEngines: [
          { id: 'docs', name: 'Docs', url: 'https://docs.example/?q=%s' },
        ],
      },
      preview: true,
    },
    reset_config: {
      keys: ['zoom'],
      reason: 'Restore zoom',
      expectedHash: 'a'.repeat(64),
    },
    get_config_history: { category: 'appearance', limit: 3 },
  })) {
    expect(tools).toContain(name);
    expect(mcpArguments(name, args).args).toEqual(args);
  }
  expect(() => mcpArguments('update_config', { patch: [] })).toThrow();
  expect(() => mcpArguments('update_config', { preview: 'yes' })).toThrow();
  expect(() => mcpArguments('reset_config', { keys: [1] })).toThrow();
  expect(() => mcpArguments('get_config_history', { limit: 51 })).toThrow();
});
