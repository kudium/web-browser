import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { createParser } from '@openuidev/lang-core';
import { AIMessage } from '../components/UI/AIMessage';
import AIRichResponse from '../components/UI/AIRichResponse';
import {
  splitAIRichResponse,
  AI_RICH_DISCOVERY_HINT,
} from '../browser/aiRichResponses';
import {
  aiRichCatalog,
  aiRichInstructions,
  aiRichStaticSource,
  aiRichValidTree,
} from '../browser/aiRichCatalog';
import { AIToolCatalog } from '../main/aiToolCatalog';
import { AI_SYSTEM_PROMPT } from '../main/aiSystemPrompt';

jest.mock('../browser/client', () => ({ browser: { nativeMenu: jest.fn() } }));
const source =
  'root = Stack([LinkCard("Project docs", "https://example.com/docs", "API reference"), Table(["Model", "Cost"], [["Local", "Free"], ["Cloud", "Metered"]], "Models"), Tasks([["Build", "done"], ["Review", "pending"]], "Next steps")])';
const parser = createParser(aiRichCatalog.toJSONSchema(), 'Stack');
const message = (code: string) =>
  `Here are the options.\n\n\`\`\`openui-lang\n${code}\n\`\`\`\n\nChoose what fits your project.`;

it('keeps the rich catalog deferred and discoverable, with only a small hint in the core prompt', () => {
  const tools = new AIToolCatalog();
  expect(tools.has('read_chat_ui')).toBe(false);
  expect(tools.discover({ query: 'read_chat_ui' }).loaded).toContain(
    'read_chat_ui',
  );
  expect(tools.has('read_chat_ui')).toBe(true);
  expect(AI_RICH_DISCOVERY_HINT.length).toBeLessThan(200);
  expect(AI_SYSTEM_PROMPT).not.toContain('Component Signatures');
  expect(aiRichInstructions()).toContain('Component Signatures');
  expect(aiRichInstructions().length).toBeLessThan(3800);
});

it('splits mixed Markdown and real OpenUI fences without interpreting nested examples', () => {
  expect(splitAIRichResponse(message(source)).map((part) => part.type)).toEqual(
    ['markdown', 'openui', 'markdown'],
  );
  const quoted = `\`\`\`\`markdown\n${message(source)}\n\`\`\`\``;
  expect(splitAIRichResponse(quoted)).toEqual([
    { type: 'markdown', text: quoted },
  ]);
  expect(splitAIRichResponse('Hello')).toEqual([
    { type: 'markdown', text: 'Hello' },
  ]);
  expect(splitAIRichResponse(`\`\`\`openui-lang\n${source}`)[0]).toMatchObject({
    type: 'openui',
    closed: false,
  });
  const repeated = Array(5).fill(message(source)).join('\n');
  expect(
    splitAIRichResponse(repeated).filter((part) => part.type === 'openui'),
  ).toHaveLength(3);
});

it('renders supported components and routes explicit link clicks through the existing group callback', async () => {
  const open = jest.fn(() => true);
  render(<AIMessage text={message(source)} rich onOpenLink={open} />);
  const link = await screen.findByRole('link', { name: /Project docs/ });
  expect(open).not.toHaveBeenCalled();
  expect(screen.getByRole('table')).toHaveTextContent('Metered');
  expect(screen.getByRole('region', { name: 'Models' })).toHaveAttribute(
    'tabindex',
    '0',
  );
  expect(screen.getByText('Next steps')).toBeVisible();
  expect(screen.getByText('Here are the options.')).toBeVisible();
  expect(screen.getByText('Choose what fits your project.')).toBeVisible();
  fireEvent.click(link);
  expect(open).toHaveBeenCalledWith('https://example.com/docs');
});

it('keeps user-authored code examples as Markdown instead of executable or generated UI', () => {
  const { container } = render(<AIMessage text={message(source)} />);
  expect(container.querySelector('pre code')).toHaveTextContent('root = Stack');
  expect(screen.queryByRole('table')).toBeNull();
  expect(screen.queryByRole('link', { name: /Project docs/ })).toBeNull();
});

it('lets users select an answer without sending or executing it, and disables old and streaming question cards', async () => {
  const choose = jest.fn();
  const code =
    'root = Stack([Choices("Which model should we use?", ["Local Qwen", "Cloud model"])])';
  const view = render(
    <AIMessage text={message(code)} rich onSuggestion={choose} />,
  );
  const local = await screen.findByRole('button', { name: 'Local Qwen' });
  expect(choose).not.toHaveBeenCalled();
  fireEvent.click(local);
  expect(choose).toHaveBeenCalledWith('Local Qwen', undefined);
  expect(local).toHaveAttribute('aria-pressed', 'true');
  view.rerender(<AIMessage text={message(code)} rich />);
  expect(screen.getByRole('button', { name: 'Local Qwen' })).toBeDisabled();
  view.rerender(
    <AIMessage
      text={`\`\`\`openui-lang\n${code}`}
      rich
      streaming
      onSuggestion={choose}
    />,
  );
  expect(
    await screen.findByRole('button', { name: 'Cloud model' }),
  ).toBeDisabled();
  expect(choose).toHaveBeenCalledTimes(1);
});

it.each([
  'root = Stack([LinkCard("Run", "javascript:alert(1)")])',
  'root = Stack([LinkCard("Local file", "file:///etc/passwd")])',
  'root = Stack([LinkCard("App", "kudium://delete/tab")])',
  'root = Stack([HTML("<script>alert(1)</script>")])',
  'root = Stack([Text(Query("read_clipboard"))])',
  'query = Query("read_clipboard")\nroot = Stack([Text("Hi")])',
  'mutation = Mutation("delete", {})\nroot = Stack([])',
  '$secret = "value"\nroot = Stack([Text($secret)])',
  'root = Stack([Text(@Run("delete"))])',
  'root = Stack([Text(constructor)])',
  'root = Stack([Text("a" + "b")])',
  'root = Stack([Table(["One", "Two"], [["Missing cell"]])])',
  'root = Text("Wrong root")',
  'root = Stack([Text("Unfinished',
])('falls back to inert text for unsafe or invalid rich output: %s', (code) => {
  const { container } = render(
    <AIRichResponse source={code} streaming={false} />,
  );
  expect(screen.getByText('View response as text')).toBeVisible();
  fireEvent.click(screen.getByText('View response as text'));
  expect(container.querySelector('pre')?.textContent).toBe(code);
  expect(
    container.querySelector('script, iframe, img, a, button, input'),
  ).toBeNull();
});

it('renders HTML-looking strings as text and enforces bounded tables and response sizes', () => {
  const text =
    'root = Stack([Text("<img src=https://tracker.test onerror=alert(1)>")])';
  const { container } = render(
    <AIRichResponse source={text} streaming={false} />,
  );
  expect(container).toHaveTextContent(
    '<img src=https://tracker.test onerror=alert(1)>',
  );
  expect(container.querySelector('img')).toBeNull();
  expect(aiRichStaticSource(source.repeat(1000))).toBe(false);
  const large = `root = Stack([Table(["Column"], ${JSON.stringify(Array(41).fill(['x']))})])`;
  expect(aiRichValidTree(parser.parse(large), false)).toBe(false);
});

it('preserves valid comparisons and choices when a sibling has an unsupported status, without inferring a repair', () => {
  const choose = jest.fn();
  const code =
    'root = Stack([Table(["Model", "Cost"], [["Local", "Free"]]), Tasks([["Build", "Ready"]]), Choices("Which model?", ["Local", "Cloud"])])';
  const view = render(
    <AIRichResponse source={code} streaming={false} onAnswer={choose} />,
  );
  expect(screen.getByRole('table')).toHaveTextContent('Free');
  fireEvent.click(screen.getByRole('button', { name: 'Local' }));
  expect(choose).toHaveBeenCalledWith('Local', undefined);
  expect(view.container.querySelector('.ai-rich-tasks')).toBeNull();
  fireEvent.click(screen.getByText('View response as text'));
  expect(view.container.querySelector('pre')?.textContent).toBe(code);
});

it('streams progressively but cannot activate incomplete links, and retains the row after completion', async () => {
  const partial =
    'root = Stack([LinkCard("Project docs", "https://example.com/docs")';
  const view = render(<AIRichResponse source={partial} streaming />);
  expect(screen.queryByRole('link')).toBeNull();
  const card = view.container.querySelector('.ai-rich-link');
  view.rerender(<AIRichResponse source={`${partial}])`} streaming={false} />);
  expect(
    await screen.findByRole('link', { name: /Project docs/ }),
  ).toHaveAttribute('href', 'https://example.com/docs');
  if (card) expect(view.container.querySelector('.ai-rich-link')).toBe(card);
});

it('handles every progressive prefix without a runtime failure or premature active link', async () => {
  const complete =
    'root = Stack([LinkCard("Docs", "https://example.com/docs")])';
  const view = render(<AIRichResponse source="" streaming />);
  for (let length = 1; length <= complete.length; length += 3) {
    await act(async () =>
      view.rerender(
        <AIRichResponse source={complete.slice(0, length)} streaming />,
      ),
    );
    expect(screen.queryByRole('link')).toBeNull();
  }
  view.rerender(<AIRichResponse source={complete} streaming={false} />);
  await waitFor(() =>
    expect(screen.getByRole('link', { name: /Docs/ })).toBeVisible(),
  );
});

it('removes rich instructions and discovery when disabled, including restored calls', () => {
  const { aiSystemPrompt } = require('../main/aiSystemPrompt');
  const tools = new AIToolCatalog(
    [{ tool_calls: [{ function: { name: 'read_chat_ui' } }] }],
    ['read_chat_ui'],
  );
  expect(aiSystemPrompt(false)).not.toContain('read_chat_ui');
  expect(tools.has('read_chat_ui')).toBe(false);
  expect(tools.discover({ query: 'read_chat_ui' }).loaded).not.toContain(
    'read_chat_ui',
  );
  expect(tools.tools()[0].function.description).not.toContain('chat_ui:');
  expect(tools.discover({ family: 'chat_ui' }).loaded).toEqual([]);
  expect(tools.discover({ query: 'get_current_tab' }).loaded).not.toContain(
    'read_chat_ui',
  );
});

it('renders one set of question choices even when the model repeats them as follow-up metadata', async () => {
  render(
    <AIMessage
      rich
      followUps
      onSuggestion={jest.fn()}
      text={
        message(
          'root = Stack([Choices("Choose a model", ["Local", "Cloud"])])',
        ) + '\n\n```kudium-suggestions\n["Local", "Cloud"]\n```'
      }
    />,
  );
  expect(await screen.findByRole('button', { name: 'Local' })).toBeVisible();
  expect(screen.getAllByRole('button', { name: 'Local' })).toHaveLength(1);
  expect(screen.queryByText('What’s next')).toBeNull();
});

it('sorts comparisons without mutating supplied facts and expands optional details', async () => {
  render(
    <AIMessage
      rich
      text={message(
        'root = Stack([Table(["Model", "Cost"], [["Local", "Free"], ["Cloud", "Metered"]]), Details("How to choose", "Use Local when you need privacy.")])',
      )}
    />,
  );
  const sort = await screen.findByRole('button', { name: 'Sort by Model' });
  fireEvent.click(sort);
  expect(screen.getAllByRole('row')[1]).toHaveTextContent('Cloud');
  expect(sort.closest('th')).toHaveAttribute('aria-sort', 'ascending');
  fireEvent.click(sort);
  expect(screen.getAllByRole('row')[1]).toHaveTextContent('Local');
  const details = screen.getByText('How to choose').closest('details')!;
  expect(details.open).toBe(false);
  fireEvent.click(screen.getByText('How to choose'));
  expect(
    screen.getByText('Use Local when you need privacy.'),
  ).toBeInTheDocument();
});
