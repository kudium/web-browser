import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AIMessage, renderAIMessage } from '../components/UI/AIMessage';
import { tabLinkMarkdown } from '../browser/tabReferences';
import { withAITabLink } from '../browser/aiHandoff';
import { browser } from '../browser/client';

jest.mock('../browser/client', () => ({ browser: { nativeMenu: jest.fn() } }));
it('records one reaction and clears it on a second click, retaining Reply to', async () => {
  const react = jest.fn(async () => {}), reply = jest.fn();
  const view = render(<AIMessage text="A helpful answer" reuseLabel="Reply to" onReuse={reply} onReaction={react} />);
  fireEvent.click(screen.getByRole('button', { name: 'Helpful' }));
  await waitFor(() => expect(react).toHaveBeenCalledWith('helpful'));
  view.rerender(<AIMessage text="A helpful answer" reaction="helpful" reuseLabel="Reply to" onReuse={reply} onReaction={react} />);
  expect(screen.getByRole('button', { name: 'Helpful' })).toHaveAttribute('aria-pressed','true');
  expect(screen.getByRole('button', { name: 'Loved it' })).toHaveAttribute('aria-pressed','false');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Helpful' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: 'Helpful' }));
  await waitFor(() => expect(react).toHaveBeenCalledWith(null));
  fireEvent.click(screen.getByRole('button', { name: 'Reply to' }));
  expect(reply).toHaveBeenCalledWith('A helpful answer');
});

it('keeps pending reaction controls disabled and makes failures retryable', async () => {
  let reject!: (error: Error) => void;
  const react = jest.fn(() => new Promise<void>((_resolve, _reject) => { reject = _reject; }));
  render(<AIMessage text="An answer" onReaction={react} />);
  fireEvent.click(screen.getByRole('button', { name: 'Missed the mark' }));
  expect(screen.getByRole('button', { name: 'Helpful' })).toBeDisabled();
  reject(new Error('offline'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not send your feedback');
  expect(screen.getByRole('button', { name: 'Missed the mark' })).toBeEnabled();
});

it('uses explicit decision labels and offers only the two decision actions', async () => {
  const react = jest.fn(async () => {});
  render(<AIMessage text="Should I continue?" reactionDecision onReaction={react} />);
  expect(screen.queryByRole('button', { name:'Loved it' })).toBeNull();
  expect(screen.getByRole('button', { name:'Revise' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name:'Go ahead' }));
  await waitFor(() => expect(react).toHaveBeenCalledWith('helpful'));
});

it('retries sending a saved reaction after failure instead of clearing it', async () => {
  const react = jest.fn().mockRejectedValueOnce(new Error('Send failed')).mockResolvedValueOnce(undefined);
  const view = render(<AIMessage text="An answer" onReaction={react} />);
  fireEvent.click(screen.getByRole('button', { name:'Helpful' }));
  await screen.findByRole('alert');
  view.rerender(<AIMessage text="An answer" reaction="helpful" onReaction={react} />);
  fireEvent.click(screen.getByRole('button', { name:'Helpful' }));
  await waitFor(() => expect(react).toHaveBeenLastCalledWith('helpful'));
  expect(react).toHaveBeenCalledTimes(2);
});

it('shows no reactions while streaming and ignores a stale failed save', async () => {
  let reject!: (error: Error) => void;
  const react = jest.fn(() => new Promise<void>((_resolve, _reject) => { reject = _reject; }));
  const view = render(<AIMessage text="First answer" onReaction={react} />);
  fireEvent.click(screen.getByRole('button', { name: 'Loved it' }));
  view.rerender(<AIMessage text="New answer" onReaction={react} streaming />);
  expect(screen.queryByRole('button', { name: 'Loved it' })).toBeNull();
  reject(new Error('old response'));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
});
it('opens explicit and automatic web links only after a click, using the workspace callback', () => {
  const open = jest.fn(() => true);
  const view = render(<AIMessage text="[**Release**](https://example.com/release) and http://localhost:3000" onOpenLink={open} />);
  expect(open).not.toHaveBeenCalled();
  expect(fireEvent.click(screen.getByText('Release'))).toBe(false);
  expect(open).toHaveBeenLastCalledWith('https://example.com/release');
  const next = jest.fn(() => true);
  view.rerender(<AIMessage text="[Release](https://example.com/release) and http://localhost:3000" onOpenLink={next} />);
  fireEvent.click(screen.getByRole('link', { name: 'http://localhost:3000' }));
  expect(next).toHaveBeenCalledWith('http://localhost:3000/');
  expect(open).toHaveBeenCalledTimes(1);
});

it('routes middle clicks through the same new-tab path and ignores right clicks', () => {
  const open = jest.fn(() => true);
  render(<AIMessage text="[Example](https://example.com)" onOpenLink={open} />);
  const link = screen.getByRole('link', { name: 'Example' });
  const middle = new MouseEvent('auxclick', { button: 1, bubbles: true, cancelable: true });
  expect(link.dispatchEvent(middle)).toBe(false);
  link.dispatchEvent(new MouseEvent('auxclick', { button: 2, bubbles: true }));
  expect(open).toHaveBeenCalledTimes(1);
});

it('reports unavailable groups without navigating chat, and clears feedback on successful retry', () => {
  const open = jest.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
  render(<AIMessage text="[Example](https://example.com)" onOpenLink={open} />);
  fireEvent.click(screen.getByRole('link', { name: 'Example' }));
  expect(screen.getByRole('alert')).toHaveTextContent('unlocked group');
  fireEvent.click(screen.getByRole('link', { name: 'Example' }));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('opens links selected from the context menu through the same workspace callback', async () => {
  (browser.nativeMenu as jest.Mock).mockResolvedValueOnce('open');
  const open = jest.fn(() => true);
  render(<AIMessage text="[Example](https://example.com/path)" onOpenLink={open} />);
  fireEvent.contextMenu(screen.getByRole('link', { name: 'Example' }));
  await waitFor(() => expect(open).toHaveBeenCalledWith('https://example.com/path'));
  expect((browser.nativeMenu as jest.Mock).mock.calls.at(-1)[0][0].label).toBe('Open link in new tab');
});

it('ignores a context-menu open choice after the response has changed', async () => {
  let finish!: (choice: string) => void;
  (browser.nativeMenu as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const open = jest.fn(() => true);
  const view = render(<AIMessage text="[Example](https://example.com/path)" onOpenLink={open} />);
  fireEvent.contextMenu(screen.getByRole('link', { name: 'Example' }));
  view.rerender(<AIMessage text="Updated response" onOpenLink={open} />);
  finish('open');
  await waitFor(() => expect(screen.getByText('Updated response')).toBeVisible());
  expect(open).not.toHaveBeenCalled();
});
it('allows validated tab links and opens them only on an explicit click', () => {
  const open = jest.fn(); window.addEventListener('kudiumbrowser-open-tab-reference', open);
  const link = 'kudium://tab/page?group=work&space=default';
  render(<AIMessage text={`[Mail](${link}) [Invalid](kudium://delete/page)`} />);
  expect(open).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('link', { name: 'Mail' }));
  expect(open).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('link', { name: 'Invalid' })).not.toBeInTheDocument();
  window.removeEventListener('kudiumbrowser-open-tab-reference', open);
});

it('renders headings, action items, tables, links and fenced code', () => {
  const { container } = render(
    <AIMessage
      text={
        '## Next steps\n\n- [x] **Review** the release\n- [ ] Deploy\n\n[Release](https://example.com/release)\n\n| Task | State |\n| --- | --- |\n| Build | Ready |\n\n```ts\nconst ready = true;\n```'
      }
    />
  );
  expect(screen.getByRole('heading', { name: 'Next steps' })).toBeVisible();
  expect(container.querySelector('strong')).toHaveTextContent('Review');
  expect(screen.getAllByRole('checkbox')[0]).toBeChecked();
  expect(screen.getAllByRole('checkbox')[1]).toBeDisabled();
  expect(screen.getByRole('table')).toHaveTextContent('Build');
  expect(screen.getByRole('link', { name: 'Release' })).toHaveAttribute(
    'rel',
    'noopener noreferrer'
  );
  expect(container.querySelector('pre code')).toHaveTextContent(
    'const ready = true;'
  );
});

it('rejects raw HTML, scripts, active embeds and non-web link protocols', () => {
  const html = renderAIMessage(
    '<script>alert(1)</script>\n\n<img src="https://tracker.test" onerror="alert(1)">\n\n[Run](javascript:alert%281%29) [Local](file:///etc/passwd) [Relative](/settings)'
  );
  const document = new DOMParser().parseFromString(html, 'text/html');
  expect(document.querySelector('script,img,iframe')).toBeNull();
  expect(document.querySelector('a[href]')).toBeNull();
  expect(document.body.innerHTML).not.toContain('onerror');
});

it('renders only real text references as local links and keeps code inert', () => {
  const groups = [
    {
      id: '["work","default"]',
      name: 'Work',
      slug: 'work',
      tabs: [
        {
          id: 'one',
          name: 'Resume',
          slug: 'resume',
          url: 'https://example.com',
          icon: '',
        },
      ],
    },
  ];
  const html = renderAIMessage(
    '**@work** has one tab. @work/resume \n\n`@work` [@work](https://example.com) @unknown',
    groups
  );
  const document = new DOMParser().parseFromString(html, 'text/html');
  expect(document.querySelectorAll('.ai-inline-reference')).toHaveLength(2);
  expect(document.querySelector('.ai-inline-reference')?.textContent).toBe(
    '@Work'
  );
  expect(document.querySelector('code')?.textContent).toBe('@work');
  expect(
    document.querySelector('a[href="https://example.com/"]')?.textContent
  ).toBe('@work');
});

it('offers link and code-specific copy commands while preserving Markdown', async () => {
  const copy = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: copy },
  });
  (browser.nativeMenu as jest.Mock)
    .mockResolvedValueOnce('link')
    .mockResolvedValueOnce('code');
  const { container } = render(
    <AIMessage
      text={
        '[Example](https://example.com/path)\n\n```js\nconst ready = true;\n```'
      }
    />
  );
  fireEvent.contextMenu(screen.getByRole('link', { name: 'Example' }));
  await waitFor(() =>
    expect(copy).toHaveBeenCalledWith('https://example.com/path')
  );
  fireEvent.contextMenu(container.querySelector('pre')!);
  await waitFor(() =>
    expect(copy).toHaveBeenCalledWith('const ready = true;\n')
  );
  expect(
    (browser.nativeMenu as jest.Mock).mock.calls
      .at(-1)[0]
      .map((item: any) => item.label)
  ).toEqual(['Copy code', 'Copy message']);
});
it('uses real tab and group menus for inline references instead of link actions', () => {
  const tabMenu = jest.fn();
  const groupMenu = jest.fn();
  render(
    <AIMessage
      text="@work/page @work"
      groups={
        [
          {
            id: 'work',
            slug: 'work',
            name: 'Work',
            tabs: [
              {
                id: 'page',
                slug: 'page',
                name: 'Page',
                url: 'https://example.com',
                icon: '',
              },
            ],
          },
        ] as any
      }
      onTabContextMenu={tabMenu}
      onGroupContextMenu={groupMenu}
    />
  );
  fireEvent.contextMenu(screen.getByRole('link', { name: '@Page' }));
  expect(tabMenu).toHaveBeenCalledWith('page');
  fireEvent.contextMenu(screen.getByRole('link', { name: '@Work' }));
  expect(groupMenu).toHaveBeenCalledWith('work');
});

it('shows suggested follow-ups as inert buttons and hides them on older replies', () => {
  const onSuggestion = jest.fn();
  const text = 'Done.\n```kudium-suggestions\n["Check mobile layout"]\n```';
  const { container, rerender } = render(
    <AIMessage text={text} followUps onSuggestion={onSuggestion} />
  );
  expect(container.querySelector('pre')).toBeNull();
  expect(onSuggestion).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Check mobile layout' }));
  expect(onSuggestion).toHaveBeenCalledWith('Check mobile layout');
  rerender(<AIMessage text={text} followUps />);
  expect(
    screen.queryByRole('button', { name: 'Check mobile layout' })
  ).toBeNull();
  expect(screen.getByText('Done.')).toBeVisible();
});

it('opens an in-app note deep link without navigating away from chat', () => {
  const open = jest.fn();
  window.addEventListener('kudiumbrowser-open-note', open);
  try {
    render(
      <AIMessage text="[Research verdict](#kudiumbrowser-note-research_1)" />
    );
    fireEvent.click(screen.getByRole('link', { name: 'Research verdict' }));
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][0].detail).toBe('research_1');
  } finally {
    window.removeEventListener('kudiumbrowser-open-note', open);
  }
});

it('opens an activity deep link in the Activity workspace', () => {
  const open = jest.fn();
  window.addEventListener('kudiumbrowser-open-activity', open);
  try {
    render(
      <AIMessage text="[View update](#kudiumbrowser-activity-update_1)" />
    );
    fireEvent.click(screen.getByRole('link', { name: 'View update' }));
    expect(open.mock.calls[0][0].detail).toBe('update_1');
  } finally {
    window.removeEventListener('kudiumbrowser-open-activity', open);
  }
});


it('message reuse passes original content, uses the latest callback and never offers streaming replies', () => {
  const reuse=jest.fn(),next=jest.fn();
  const original='**Answer**\n\n[Reference](https://example.com)';
  const view=render(<div className="ai-message"><AIMessage text={original} onReuse={reuse} reuseLabel="Reply to" /></div>);
  fireEvent.click(screen.getByRole('button',{name:'Reply to'}));
  expect(reuse).toHaveBeenCalledWith(original);
  view.rerender(<div className="ai-message"><AIMessage text="Updated answer" onReuse={next} reuseLabel="Reply to" /></div>);
  fireEvent.click(screen.getByRole('button',{name:'Reply to'}));
  expect(next).toHaveBeenCalledWith('Updated answer');expect(reuse).toHaveBeenCalledTimes(1);
  view.rerender(<div className="ai-message"><AIMessage text="Still working" streaming onReuse={next} reuseLabel="Reply to" /></div>);
  expect(screen.queryByRole('button',{name:'Reply to'})).not.toBeInTheDocument();
});

it('shows a tab link as a chip with the tab site icon', () => {
  const groups = [{ id: 'g', name: 'Work', slug: 'work', tabs: [{ id: 'page', name: 'Inbox', slug: 'inbox', url: 'https://mail.example', icon: 'https://mail.example/icon.png' }] }];
  const html = renderAIMessage('[Open “Inbox” in Kudium](kudium://tab/page?group=work&space=default)', groups);
  const link = new DOMParser().parseFromString(html, 'text/html').querySelector('a')!;
  expect(link.className).toBe('ai-tab-deep-link');
  expect(link.textContent).toBe('Open “Inbox” in Kudium');
  expect(link.querySelector('img.ai-tab-deep-link-icon')?.getAttribute('src')).toBe('https://mail.example/icon.png');
  const unknown = renderAIMessage('[Tab](kudium://tab/other?group=work&space=default)', groups);
  expect(new DOMParser().parseFromString(unknown, 'text/html').querySelector('span.ai-tab-deep-link-icon')).not.toBeNull();
});

it('turns an AI follow-up link into one quiet "Add to todo" chip that reports the click', async () => {
  const html = renderAIMessage('Done. [Add to todo](kudium://todo/new?title=Check%20the%20delivery&date=2026-12-24&tab=page)');
  const button = new DOMParser().parseFromString(html, 'text/html').querySelector('button.ai-follow-up')!;
  expect(button).not.toBeNull();
  expect(JSON.parse(button.getAttribute('data-follow-up')!)).toEqual({ title: 'Check the delivery', date: '2026-12-24', tabId: 'page' });
  expect(button.textContent).toContain('Add to todo');
  // Malformed follow-ups stay plain text, never a working link.
  const bad = renderAIMessage('[Add to todo](kudium://todo/new?title=&date=tomorrow)');
  expect(new DOMParser().parseFromString(bad, 'text/html').querySelector('button, a[href]')).toBeNull();

  const seen: unknown[] = [];
  const listener = (event: Event) => {
    const detail = (event as CustomEvent).detail;
    seen.push(detail.followUp);
    detail.settle(true);
  };
  window.addEventListener('kudiumbrowser-add-follow-up', listener);
  try {
    render(<div className="ai-message"><AIMessage text="[Add to todo](kudium://todo/new?title=Check%20the%20delivery&tab=page)" /></div>);
    const chip = screen.getByRole('button', { name: 'Add to todo: Check the delivery' });
    fireEvent.click(chip);
    expect(seen).toEqual([{ title: 'Check the delivery', tabId: 'page' }]);
    await waitFor(() => expect(chip.textContent).toContain('Added to todos'));
    expect((chip as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(chip);
    expect(seen).toHaveLength(1);
  } finally {
    window.removeEventListener('kudiumbrowser-add-follow-up', listener);
  }
});

it('uses the exact encoded tab, group and space when clicking a saved handoff', () => {
  const tab = { id: 'form:2', sessionId: 'orders', spaceId: 'work', name: 'Checkout', icon: '', url: 'https://example.org/order' };
  const link = tabLinkMarkdown(tab, tab.name);
  const open = jest.fn();
  window.addEventListener('kudiumbrowser-open-tab-reference', open);
  try {
    render(<AIMessage text={withAITabLink('Confirm the order.', link)} />);
    const target = screen.getByRole('link', { name: link.label });
    expect(target).toHaveAttribute('href', 'kudium://tab/form%3A2?group=orders&space=work');
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(target);
    expect(open.mock.calls[0][0].detail).toBe(link.url);
  } finally {
    window.removeEventListener('kudiumbrowser-open-tab-reference', open);
  }
});

it('opens Devices from a navigation-only link in a reply', () => {
  const reveal = jest.fn();
  window.addEventListener('kudium-open-devices', reveal);
  try {
    render(<AIMessage text="[Open Devices](kudium://devices)" />);
    fireEvent.click(screen.getByRole('link', { name: 'Open Devices' }));
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(renderAIMessage('[Connect](kudium://devices?connect=1)')).not.toContain('href=');
  } finally {
    window.removeEventListener('kudium-open-devices', reveal);
  }
});
