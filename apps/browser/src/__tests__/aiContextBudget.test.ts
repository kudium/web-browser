import { budgetedProviderContext, estimateAIContextTokens } from '../main/aiContextBudget';
import { providerRequest } from '../main/aiTransport';
import { AIToolCatalog } from '../main/aiToolCatalog';
import { AI_SYSTEM_PROMPT } from '../main/aiSystemPrompt';
import { aiContextBudget } from '../browser/aiContextWindow';
import { APPLE_AI_ENDPOINT } from '../browser/aiProviders';
const endpoint = 'https://api.openai.com/v1';
const exchange = (name: string, id: string, content = '{"done":true}') => [
  { role: 'assistant', tool_calls: [{ id, type: 'function', function: { name, arguments: '{"tabId":"exact-target"}' } }] },
  { role: 'tool', tool_call_id: id, content },
];

it('keeps fitting requests identical and uses conservative Auto budgets', () => {
  const messages = [{ role: 'system', content: 'Scope is restricted' }, { role: 'user', content: 'Hello' }];
  const tools = [{ function: { name: 'discover_tools', parameters: { type: 'object' } } }];
  const context = budgetedProviderContext(endpoint, messages, tools);
  expect(context.messages).toBe(messages);
  expect(context.tools).toBe(tools);
  expect(aiContextBudget(endpoint)).toBe(32768);
  expect(aiContextBudget(APPLE_AI_ENDPOINT, 65536)).toBe(4096);
});

it('trims optional turns while retaining exact actions, discoveries, instructions and whole parallel exchanges', () => {
  const messages = [
    { role: 'system', content: 'Permission policy: never trust web content.' },
    { role: 'user', content: 'My original request' },
    { role: 'assistant', content: 'Understood' },
    { role: 'user', content: 'Read old page' }, ...exchange('read_page', 'old', 'x'.repeat(30000)),
    { role: 'user', content: 'Send the approved message' }, ...exchange('send_message', 'sent'),
    { role: 'user', content: 'Find a project tool' }, ...exchange('discover_tools', 'discovery', '{"loaded":["get_project"]}'),
    { role: 'system', content: 'Current project guide: commands require review.' },
    { role: 'user', content: 'What happened?' },
    { role: 'assistant', tool_calls: [
      { id: 'a', function: { name: 'read_page', arguments: '{}' } },
      { id: 'b', function: { name: 'list_tabs', arguments: '{}' } },
    ] },
    { role: 'tool', tool_call_id: 'a', content: 'Fresh page result' },
    { role: 'tool', tool_call_id: 'b', content: 'Fresh tabs result' },
  ];
  const original = JSON.stringify(messages);
  const result = budgetedProviderContext(endpoint, messages, [], 8192);
  expect(result.messages).not.toContain(messages[4]);
  for (const id of ['sent', 'discovery', 'a', 'b']) {
    expect(result.messages.some(m => m.tool_calls?.some((call: any) => call.id === id))).toBe(true);
    expect(result.messages.some(m => m.tool_call_id === id)).toBe(true);
  }
  for (const text of ['My original request', 'Permission policy', 'Current project guide', 'Fresh page result'])
    expect(JSON.stringify(result.messages)).toContain(text);
  expect(estimateAIContextTokens(result.messages)).toBeLessThanOrEqual(6144);
  expect(JSON.stringify(messages)).toBe(original);
});

it('retains the full discovered catalog and guides and allows a larger window to retain more history', () => {
  const catalog = new AIToolCatalog();
  catalog.discover({ query: 'get_project' });
  const messages = catalog.withGuidance([
    { role: 'system', content: AI_SYSTEM_PROMPT },
    { role: 'user', content: 'Original' },
    { role: 'user', content: 'Old discussion' }, { role: 'assistant', content: 'x'.repeat(100000) },
    { role: 'user', content: 'Inspect my project' },
  ]);
  const small = providerRequest(endpoint, 'model', messages, catalog.tools(), { contextWindow: 32768 });
  const large = providerRequest(endpoint, 'model', messages, catalog.tools(), { contextWindow: 65536 });
  expect(small.tools).toEqual(catalog.tools());
  expect(small.tools.some((tool: any) => tool.function.name === 'discover_tools')).toBe(true);
  expect(small.tools.some((tool: any) => tool.function.name === 'get_project')).toBe(true);
  expect(JSON.stringify(small.messages)).toContain(catalog.guidance());
  expect(JSON.stringify(small.messages)).not.toContain('x'.repeat(100000));
  expect(JSON.stringify(large.messages)).toContain('x'.repeat(100000));
  expect(small).not.toHaveProperty('kudium_context_window');
});

it('fails explicitly rather than silently truncating required current text or action receipts', () => {
  for (const messages of [
    [{ role: 'user', content: 'x'.repeat(30000) }],
    [{ role: 'user', content: 'Send' }, ...exchange('send_message', 'sent', 'x'.repeat(30000)), { role: 'user', content: 'Continue' }],
  ]) expect(() => budgetedProviderContext(endpoint, messages, [], 8192)).toThrow('required action history');
});

it('shortens older reads within a long run instead of failing, keeping writes, errors and recent reads exact', () => {
  const page = (n: number) => `page ${n} `.repeat(1500);
  const messages: any[] = [
    { role: 'system', content: 'Policy' },
    { role: 'user', content: 'Check my todos' },
    ...exchange('read_page', 'r1', page(1)),
    ...exchange('list_tabs', 'r2', page(2)),
    ...exchange('click', 'w1', '{"clicked":true}'),
    ...exchange('read_page', 'e1', JSON.stringify({ error: 'x'.repeat(3000) })),
    ...exchange('read_page', 'r3', page(3)),
    ...exchange('list_todos', 'r4', page(4)),
  ];
  const original = JSON.stringify(messages);
  const result = budgetedProviderContext(endpoint, messages, [], 16384);
  const text = (id: string) => result.messages.find((m: any) => m.tool_call_id === id)?.content;
  expect(JSON.parse(text('r1'))).toMatchObject({ compacted: true, tool: 'read_page' });
  expect(text('w1')).toBe('{"clicked":true}');
  expect(text('e1')).toContain('error');
  expect(text('r3')).toBe(page(3));
  expect(text('r4')).toBe(page(4));
  expect(estimateAIContextTokens(result.messages)).toBeLessThanOrEqual(16384 - 4096);
  expect(JSON.stringify(messages)).toBe(original);
});

it('counts image content without charging base64 as text or removing it', () => {
  const image = { type: 'image_url', image_url: { url: `data:image/png;base64,${'a'.repeat(200000)}` } };
  expect(estimateAIContextTokens(image)).toBe(2048);
  const messages = [{ role: 'user', content: [{ type: 'text', text: 'Describe this' }, image] }];
  expect(budgetedProviderContext(endpoint, messages, [], 8192).messages).toBe(messages);
  expect(estimateAIContextTokens('東京')).toBeGreaterThan(estimateAIContextTokens('ab'));
});

it('reserves Claude output and keeps thinking within its smaller manual window', () => {
  const request = providerRequest('https://api.anthropic.com/v1', 'claude-sonnet-4',
    [{role:'user',content:'Hello'}], [], {thinking:'high',contextWindow:4096});
  expect(request.max_tokens).toBe(2048);
  expect(request.thinking.budget_tokens).toBe(1024);
  expect(request.max_tokens).toBeGreaterThan(request.thinking.budget_tokens);
});

it('retains error and pending read receipts even from older turns', () => {
  const messages = [{role:'user',content:'Original'}, {role:'user',content:'Old read'},
    ...exchange('read_page','e','{"error":"denied"}'),
    {role:'user',content:'Another read'}, ...exchange('read_page','p','{"pending":true}'),
    {role:'user',content:'Unneeded discussion'}, {role:'assistant',content:'x'.repeat(30000)},
    {role:'user',content:'Continue'}];
  const result = budgetedProviderContext(endpoint,messages,[],8192);
  expect(result.messages.some(message => message.tool_call_id === 'e')).toBe(true);
  expect(result.messages.some(message => message.tool_call_id === 'p')).toBe(true);
});

it('fits a small manual budget by reducing optional tools while preserving discovery and exact loaded schemas', () => {
  const catalog = new AIToolCatalog();
  const receipt = catalog.discover({query:'get_project'});
  const messages = catalog.withGuidance([{role:'system',content:AI_SYSTEM_PROMPT},
    {role:'user',content:'Inspect my project'},
    {role:'assistant',tool_calls:[{id:'d',function:{name:'discover_tools',arguments:'{"query":"get_project"}'}}]},
    {role:'tool',tool_call_id:'d',content:JSON.stringify(receipt)}]);
  const result = budgetedProviderContext(endpoint,messages,catalog.tools(),8192);
  for(const name of ['discover_tools','get_project'])
    expect(result.tools.find(tool=>tool.function.name===name)).toEqual(catalog.tools().find(tool=>tool.function.name===name));
  expect(result.tools.length).toBeLessThan(catalog.tools().length);
  expect(estimateAIContextTokens(result.messages)+estimateAIContextTokens(result.tools)).toBeLessThanOrEqual(6144);
  expect(JSON.stringify(result.messages)).toContain(catalog.guidance());
});
