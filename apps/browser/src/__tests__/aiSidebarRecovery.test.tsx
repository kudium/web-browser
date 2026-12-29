import { useSidebarPages } from '../utils/hooks/useSidebarPages';
import { Theme } from '@radix-ui/themes';
import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { AISidebar } from '../components/UI/AISidebar';
import type { MCPStatus } from '../browser/mcp';
import type { AIEvent, AITaskStatus } from '../browser/ai';
import type { AIConversationsState } from '../browser/aiConversations';
import type { AIQueueState } from '../browser/aiComposer';

beforeEach(() => {
  Object.assign(global, {
    ResizeObserver: jest.fn(() => ({
      observe: jest.fn(),
      unobserve: jest.fn(),
      disconnect: jest.fn(),
    })),
  });
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {
    configurable: true,
    value: jest.fn(),
  });
});
function mockAI(
  status: Promise<AITaskStatus> = Promise.resolve({
    busy: false,
    resumable: false,
  })
) {
  let listener: (event: AIEvent) => void = () => {};
  let queueListener: (state: AIQueueState) => void = () => {};
  let externalListener: (externalStatus: MCPStatus) => void = () => {};
  const ai = {
    taskStatus: jest.fn().mockReturnValue(status),
    queue: jest.fn().mockResolvedValue({ messages: [], paused: false }),
    onQueue: (callback: typeof queueListener) => {
      queueListener = callback;
      return () => {};
    },
    settings: jest.fn().mockResolvedValue({
      endpoint: 'https://api.openai.com/v1',
      model: 'test',
      hasKey: true,
      remembered: false,
    }),
    mcpStatus: jest.fn().mockResolvedValue({ running: false }),
    onMCP: (callback: typeof externalListener) => {
      externalListener = callback;
      return () => {};
    },
    takeOver: jest.fn().mockResolvedValue(true),
    resumeExternal: jest.fn().mockResolvedValue(true),
    onSettings: () => () => {},
    onEvent: (callback: typeof listener) => {
      listener = callback;
      return () => {};
    },
    resume: jest.fn().mockResolvedValue(true),
    attachContext: jest.fn(),
    groups: jest.fn().mockResolvedValue({ groupId: null, groups: [] }),
    feedback: jest.fn().mockResolvedValue(true),
    run: jest.fn(),
  };
  Object.assign(window, { electron: { ai, ipcRenderer: { on: jest.fn(() => () => {}), sendMessage: jest.fn() }, browser: { onState: jest.fn(() => () => {}) }, siteDeveloper: {project:jest.fn().mockResolvedValue(undefined),onPagesChanged:jest.fn(() => () => {})} } });
  return {
    ai,
    event: (event: AIEvent) => listener(event),
    queueEvent: (state: AIQueueState) => queueListener(state),
    external: (externalStatus: MCPStatus) => externalListener(externalStatus),
  };
}

it.each(['error', 'handoff'] as const)(
  'continues after %s without resubmitting its prompt',
  async (type) => {
    const mock = mockAI();
    render(<AISidebar />);
    await screen.findByText('test');
    act(() => {
      mock.event({ type, text: 'Connection failed', resumable: true });
      mock.event({ type: 'done', text: '', resumable: true });
    });
    const recoveryLabel = type === 'error' ? 'Retry' : 'Continue task';
    fireEvent.click(screen.getByRole('button', { name: recoveryLabel }));
    await waitFor(() => expect(mock.ai.resume).toHaveBeenCalledTimes(1));
    expect(mock.ai.run).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Continue task' })
      ).not.toBeInTheDocument()
    );
    act(() => mock.event({ type: 'done', text: '' }));
    expect(
      screen.getByRole('button', { name: 'Send AI task' })
    ).toBeInTheDocument();
  }
);

it('restores the paused task and reason when the sidebar mounts again', async () => {
  const mock = mockAI(
    Promise.resolve({
      busy: false,
      resumable: true,
      reason: 'Complete login, then continue.',
    })
  );
  const first = render(<AISidebar />);
  await screen.findByRole('button', { name: 'Continue task' });
  first.unmount();
  render(<AISidebar />);
  await screen.findByRole('button', { name: 'Continue task' });
  expect(
    screen.getByText('Complete login, then continue.')
  ).toBeInTheDocument();
  expect(mock.ai.run).not.toHaveBeenCalled();
  expect(mock.ai.resume).not.toHaveBeenCalled();
});

it('does not let a late initial status overwrite a newer completed event', async () => {
  let resolveStatus: (status: AITaskStatus) => void = () => {};
  const mock = mockAI(
    new Promise((resolve) => {
      resolveStatus = resolve;
    })
  );
  render(<AISidebar />);
  await screen.findByText('test');
  act(() => {
    mock.event({ type: 'status', text: 'Working' });
    mock.event({ type: 'done', text: '' });
  });
  await act(async () => {
    resolveStatus({ busy: true, resumable: true, reason: 'Old state' });
  });
  expect(
    screen.queryByRole('button', { name: 'Continue task' })
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Stop AI task' })
  ).not.toBeInTheDocument();
  expect(screen.queryByText('Old state')).not.toBeInTheDocument();
});

it.each(['resume', 'Please continue the task.', 'continue please'])(
  'routes "%s" to the paused task without replaying its prompt',
  async (prompt) => {
    const mock = mockAI(Promise.resolve({ busy: false, resumable: true }));
    render(<AISidebar />);
    await screen.findByRole('button', { name: 'Continue task' });
    await screen.findByText('test');
    fireEvent.change(screen.getByRole('textbox', { name: 'Task for AI' }), {
      target: { value: prompt },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send AI task' }));
    await waitFor(() => expect(mock.ai.resume).toHaveBeenCalledTimes(1));
    expect(mock.ai.run).not.toHaveBeenCalled();
  }
);

it('keeps a different task explicit even while a checkpoint exists', async () => {
  const mock = mockAI(Promise.resolve({ busy: false, resumable: true }));
  render(<AISidebar />);
  await screen.findByRole('button', { name: 'Continue task' });
  await screen.findByText('test');
  fireEvent.change(screen.getByRole('textbox', { name: 'Task for AI' }), {
    target: { value: 'Continue researching a different topic' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send AI task' }));
  await waitFor(() =>
    expect(mock.ai.run).toHaveBeenCalledWith(
      'Continue researching a different topic'
    )
  );
  expect(mock.ai.resume).not.toHaveBeenCalled();
});

it('keeps recovery available after a rejected continuation', async () => {
  const mock = mockAI(Promise.resolve({ busy: false, resumable: true }));
  mock.ai.resume.mockRejectedValueOnce(
    new Error('Restore the original provider')
  );
  render(<AISidebar />);
  await screen.findByRole('button', { name: 'Continue task' });
  await screen.findByText('test');
  fireEvent.click(screen.getByRole('button', { name: 'Continue task' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Restore the original provider'
  );
  expect(screen.getByRole('button', { name: 'Continue task' })).toBeEnabled();
  expect(mock.ai.run).not.toHaveBeenCalled();
});

it('restores completed replies after renderer recreation', async () => {
  mockAI(
    Promise.resolve({
      busy: false,
      resumable: false,
      history: [
        { type: 'message', text: 'Verified page title: Example Domain' },
      ],
    })
  );
  render(<AISidebar />);
  expect(
    await screen.findByText('Verified page title: Example Domain')
  ).toBeInTheDocument();
});

it('removes Continue when the authoritative completion clears recovery', async () => {
  const mock = mockAI(Promise.resolve({ busy: false, resumable: true }));
  render(<AISidebar />);
  await screen.findByRole('button', { name: 'Continue task' });
  act(() => mock.event({ type: 'done', text: '', resumable: false }));
  expect(
    screen.queryByRole('button', { name: 'Continue task' })
  ).not.toBeInTheDocument();
});

it('retains the draft and attachments after failed submission and retries once', async () => {
  const { ai } = mockAI();
  const file = {
    id: 'file-1',
    name: 'resume.pdf',
    size: 2048,
    kind: 'document',
  };
  Object.assign(ai, {
    pickAttachments: jest
      .fn()
      .mockResolvedValue({ attachments: [file], errors: [] }),
    removeAttachment: jest.fn().mockResolvedValue(true),
  });
  ai.run
    .mockRejectedValueOnce(new Error('Provider unavailable'))
    .mockResolvedValueOnce(true);
  render(<AISidebar />);
  await screen.findByText('test');
  fireEvent.click(screen.getByRole('button', { name: 'Attach context' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Upload files from computer' })
  );
  await screen.findByRole('listitem', { name: 'resume.pdf' });
  const input = screen.getByRole('textbox', { name: 'Task for AI' });
  fireEvent.change(input, { target: { value: 'Review my resume' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send AI task' }));
  await screen.findByText('Provider unavailable');
  expect(input).toHaveValue('Review my resume');
  expect(
    screen.getByRole('button', { name: 'Remove resume.pdf' })
  ).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Send AI task' }));
  await waitFor(() => expect(ai.run).toHaveBeenCalledTimes(2));
  expect(ai.run).toHaveBeenLastCalledWith({
    prompt: 'Review my resume',
    attachmentIds: ['file-1'],
  });
  await waitFor(() => expect(input).toHaveValue(''));
  expect(
    screen.queryByRole('button', { name: 'Remove resume.pdf' })
  ).not.toBeInTheDocument();
});

it('deduplicates dropped browser references, replaces tabs with their group, and retains failed drafts', async () => {
  const { ai } = mockAI();
  Object.assign(ai, {
    attachContext: jest.fn().mockImplementation(({ kind, id }) =>
      Promise.resolve({
        kind,
        id,
        name: kind === 'group' ? 'Work' : 'Project',
        groupId: 'work',
        icon: '',
        tabCount: kind === 'group' ? 2 : 1,
      })
    ),
  });
  ai.run
    .mockRejectedValueOnce(new Error('Provider unavailable'))
    .mockResolvedValueOnce(true);
  render(<AISidebar />);
  await screen.findByText('test');
  const drop = (kind: string, id: string) =>
    fireEvent.drop(screen.getByRole('complementary'), {
      dataTransfer: {
        getData: () => JSON.stringify({ kind, id }),
        files: [],
        types: ['application/x-kudiumbrowser-ai-context'],
      },
    });
  drop('tab', 'one');
  await screen.findByRole('listitem', { name: 'Tab: Project' });
  drop('tab', 'one');
  await waitFor(() => expect(ai.attachContext).toHaveBeenCalledTimes(2));
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
  drop('group', 'work');
  await screen.findByRole('listitem', { name: 'Group: Work' });
  expect(
    screen.queryByRole('listitem', { name: 'Tab: Project' })
  ).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('textbox', { name: 'Task for AI' }), {
    target: { value: 'Summarize my project' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send AI task' }));
  await screen.findByText('Provider unavailable');
  expect(
    screen.getByRole('listitem', { name: 'Group: Work' })
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Send AI task' }));
  await waitFor(() => expect(ai.run).toHaveBeenCalledTimes(2));
  expect(ai.run).toHaveBeenLastCalledWith({
    prompt: 'Summarize my project',
    attachmentIds: [],
    contextReferences: [{ kind: 'group', id: 'work' }],
  });
  await waitFor(() =>
    expect(
      screen.queryByRole('listitem', { name: 'Group: Work' })
    ).not.toBeInTheDocument()
  );
});

it('requires a human scope change for an attached tab outside the selected group', async () => {
  const { ai } = mockAI();
  let scope = 'work';
  Object.assign(ai, {
    groups: jest.fn().mockImplementation((next) => {
      if (next !== undefined) scope = next;
      return Promise.resolve({
        groupId: scope,
        groups: [
          { id: 'home', name: 'Home', slug: 'home', tabs: [] },
          { id: 'work', name: 'Work', slug: 'work', tabs: [] },
        ],
      });
    }),
    attachContext: jest.fn().mockResolvedValue({
      kind: 'tab',
      id: 'mail',
      name: 'Mail',
      groupId: 'home',
      icon: '',
      tabCount: 1,
    }),
  });
  render(<AISidebar />);
  await screen.findByText('test');
  fireEvent.drop(screen.getByRole('complementary'), {
    dataTransfer: {
      getData: () => JSON.stringify({ kind: 'tab', id: 'mail' }),
      files: [],
      types: ['application/x-kudiumbrowser-ai-context'],
    },
  });
  await screen.findByRole('listitem', { name: 'Tab: Mail' });
  expect(screen.getByRole('button', { name: 'Send AI task' })).toBeDisabled();
  expect(ai.groups).not.toHaveBeenCalledWith('home');
  fireEvent.click(screen.getByRole('button', { name: 'Use Home' }));
  await waitFor(() => expect(ai.groups).toHaveBeenCalledWith('home'));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Send AI task' })).toBeEnabled()
  );
  fireEvent.click(screen.getByRole('button', { name: 'Remove Mail context' }));
  expect(
    screen.queryByRole('listitem', { name: 'Tab: Mail' })
  ).not.toBeInTheDocument();
});

it('hides takeover for an idle external server and restores it only during activity or a pause', async () => {
  const mock = mockAI();
  render(<AISidebar />);
  await screen.findByText('test');
  const external = {
    enabled: true,
    running: true,
    paused: false,
    port: 43187,
    url: 'http://127.0.0.1:43187/mcp',
  };
  act(() => mock.external(external));
  expect(await screen.findByRole('group', { name: 'Chat suggestions' })).toBeVisible();
  expect(
    screen.queryByRole('button', { name: 'Take control' })
  ).not.toBeInTheDocument();
  act(() =>
    mock.event({ type: 'status', source: 'external', text: 'Reading page' })
  );
  fireEvent.click(screen.getByRole('button', { name: 'Take control' }));
  expect(mock.ai.takeOver).toHaveBeenCalledTimes(1);
  act(() => mock.event({ type: 'done', source: 'external', text: '' }));
  expect(
    screen.queryByRole('button', { name: 'Take control' })
  ).not.toBeInTheDocument();
  act(() => mock.external({ ...external, paused: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Resume external AI' }));
  expect(mock.ai.resumeExternal).toHaveBeenCalledTimes(1);
  act(() => mock.external(external));
  expect(
    screen.queryByRole('button', { name: 'Resume external AI' })
  ).not.toBeInTheDocument();
});

it('retains built-in work and other external activity when one external agent finishes', async () => {
  const mock = mockAI();
  render(<AISidebar />);
  await screen.findByText('test');
  act(() => {
    mock.event({type:'status',text:'Working'});
    mock.event({type:'partial',text:'Built-in answer'});
    mock.event({type:'status',source:'external',agentId:'one',text:'Reading'});
    mock.event({type:'status',source:'external',agentId:'two',text:'Reading'});
    mock.event({type:'done',source:'external',agentId:'one',text:''});
  });
  expect(screen.getByLabelText('AI reply in progress')).toHaveTextContent('Built-in answer');
  expect(screen.getByRole('button', {name:'Stop AI task'})).toBeInTheDocument();
  act(() => mock.event({type:'done',text:''}));
  expect(screen.getByRole('button', {name:'Take control'})).toBeInTheDocument();
  act(() => mock.event({type:'done',source:'external',agentId:'two',text:''}));
  expect(screen.queryByRole('button', {name:'Take control'})).not.toBeInTheDocument();
});

it.each([false, true])(
  'native webpage focus dismisses only unpinned chat history (pinned=%s)',
  async (pinned) => {
    localStorage.setItem('kudiumbrowser-ai-page-historyOpen', 'false');
    localStorage.setItem(
      'kudiumbrowser-ai-page-historyPinned',
      JSON.stringify(pinned)
    );
    localStorage.setItem('kudiumbrowser-ai-page-pane', '"assistant"');
    const mock = mockAI();
    Object.assign(mock.ai, {
      conversations: jest.fn().mockResolvedValue({
        selectedId: 'chat',
        conversations: [
          { id: 'chat', title: 'Saved task', updatedAt: 0, paused: false },
        ],
        history: [],
        draft: '',
      }),
    });
    let pageFocus: ((request: { action: string }) => void) | undefined;
    const onTabRequest = jest.fn((callback) => {
      pageFocus = callback;
      return () => {};
    });
    Object.assign(window.electron, { browser: { onTabRequest } });
    const view = render(<AISidebar />);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Chat history' })
    );
    await screen.findByRole('complementary', { name: 'Chat history' });
    await waitFor(() =>
      expect(onTabRequest).toHaveBeenCalledTimes(pinned ? 0 : 1)
    );
    act(() => pageFocus?.({ action: 'select' }));
    await waitFor(() =>
      expect(
        !!screen.queryByRole('complementary', { name: 'Chat history' })
      ).toBe(pinned)
    );
    view.unmount();
    localStorage.removeItem('kudiumbrowser-ai-page-historyOpen');
    localStorage.removeItem('kudiumbrowser-ai-page-historyPinned');
    localStorage.removeItem('kudiumbrowser-ai-page-pane');
  }
);

it('replaces transient streaming text with one final reply and hides suggestion metadata', async () => {
  const mock = mockAI();
  render(<AISidebar />);
  await screen.findByText('test');
  act(() => {
    mock.event({ type: 'status', text: 'Thinking…' });
    mock.event({ type: 'partial', text: 'Working on it.\n```kudium-sug' });
  });
  expect(screen.getByLabelText('AI reply in progress')).toHaveTextContent(
    'Working on it.'
  );
  expect(screen.queryByText(/kudium-sug/)).toBeNull();
  act(() => {
    mock.event({ type: 'partial', text: '' });
    mock.event({ type: 'message', text: 'Finished.' });
    mock.event({ type: 'done', text: '' });
  });
  expect(screen.queryByLabelText('AI reply in progress')).toBeNull();
  expect(screen.getAllByText('Finished.')).toHaveLength(1);
  expect(screen.queryByText('Working on it.')).toBeNull();
});

it('discards a partial reply when the run stops', async () => {
  const mock = mockAI();
  render(<AISidebar />);
  await screen.findByText('test');
  act(() => {
    mock.event({ type: 'partial', text: 'Temporary reply' });
    mock.event({ type: 'error', text: 'Run stopped.' });
    mock.event({ type: 'done', text: '' });
  });
  expect(screen.queryByText('Temporary reply')).toBeNull();
  expect(screen.getByText('Run stopped.')).toBeInTheDocument();
});

it('shows persisted task notes and clears them without sending a new task', async () => {
  const mock = mockAI();
  const state = {
    selectedId: 'chat',
    conversations: [],
    history: [],
    draft: '',
    taskMemory: {
      decisions: ['Preserve the sign-in flow'],
      unfinished: ['Verify the edit'],
      sources: [],
    },
  };
  const conversations = jest.fn().mockResolvedValue(state);
  Object.assign(mock.ai, { conversations });
  render(<AISidebar />);
  await screen.findByText('Preserve the sign-in flow');
  expect(screen.getByText('Verify the edit')).toBeInTheDocument();
  conversations.mockResolvedValue({ ...state, taskMemory: undefined });
  fireEvent.click(screen.getByRole('button', { name: 'Clear task notes' }));
  await waitFor(() =>
    expect(conversations).toHaveBeenCalledWith({
      action: 'clear-memory',
      id: 'chat',
    })
  );
  await waitFor(() =>
    expect(screen.queryByText('Preserve the sign-in flow')).toBeNull()
  );
  expect(mock.ai.run).not.toHaveBeenCalled();
});

it('does not pull the reader to the bottom while they inspect earlier messages', async () => {
  const mock = mockAI();
  const scroll = jest.spyOn(HTMLElement.prototype, 'scrollTo');
  render(<AISidebar />);
  await screen.findByText('test');
  const log = screen.getByRole('log');
  Object.defineProperties(log, {
    scrollHeight: { value: 1000 },
    clientHeight: { value: 200 },
    scrollTop: { value: 0, writable: true },
  });
  fireEvent.scroll(log);
  scroll.mockClear();
  act(() => mock.event({ type: 'partial', text: 'New streamed text' }));
  expect(scroll).not.toHaveBeenCalled();
  expect(screen.getByLabelText('AI reply in progress')).toHaveAttribute(
    'aria-live',
    'off'
  );
  log.scrollTop = 800;
  fireEvent.scroll(log);
  act(() => mock.event({ type: 'partial', text: 'More streamed text' }));
  expect(scroll).toHaveBeenCalled();
  scroll.mockRestore();
});

it('answers an inline question using the existing composer and resumes the waiting run', async () => {
  const mock = mockAI();
  render(<AISidebar />);
  await screen.findByText('test');
  act(() => {
    mock.event({ type: 'status', text: 'Waiting for feedback' });
    mock.event({
      type: 'message',
      text: 'How should I proceed?',
      feedbackId: 'question-1',
      suggestions: ['Read the end'],
    });
    mock.event({ type: 'feedback', text: '', feedbackId: 'question-1' });
  });
  fireEvent.click(screen.getByRole('button', { name: 'Read the end' }));
  expect(screen.getByRole('textbox', { name: 'Task for AI' })).toHaveValue(
    'Read the end'
  );
  fireEvent.change(screen.getByRole('textbox', { name: 'Task for AI' }), {
    target: { value: 'Find the final paragraph' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
  await waitFor(() =>
    expect(mock.ai.feedback).toHaveBeenCalledWith(
      'question-1',
      'Find the final paragraph'
    )
  );
  expect(mock.ai.run).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Read the end' })).not.toBeInTheDocument());
  expect(
    screen.getByRole('button', { name: 'Stop AI task' })
  ).toBeInTheDocument();
});

it('clears an inline question when the waiting task stops', async () => {
  const mock = mockAI();
  render(<AISidebar />);
  await screen.findByText('test');
  act(() => {
    mock.event({ type: 'status', text: 'Waiting' });
    mock.event({
      type: 'message',
      text: 'Choose',
      feedbackId: 'question-2',
      suggestions: ['Continue reading'],
    });
    mock.event({ type: 'feedback', text: '', feedbackId: 'question-2' });
    mock.event({ type: 'feedback', text: '' });
    mock.event({ type: 'done', text: '' });
  });
  expect(
    screen.queryByRole('button', { name: 'Continue reading' })
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Send AI task' })
  ).toBeInTheDocument();
});

it('shows undo at the bottom and restores the deleted chat', async () => {
  const mock = mockAI();
  const conversations = jest.fn().mockImplementation((request) =>
    Promise.resolve(
      request.action === 'undo-delete'
        ? {
            selectedId: 'deleted',
            conversations: [
              { id: 'deleted', title: 'My chat', updatedAt: 1, paused: false },
            ],
            history: [{ type: 'user', text: 'Restored history' }],
            draft: 'Saved draft',
          }
        : {
            selectedId: 'replacement',
            conversations: [
              {
                id: 'replacement',
                title: 'New chat',
                updatedAt: 2,
                paused: false,
              },
            ],
            history: [],
            draft: '',
            undoDeletion: {
              id: 'deleted',
              title: 'My chat',
              expiresAt: Date.now() + 10000,
            },
          }
    )
  );
  Object.assign(mock.ai, { conversations });
  render(<AISidebar />);
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() =>
    expect(conversations).toHaveBeenCalledWith({
      action: 'undo-delete',
      id: 'deleted',
      fromId: 'replacement',
    })
  );
  await screen.findByText('Restored history');
  expect(
    screen.queryByRole('button', { name: 'Undo' })
  ).not.toBeInTheDocument();
});

it.each([false, true])(
  'active tab context follows only fresh chats (ongoing: %s)',
  async (ongoing) => {
    const { ai } = mockAI();
    const groups = ['one', 'two'].map((id) => ({
      id,
      name: id,
      slug: id,
      tabs: [
        {
          id: `${id}-tab`,
          name: id,
          slug: id,
          url: 'https://example.com',
          icon: '',
        },
      ],
    }));
    ai.groups.mockImplementation((id) =>
      Promise.resolve({ groupId: id || null, groups })
    );
    ai.attachContext.mockImplementation(({ id }) =>
      Promise.resolve({
        kind: 'tab',
        id,
        name: id,
        groupId: id.split('-')[0],
        icon: '',
        tabCount: 1,
      })
    );
    Object.assign(ai, {
      conversations: jest.fn().mockResolvedValue({
        selectedId: 'chat',
        conversations: [
          { id: 'chat', title: 'Chat', updatedAt: 1, paused: false },
        ],
        history: ongoing
          ? [{ type: 'user', text: 'Existing conversation' }]
          : [],
        draft: '',
      }),
    });
    const { rerender } = render(<AISidebar activeTabId="one-tab" />);
    await screen.findByText('test');
    if (ongoing) await screen.findByText('Existing conversation');
    await waitFor(() =>
      expect(ai.attachContext).toHaveBeenCalledTimes(ongoing ? 0 : 1)
    );
    rerender(<AISidebar activeTabId="two-tab" />);
    await waitFor(() =>
      expect(ai.attachContext).toHaveBeenCalledTimes(ongoing ? 0 : 2)
    );
    expect(ai.attachContext.mock.calls.map(([ref]) => ref.id)).toEqual(
      ongoing ? [] : ['one-tab', 'two-tab']
    );
    expect(ai.groups.mock.calls.some(([id]) => id === 'two')).toBe(!ongoing);
  }
);

it.each(['t3', 'opencode'])('keeps All groups when a fresh %s chat follows the active tab', async engine => {
  const { ai } = mockAI();
  ai.settings.mockResolvedValue({engine, endpoint: 'https://api.openai.com/v1', model: 'test', t3Model: 'codex/test', openCodeModel: 'opencode/test'});
  const groups = ['one', 'two'].map(id => ({
    id, name:id, slug:id, tabs:[{id:id+'-tab',name:id,url:'https://example.com',icon:''}],
  }));
  ai.groups.mockResolvedValue({groups,groupId:null});
  ai.attachContext.mockImplementation(({id}) => Promise.resolve({
    kind:'tab',id,groupId:id.split('-')[0],name:id,icon:'',tabCount:1,
  }));
  Object.assign(ai,{conversations:jest.fn().mockResolvedValue({
    selectedId:'chat',history:[],conversations:[],draft:'',workspaceScope:'kudium:browser',
  })});
  const {rerender}=render(<AISidebar activeTabId="one-tab" />);
  await waitFor(()=>expect(ai.attachContext).toHaveBeenCalledTimes(1));
  rerender(<AISidebar activeTabId="two-tab" />);
  await waitFor(()=>expect(ai.attachContext).toHaveBeenCalledTimes(2));
  expect(ai.groups.mock.calls.every(args=>args.length===0)).toBe(true);
  expect(screen.getByRole('button',{name:'AI scope'}).textContent).toContain('All groups');
});

it.each(['shortcut', 'menu'] as const)(
  'switches pages after a Developer %s request',
  async (source) => {
    localStorage.removeItem('kudiumbrowser-ai-page-pane');
    const mock = mockAI();
    Object.assign(mock.ai, {
      tasks: jest.fn().mockResolvedValue([]),
      onTasks: () => () => {},
    });
    Object.assign(window.electron, {
      ipcRenderer: { on: () => () => {}, sendMessage: () => {} },
      passwordManager: jest.fn().mockResolvedValue([]),
      onPasswordManagerLock: () => () => {},
    });
    const page = (token: number) => (
      <Theme>
        <AISidebar
          developerRequest={source === 'shortcut' ? token : 0}
          menuPaneRequest={
            source === 'menu' ? { pane: 'developer', token } : undefined
          }
        />
      </Theme>
    );
    const view = render(page(1));
    expect(
      await screen.findByRole('region', { name: 'Developer' })
    ).toBeVisible();
    const switchPage = (pane: string) =>
      act(() => {
        localStorage.setItem(
          'kudiumbrowser-ai-page-pane',
          JSON.stringify(pane)
        );
        window.dispatchEvent(
          new CustomEvent('ai-page-preference-changed', {
            detail: 'kudiumbrowser-ai-page-pane',
          })
        );
      });
    switchPage('assistant');
    expect(screen.getByRole('region', { name: 'Assistant' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Saved AI tasks' }));
    expect(screen.getByRole('region', { name: 'Tasks' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Back to Assistant' }));
    expect(screen.getByRole('region', { name: 'Assistant' })).toBeVisible();
    switchPage('notes');
    view.rerender(page(1));
    expect(
      screen.getByRole('region', { name: 'Notes workspace' })
    ).toBeVisible();
    view.rerender(page(2));
    expect(screen.getByRole('region', { name: 'Developer' })).toBeVisible();
    switchPage('assistant');
    expect(screen.getByRole('region', { name: 'Assistant' })).toBeVisible();
    view.unmount();
    localStorage.removeItem('kudiumbrowser-ai-page-pane');
  }
);

it('opens Notes without a tab header and preserves it across page requests', async () => {
  localStorage.removeItem('kudiumbrowser-ai-page-pane');
  mockAI();
  Object.assign(window.electron, {
    passwordManager: jest.fn().mockResolvedValue([]),
    onPasswordManagerLock: () => () => {},
  });
  const page = (pane: 'notes' | 'assistant', token: number) => (
    <Theme>
      <AISidebar menuPaneRequest={{ pane, token }} />
    </Theme>
  );
  const view = render(page('notes', 1));
  const panel = await screen.findByRole('region', { name: 'Notes workspace' });
  expect(screen.queryByRole('tablist')).toBeNull();
  expect(view.container.querySelector('.ai-sidebar-header')).toBeNull();
  expect(panel).toContainElement(
    screen.getByRole('button', { name: 'New note' })
  );
  view.rerender(page('assistant', 2));
  expect(panel).not.toBeVisible();
  expect(screen.getByRole('button', { name: 'Saved AI tasks' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'AI settings' })).toBeVisible();
  view.rerender(page('notes', 3));
  expect(screen.getByRole('region', { name: 'Notes workspace' })).toBe(panel);
  view.unmount();
  localStorage.removeItem('kudiumbrowser-ai-page-pane');
});

it('shows Activity only on its dedicated page and never restores the tab row', async () => {
  localStorage.removeItem('kudiumbrowser-ai-page-pane');
  const mock = mockAI();
  Object.assign(mock.ai, {
    tasks: jest.fn().mockResolvedValue([]),
    onTasks: () => () => {},
  });
  Object.assign(window.electron, {
    ipcRenderer: { on: () => () => {}, sendMessage: () => {} },
    passwordManager: jest.fn().mockResolvedValue([]),
    onPasswordManagerLock: () => () => {},
    activity: jest.fn().mockResolvedValue([]),
    onActivityChanged: () => () => {},
  });
  // Include the production display rules: display:flex must not override hidden.
  const css = require('fs').readFileSync(
    require('path').join(__dirname, '../renderer/index.css'),
    'utf8'
  );
  const style = document.createElement('style');
  style.textContent = css
    .match(/\.ai-sidebar-pane(?:\[hidden\])? \{[^}]*\}/g)
    .join('\n');
  document.head.appendChild(style);
  type Pane = 'assistant' | 'tasks' | 'notes' | 'developer' | 'activity';
  const page = (pane: Pane, token: number) => (
    <Theme>
      <AISidebar menuPaneRequest={{ pane, token }} />
    </Theme>
  );
  const view = render(page('activity', 1));
  try {
    expect(
      await screen.findByRole('region', { name: 'Activity' })
    ).toBeVisible();
    expect(screen.queryByRole('tablist')).toBeNull();
    for (const [index, pane] of (
      ['assistant', 'tasks', 'notes', 'developer'] as const
    ).entries()) {
      view.rerender(page(pane, index + 2));
      await waitFor(() =>
        expect(
          view.container.querySelector('#ai-activity-panel')
        ).not.toBeVisible()
      );
      expect(screen.queryByRole('tablist')).toBeNull();
    }
    view.rerender(page('activity', 6));
    expect(
      await screen.findByRole('region', { name: 'Activity' })
    ).toBeVisible();
  } finally {
    view.unmount();
    style.remove();
    localStorage.removeItem('kudiumbrowser-ai-page-pane');
  }
});

it('can continue repeatedly after runtime budget pauses without resubmitting the task', async () => {
  const mock = mockAI();
  render(<AISidebar />);
  await screen.findByText('test');
  for (let segment = 0; segment < 2; segment += 1) {
    act(() => {
      mock.event({
        type: 'handoff',
        text: 'Task paused before completion. Progress saved.',
        resumable: true,
      });
      mock.event({ type: 'done', text: '', resumable: true });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continue task' }));
    await waitFor(() =>
      expect(mock.ai.resume).toHaveBeenCalledTimes(segment + 1)
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'Continue task' })
      ).not.toBeInTheDocument()
    );
  }
  act(() => mock.event({ type: 'done', text: '', resumable: false }));
  expect(mock.ai.run).not.toHaveBeenCalled();
  expect(
    screen.getByRole('button', { name: 'Send AI task' })
  ).toBeInTheDocument();
});

it('sends follow-ups to the queue while running and leaves Stop available', async () => {
  const mock = mockAI(Promise.resolve({ busy: true, resumable: false }));
  mock.ai.run.mockResolvedValue(false);
  render(
    <Theme>
      <AISidebar />
    </Theme>
  );
  await screen.findByRole('button', { name: 'Queue message' });
  const input = screen.getByRole('textbox', { name: 'Task for AI' });
  expect(screen.getByRole('button', { name: 'Stop AI task' }).querySelector('svg.lucide-x')).not.toBeNull();
  expect(input).toBeEnabled();
  fireEvent.change(input, { target: { value: 'Then check the links' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  await waitFor(() =>
    expect(mock.ai.run).toHaveBeenCalledWith('Then check the links')
  );
  await waitFor(() => expect(input).toHaveValue(''));
  expect(
    screen.getByRole('button', { name: 'Stop AI task' })
  ).toBeInTheDocument();
  act(() =>
    mock.queueEvent({
      messages: [{ id: 'queued', prompt: 'Then check the links' }],
      paused: false,
    })
  );
  expect(screen.getByText('Then check the links')).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Remove queued message: Then check the links',
    })
  );
  await waitFor(() =>
    expect(mock.ai.queue).toHaveBeenCalledWith({
      action: 'remove',
      id: 'queued',
    }, undefined)
  );
});

it('restores pending messages and announces them in the chat when they start', async () => {
  const mock = mockAI();
  mock.ai.queue.mockResolvedValue({
    messages: [{ id: 'queued', prompt: 'Follow up' }],
    paused: true,
  });
  render(
    <Theme>
      <AISidebar />
    </Theme>
  );
  await screen.findByText('Queue paused · 1');
  fireEvent.click(screen.getByRole('button', { name: 'Send queued messages' }));
  await waitFor(() =>
    expect(mock.ai.queue).toHaveBeenCalledWith({ action: 'resume' }, undefined)
  );
  act(() =>
    mock.queueEvent({
      messages: [],
      paused: false,
      started: { type: 'user', text: 'Follow up' },
    })
  );
  expect(screen.queryByText('Queue paused · 1')).toBeNull();
  expect(screen.getByText('Follow up')).toBeInTheDocument();
});

it('avoids duplicate queued sends and preserves a newer draft during submission', async () => {
  const mock = mockAI(Promise.resolve({ busy: true, resumable: false }));
  let accept: (value: boolean) => void = () => {};
  mock.ai.run.mockReturnValue(
    new Promise((resolve) => {
      accept = resolve;
    })
  );
  render(
    <Theme>
      <AISidebar />
    </Theme>
  );
  await screen.findByRole('button', { name: 'Queue message' });
  const input = screen.getByRole('textbox', { name: 'Task for AI' });
  fireEvent.change(input, { target: { value: 'First follow-up' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(mock.ai.run).toHaveBeenCalledTimes(1);
  fireEvent.change(input, { target: { value: 'Next draft' } });
  await act(async () => accept(false));
  expect(input).toHaveValue('Next draft');
});


it('filters popup Notes requests by group and reapplies the filter on repeated requests', async () => {
  localStorage.removeItem('kudiumbrowser-ai-page-pane');
  mockAI();
  Object.assign(window.electron, {
    passwordManager: jest.fn().mockResolvedValue([
      { id: 'work-note', title: 'Work plan', kind: 'note', scope: 'group:work' },
      { id: 'other-note', title: 'Other plan', kind: 'note', scope: 'group:other' },
    ]),
    onPasswordManagerLock: () => () => {},
  });
  const page = (pane: 'notes' | 'assistant', token: number, notesScope?: string) => (
    <Theme>
      <AISidebar menuPaneRequest={{ pane, token, notesScope }} />
    </Theme>
  );
  const view = render(page('notes', 1, 'group:work'));
  fireEvent.click(screen.getByRole('button', { name: 'Note history' }));
  expect(await screen.findByRole('button', { name: 'Work plan' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Other plan' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Filter notes by group' }));
  fireEvent.click(await screen.findByRole('option', { name: 'All notes' }));
  expect(await screen.findByRole('button', { name: 'Other plan' })).toBeVisible();
  view.rerender(page('notes', 2, 'group:work'));
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Other plan' })).toBeNull());
  view.rerender(page('assistant', 3));
  view.rerender(page('notes', 4));
  expect(screen.getByRole('button', { name: 'Work plan' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Other plan' })).toBeNull();
  view.rerender(page('notes', 5, 'group:other'));
  expect(await screen.findByRole('button', { name: 'Other plan' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Work plan' })).toBeNull();
  view.unmount();
  localStorage.removeItem('kudiumbrowser-ai-page-pane');
});


it('opens the chat from a popup group request and focuses its scoped composer', async () => {
  localStorage.setItem('kudiumbrowser-ai-page-pane', JSON.stringify('notes'));
  const { ai } = mockAI();
  let groupId: string | null = null;
  ai.groups.mockImplementation((next?: string | null) => {
    if (next !== undefined) groupId = next;
    return Promise.resolve({
      groupId,
      groups: [
        { id: 'work', name: 'Work', slug: 'work', tabs: [] },
        { id: 'home', name: 'Home', slug: 'home', tabs: [] },
      ],
    });
  });
  Object.assign(window.electron, {
    passwordManager: jest.fn().mockResolvedValue([]),
    onPasswordManagerLock: () => () => {},
  });
  const view = render(<Theme><AISidebar /></Theme>);
  expect(await screen.findByRole('region', { name: 'Notes workspace' })).toBeVisible();
  const page = (id: string, token: number) => (
    <Theme>
      <AISidebar contextRequest={{ reference: { kind: 'group', id }, mode: 'scope', token }} />
    </Theme>
  );
  view.rerender(page('work', 1));
  await waitFor(() => expect(ai.groups).toHaveBeenCalledWith('work'));
  expect(await screen.findByRole('region', { name: 'Assistant' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'AI scope' })).toHaveTextContent('Work');
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Task for AI' })).toHaveFocus());
  view.rerender(page('home', 2));
  await waitFor(() => expect(ai.groups).toHaveBeenCalledWith('home'));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'AI scope' })).toHaveTextContent('Home')
  );
  expect(ai.run).not.toHaveBeenCalled();
  view.unmount();
  localStorage.removeItem('kudiumbrowser-ai-page-pane');
});

it('keeps actual Developer, Email and Chat pages open together and closes only Email', async () => {
  mockAI();
  localStorage.clear();
  sessionStorage.clear();
  function Workspace() {
    const sidebar = useSidebarPages(false, 'assistant');
    return <Theme>
      <button onClick={() => sidebar.openPage('developer')}>Open Developer page</button>
      <button onClick={() => sidebar.openPage('email')}>Open Email page</button>
      <button onClick={() => sidebar.openPage('assistant')}>Open Chat page</button>
      <AISidebar openedPages={sidebar.pages} sidebarPane="assistant" onSidebarPaneChange={sidebar.openPage} onSidebarClose={sidebar.closePage} />
    </Theme>;
  }
  const view = render(<Workspace />);
  fireEvent.click(screen.getByText('Open Developer page'));
  fireEvent.click(screen.getByText('Open Email page'));
  fireEvent.click(screen.getByText('Open Chat page'));
  const input = await screen.findByRole('textbox', { name: 'Task for AI' });
  fireEvent.change(input, { target: { value: 'Keep my chat draft' } });
  const order = () => [...view.container.querySelectorAll<HTMLElement>('.sidebar-page-column:not([hidden])')].map(column => column.dataset.sidebarPage);
  expect(order()).toEqual(['developer', 'email', 'assistant']);
  expect(screen.getByRole('button', { name: 'Close Developer' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Close Chat' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close Email' }));
  expect(order()).toEqual(['developer', 'assistant']);
  expect(screen.getByRole('textbox', { name: 'Task for AI' })).toBe(input);
  expect(input).toHaveValue('Keep my chat draft');
  fireEvent.click(screen.getByText('Open Email page'));
  expect(order()).toEqual(['developer', 'assistant', 'email']);
  expect(input).toHaveValue('Keep my chat draft');
});

it('footer new-chat requests wait for restored status and create once while preserving the old draft', async () => {
  let resolveStatus!: (value: AITaskStatus) => void;
  const mock = mockAI(
    new Promise((resolve) => {
      resolveStatus = resolve;
    }),
  );
  const current = {
    selectedId: 'old',
    conversations: [
      { id: 'old', title: 'Old chat', updatedAt: 1, paused: false },
    ],
    history: [],
    draft: 'Keep my draft',
  };
  const conversations = jest.fn(async (request) =>
    request.action === 'create'
      ? { ...current, selectedId: 'new', draft: '' }
      : current,
  );
  Object.assign(mock.ai, { conversations });
  const request = {
    pane: 'assistant' as const,
    creation: 'chat' as const,
    token: 1,
  };
  const view = render(<AISidebar menuPaneRequest={request} />);
  await waitFor(() =>
    expect(conversations).toHaveBeenCalledWith({ action: 'list' }),
  );
  expect(
    conversations.mock.calls.filter(([request]) => request.action === 'create'),
  ).toHaveLength(0);
  act(() => resolveStatus({ busy: false, resumable: false }));
  await waitFor(() =>
    expect(conversations).toHaveBeenCalledWith({
      action: 'create',
      fromId: 'old',
    }),
  );
  view.rerender(<AISidebar menuPaneRequest={{ ...request }} />);
  expect(
    conversations.mock.calls.filter(([request]) => request.action === 'create'),
  ).toHaveLength(1);
});

it('footer new-chat requests start a blank conversation while the previous chat runs', async () => {
  const mock = mockAI(Promise.resolve({busy:true,resumable:false}));
  const old = {selectedId:'old',conversations:[],history:[],draft:'Existing draft'};
  const conversations = jest.fn().mockImplementation(request => Promise.resolve(request.action === 'list' ? old : {...old,selectedId:'new',busy:false,draft:''}));
  Object.assign(mock.ai,{conversations});
  render(<AISidebar menuPaneRequest={{pane:'assistant',creation:'chat',token:1}} />);
  await waitFor(()=>expect(conversations).toHaveBeenCalledWith({action:'create',fromId:'old'}));
  expect(mock.ai.takeOver).not.toHaveBeenCalled();
});

it('focuses the requested history through the existing selection path and preserves the draft', async () => {
  const mock = mockAI();
  const chats = {selectedId:'old', conversations:[{id:'old',title:'Old chat',updatedAt:1,paused:false},{id:'working',title:'Working chat',updatedAt:2,paused:false}],history:[{type:'message',text:'Old conversation'}],draft:'Keep this draft'};
  const conversations = jest.fn().mockImplementation(request => Promise.resolve(request.action === 'list' ? chats : {...chats,selectedId:'working',history:[{type:'message',text:'Correct working conversation'}],draft:''}));
  Object.assign(mock.ai,{conversations});
  const {rerender} = render(<AISidebar />);
  await screen.findByText('Old conversation');
  rerender(<AISidebar menuPaneRequest={{pane:'assistant',conversationId:'working',token:1}} />);
  await screen.findByText('Correct working conversation');
  expect(conversations).toHaveBeenCalledWith({action:'select',id:'working',fromId:'old'});
  expect(mock.ai.run).not.toHaveBeenCalled();
});

it('focuses an already selected running history without stopping or switching the task', async () => {
  const mock = mockAI();
  const conversations = jest.fn().mockResolvedValue({selectedId:'working',conversations:[{id:'working',title:'Working chat',updatedAt:1,paused:false}],history:[{type:'message',text:'Live working conversation'}],draft:''});
  Object.assign(mock.ai,{conversations});
  const {rerender} = render(<AISidebar />);
  await screen.findByText('Live working conversation');
  act(()=>mock.event({type:'status',text:'Working on another tab'}));
  rerender(<AISidebar menuPaneRequest={{pane:'assistant',conversationId:'working',token:1}} />);
  await waitFor(()=>expect(screen.getByText('Live working conversation')).toBeInTheDocument());
  expect(conversations.mock.calls.every(([request])=>request.action==='list')).toBe(true);
  expect(mock.ai.takeOver).not.toHaveBeenCalled();
  expect(mock.ai.run).not.toHaveBeenCalled();
});

it('switches histories during work and ignores the previous conversation stream and completion', async () => {
  const mock = mockAI();
  const summaries=[{id:'one',title:'Chat one',updatedAt:1,paused:false,running:true},{id:'two',title:'Chat two',updatedAt:2,paused:false,running:true}];
  const conversations=jest.fn().mockImplementation(request=>Promise.resolve({selectedId:request.action==='list'?'one':request.id,conversations:summaries,history:[{type:'message',text:request.id==='two'?'Second history':'First history'}],busy:true,draft:'',streamingText:request.id==='two'?'Live second stream':'Live first stream'}));
  Object.assign(mock.ai,{conversations});
  const {rerender}=render(<AISidebar />);
  await screen.findByText('First history');
  rerender(<AISidebar menuPaneRequest={{pane:'assistant',conversationId:'two',token:1}} />);
  await screen.findByText('Second history');
  act(()=>{
    mock.event({type:'partial',conversationId:'one',text:'Wrong background stream'});
    mock.event({type:'message',conversationId:'one',text:'Wrong background answer'});
    mock.event({type:'done',conversationId:'one',text:''});
  });
  expect(screen.queryByText('Wrong background stream')).not.toBeInTheDocument();
  expect(screen.queryByText('Wrong background answer')).not.toBeInTheDocument();
  expect(screen.getByRole('button',{name:'Stop AI task'})).toBeInTheDocument();
  expect(mock.ai.takeOver).not.toHaveBeenCalled();
});

it('keeps the New Chat toolbar button enabled while another conversation runs', async () => {
  const mock=mockAI(Promise.resolve({busy:true,resumable:false}));
  const old={selectedId:'old',conversations:[{id:'old',title:'Running chat',updatedAt:1,paused:false,running:true}],history:[],busy:true,draft:'Draft in the running chat'};
  const conversations=jest.fn().mockImplementation(request=>Promise.resolve(request.action==='list'?old:{...old,selectedId:'new',busy:false,draft:''}));
  Object.assign(mock.ai,{conversations});
  render(<AISidebar />);
  const button=await screen.findByRole('button',{name:'Start new chat'});
  expect(button).toBeEnabled();
  fireEvent.click(button);
  await waitFor(()=>expect(conversations).toHaveBeenCalledWith({action:'create',fromId:'old'}));
  expect(mock.ai.takeOver).not.toHaveBeenCalled();
});

it('toggles a resizable log below chat without resetting the composer', async () => {
  const mock = mockAI();
  Object.assign(mock.ai, { activityLog: jest.fn().mockResolvedValue([]), onActivityLog: jest.fn(() => () => {}) });
  render(<AISidebar />);
  await screen.findByText('test');
  const composer = screen.getByRole('textbox', { name: 'Task for AI' });
  fireEvent.change(composer, { target: { value: 'Keep this draft' } });
  fireEvent.click(screen.getByRole('button', { name: 'Activity log' }));
  expect(await screen.findByRole('separator', { name: 'Resize activity log' })).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'Task for AI' })).toBe(composer);
  expect(composer).toHaveValue('Keep this draft');
  fireEvent.click(screen.getByRole('button', { name: 'Hide activity log' }));
  expect(screen.queryByRole('region', { name: 'AI activity log' })).toBeNull();
  expect(composer).toHaveValue('Keep this draft');
});

const projectChat = {
  selectedId: 'project', groupId: 'work', conversations: [], draft: 'Project draft',
  history: [{type: 'user' as const, text: 'Project history'}],
  engineProject: {groupId: 'work', root: '/work', name: 'Work'},
};
const browserChat = {
  selectedId: 'browser', groupId: null, conversations: [], draft: 'Browser draft',
  workspaceScope: 'kudium:browser', history: [{type: 'user' as const, text: 'Browser history'}],
};

it('recovers a rejected workspace switch without sending or transferring the draft', async () => {
  const {ai} = mockAI();
  ai.settings.mockResolvedValue({endpoint:'https://example.com', model:'test', engine: 't3', t3Model: 'codex/test'});
  const workspace = jest.fn().mockRejectedValueOnce(new Error('Chat or scope changed. Try again.'))
    .mockResolvedValueOnce(browserChat);
  const conversations = jest.fn(request => request.action === 'workspace'
    ? workspace(request)
    : Promise.resolve({...projectChat, groupId: null}));
  Object.assign(ai, {conversations});
  render(<AISidebar />);
  const retry = await screen.findByRole('button', {name: 'Retry workspace'});
  expect(screen.getByRole('button', {name:'Send AI task'})).toBeDisabled();
  expect(screen.getByDisplayValue('Project draft')).toBeVisible();
  expect(workspace).toHaveBeenCalledTimes(1);
  fireEvent.click(retry);
  await screen.findByText('Browser history');
  expect(screen.getByDisplayValue('Browser draft')).toBeVisible();
  expect(screen.getByRole('button', {name:'Send AI task'})).toBeEnabled();
  expect(workspace).toHaveBeenCalledTimes(2);
  expect(workspace).toHaveBeenLastCalledWith({action:'workspace', id:'project', groupId:null, fromId:'project'});
  expect(ai.run).not.toHaveBeenCalled();
});

it('restores the selected chat and its draft together when another window switches groups', async () => {
  const {ai} = mockAI();
  ai.settings.mockResolvedValue({endpoint:'https://example.com', model:'test', engine:'opencode', openCodeModel:'opencode/test'});
  ai.groups.mockResolvedValue({groupId:'work', groups:[]});
  let notify!: (chat: typeof projectChat | typeof browserChat) => void;
  const conversations = jest.fn().mockResolvedValue(projectChat);
  Object.assign(ai, {conversations, onConversations: (callback: typeof notify) => { notify = callback; }});
  render(<AISidebar />);
  const draft = await screen.findByDisplayValue('Project draft');
  fireEvent.change(draft, {target: {value:'Unsent edit'}});
  act(() => notify(browserChat));
  expect(screen.getByText('Browser history')).toBeVisible();
  expect(screen.getByDisplayValue('Browser draft')).toBeVisible();
  expect(screen.queryByText('Project history')).toBeNull();
  expect(screen.getByRole('button', {name:'AI scope'})).toHaveTextContent('All groups');
  act(() => notify(projectChat));
  expect(screen.getByDisplayValue('Unsent edit')).toBeVisible();
  expect(screen.getByText('Project history')).toBeVisible();
  expect(conversations.mock.calls.some(([request]) => request.action === 'workspace')).toBe(false);
  expect(ai.run).not.toHaveBeenCalled();
});

it('reconciles a lost workspace race with the current selection without retrying', async () => {
  const {ai} = mockAI();
  ai.settings.mockResolvedValue({endpoint:'https://example.com', model:'test', engine:'t3', t3Model:'codex/test'});
  const conversations = jest.fn()
    .mockResolvedValueOnce({...projectChat, groupId:null})
    .mockRejectedValueOnce(new Error('Chat or scope changed. Try again.'))
    .mockResolvedValue(browserChat);
  Object.assign(ai, {conversations});
  render(<AISidebar />);
  await screen.findByText('Browser history');
  expect(screen.getByDisplayValue('Browser draft')).toBeVisible();
  expect(screen.queryByRole('button', {name:'Retry workspace'})).toBeNull();
  expect(screen.getByRole('button', {name:'Send AI task'})).toBeEnabled();
  expect(conversations.mock.calls.map(([request]) => request.action)).toEqual(['list', 'workspace', 'list']);
  expect(ai.run).not.toHaveBeenCalled();
});

function sharedChat(initial: AIConversationsState = projectChat) {
  const { ai } = mockAI();
  let notify!: (value: AIConversationsState) => void;
  const conversations = jest.fn().mockResolvedValue(initial);
  Object.assign(ai, {
    conversations,
    onConversations: (callback: typeof notify) => { notify = callback; },
  });
  render(<AISidebar />);
  return { ai, conversations, select: (value: AIConversationsState) => act(() => notify(value)) };
}

it('prefers a newer saved draft over an unchanged cached copy', async () => {
  const { select, conversations } = sharedChat();
  await screen.findByDisplayValue('Project draft');
  select(browserChat);
  select({ ...projectChat, draft: 'Newer draft from another window' });
  expect(screen.getByDisplayValue('Newer draft from another window')).toBeVisible();
  expect(conversations.mock.calls.map(([request]) => request.action)).toEqual(['list']);
});

it('discards a delayed tab attachment after another window selects a chat', async () => {
  const { ai, select } = sharedChat();
  await screen.findByDisplayValue('Project draft');
  let finish!: () => void;
  ai.attachContext.mockReturnValue(new Promise(resolve => {
    finish = () => resolve({ kind: 'tab', id: 'tab1', groupId: 'work', name: 'Old tab', icon: '', tabCount: 1 });
  }));
  fireEvent.drop(screen.getByRole('complementary'), {
    dataTransfer: {
      getData: () => JSON.stringify({ kind: 'tab', id: 'tab1' }),
      files: [],
      types: ['application/x-kudiumbrowser-ai-context'],
    },
  });
  expect(ai.attachContext).toHaveBeenCalled();
  select(browserChat);
  await act(async () => finish());
  expect(screen.getByText('Browser history')).toBeVisible();
  expect(screen.queryByRole('listitem', { name: 'Tab: Old tab' })).toBeNull();
  expect(ai.run).not.toHaveBeenCalled();
});

it('ignores late task notes and autosaves edits only to the new chat', async () => {
  const { select, conversations } = sharedChat({
    ...projectChat, taskMemory: { decisions: ['Keep this'], unfinished: [], sources: [] },
  });
  await screen.findByText('Keep this');
  let finish!: () => void;
  conversations.mockReturnValueOnce(new Promise(resolve => { finish = () => resolve(projectChat); }));
  fireEvent.click(screen.getByRole('button', { name: 'Clear task notes' }));
  select(browserChat);
  await act(async () => finish());
  fireEvent.change(screen.getByDisplayValue('Browser draft'), { target: { value: 'Browser edits' } });
  await waitFor(() => expect(conversations).toHaveBeenLastCalledWith({
    action: 'draft', id: 'browser', draft: 'Browser edits', expectedDraft: 'Browser draft',
  }));
  expect(conversations.mock.calls.some(([r]) => r.action === 'draft' && r.id === 'project')).toBe(false);
});

it('pins Retry to the original conversation and ignores its late failure', async () => {
  const { ai, select } = sharedChat({
    ...browserChat, history: [...browserChat.history, { type: 'error', text: 'Network failed' }],
  });
  let fail!: () => void;
  ai.run.mockReturnValue(new Promise((_, reject) => { fail = () => reject(new Error('Old error')); }));
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(ai.run).toHaveBeenCalledWith(expect.objectContaining({ conversationId: 'browser', prompt: 'Browser history' }));
  select({ ...projectChat, busy: true });
  await act(async () => fail());
  expect(screen.queryByText('Old error')).toBeNull();
  expect(screen.getByRole('button', { name: 'Stop AI task' })).toBeVisible();
});

it('keeps unavailable scope restricted and the draft readable', async () => {
  const { ai } = mockAI();
  ai.groups.mockResolvedValue({ groupId: 'work', groups: [], unavailable: true });
  const conversations = jest.fn().mockResolvedValue(projectChat);
  Object.assign(ai, { conversations });
  render(<AISidebar />);
  await screen.findByText(/Group unavailable/);
  expect(screen.getByDisplayValue('Project draft')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Send AI task' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'AI scope' })).toBeEnabled();
  expect(ai.groups.mock.calls.every(args => !args.length)).toBe(true);
  expect(ai.run).not.toHaveBeenCalled();
});

it.each(['Keep my edits', 'Use saved draft'])('resolves concurrent edits only after choosing %s', async choice => {
  const { select, conversations } = sharedChat();
  fireEvent.change(await screen.findByDisplayValue('Project draft'), { target: { value: 'Local edit' } });
  select(browserChat);
  select({ ...projectChat, draft: 'Remote edit' });
  expect(screen.getByDisplayValue('Local edit')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Send AI task' })).toBeDisabled();
  expect(conversations).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: choice }));
  if (choice === 'Keep my edits') {
    await waitFor(() => expect(conversations).toHaveBeenLastCalledWith({
      action: 'draft', id: 'project', draft: 'Local edit', expectedDraft: 'Remote edit',
    }));
  } else {
    expect(screen.getByDisplayValue('Remote edit')).toBeVisible();
    expect(conversations).toHaveBeenCalledTimes(1);
  }
});

it('discards a pending file chooser result even after switching back to the same chat', async () => {
  const { ai, select } = sharedChat();
  let finish!: () => void;
  const removeAttachment = jest.fn().mockResolvedValue(true);
  Object.assign(ai, {
    removeAttachment,
    pickAttachments: () => new Promise(resolve => {
      finish = () => resolve({ attachments: [{ id: 'late', name: 'late.txt', kind: 'document', size: 1 }], errors: [] });
    }),
  });
  await screen.findByDisplayValue('Project draft');
  fireEvent.click(screen.getByRole('button', { name: 'Attach context' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Upload files from computer' }));
  select(browserChat);
  select(projectChat);
  await act(async () => finish());
  expect(removeAttachment).toHaveBeenCalledWith('late');
  expect(screen.queryByText('late.txt')).toBeNull();
});
