/** @jest-environment node */
import { aiToolParameters } from '../browser/aiToolSchemas';
import { mcpArguments } from '../main/mcp';

// AI work stays behind the user's current tab unless they asked to see it.
test.each(['new_tab', 'select_tab', 'create_group'] as const)('%s offers an explicit show option', (tool) => {
  const show = (aiToolParameters(tool).properties as Record<string, { type: string; description: string }>).show;
  expect(show.type).toBe('boolean');
  expect(show.description).toContain('only when the user asked');
  expect(aiToolParameters(tool).required || []).not.toContain('show');
});

test('external agents can pass show, and only as a boolean', () => {
  expect(mcpArguments('select_tab', { tabId: 'one', show: true }).args).toEqual({ tabId: 'one', show: true });
  expect(() => mcpArguments('select_tab', { tabId: 'one', show: 'yes' })).toThrow('show must be boolean.');
  expect(() => mcpArguments('read_page', { tabId: 'one', show: true })).toThrow('Unsupported argument: show');
});
