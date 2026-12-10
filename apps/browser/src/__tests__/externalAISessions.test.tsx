import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { ExternalAISessions } from '../components/View/Settings/ExternalAISessions';
import type { AIExternalSessions } from '../browser/aiExternalSessions';
jest.mock('../utils/AppManager', () => ({ AppManager: { getAll: () => [] } }));
let emit!: (value: AIExternalSessions) => void;
const initial: AIExternalSessions = {
  groups: [{ id: 'work', name: 'Work', slug: 'work' }],
  sessions: [
    {
      id: 'one',
      name: 'Coding agent',
      groupId: 'work',
      working: true,
      stopped: false,
    },
    {
      id: 'two',
      name: 'Coding agent',
      groupId: 'work',
      working: false,
      stopped: false,
    },
  ],
};
beforeEach(() => {
  Object.assign(window, {
    electron: {
      ai: {
        externalSessions: jest.fn().mockResolvedValue(initial),
        onExternalSessions: (callback: typeof emit) => {
          emit = callback;
          return () => {};
        },
      },
    },
  });
  Object.assign(global, {
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
});
it('shows separate session contexts and allows changing the working session without changing another', async () => {
  render(
    <Theme>
      <ExternalAISessions />
    </Theme>,
  );
  const picker = await screen.findByRole('button', {
    name: 'Group for Coding agent (1)',
  });
  expect(picker).toBeEnabled();
  fireEvent.click(picker);
  expect(window.electron.ai.externalSessions).toHaveBeenCalledTimes(1);
  (window.electron.ai.externalSessions as jest.Mock).mockResolvedValueOnce({
    ...initial,
    sessions: [
      { ...initial.sessions[0], pendingGroupId: null },
      initial.sessions[1],
    ],
  });
  fireEvent.click(await screen.findByRole('option', { name: 'All groups' }));
  await waitFor(() =>
    expect(window.electron.ai.externalSessions).toHaveBeenLastCalledWith({
      action: 'scope',
      id: 'one',
      groupId: null,
    }),
  );
  expect(await screen.findByRole('status')).toHaveTextContent('Changing after');
  expect(
    screen.getByRole('button', { name: 'Group for Coding agent (2)' }),
  ).toHaveTextContent('Work');
  act(() =>
    emit({
      ...initial,
      sessions: [
        { ...initial.sessions[0], groupId: null, working: false },
        initial.sessions[1],
      ],
    }),
  );
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(picker).toHaveTextContent('All groups');
});
it('retains the current selection on rejected writes', async () => {
  render(
    <Theme>
      <ExternalAISessions />
    </Theme>,
  );
  const picker = await screen.findByRole('button', {
    name: 'Group for Coding agent (1)',
  });
  (window.electron.ai.externalSessions as jest.Mock).mockRejectedValueOnce(
    new Error('This external AI session has ended.'),
  );
  fireEvent.click(picker);
  fireEvent.click(await screen.findByRole('option', { name: 'All groups' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'session has ended',
  );
  expect(picker).toHaveTextContent('Work');
});
it('ignores a stale initial snapshot after a live event and removes disconnected sessions', async () => {
  let finish!: (value: AIExternalSessions) => void;
  (window.electron.ai.externalSessions as jest.Mock).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  render(
    <Theme>
      <ExternalAISessions />
    </Theme>,
  );
  act(() => emit({ ...initial, sessions: [] }));
  await act(async () => {
    finish(initial);
  });
  expect(screen.getByText('No connected AI')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Group for Coding agent (1)' }),
  ).not.toBeInTheDocument();
});

it('groups one authenticated AI into a collapsed row with meaningful, isolated connections', async () => {
  const grouped = {
    ...initial,
    sessions: initial.sessions.map((session, index) => ({
      ...session,
      clientId: 'paired-agent',
      lastTool: index ? 'list_tabs' : 'read_page',
      lastUsedAt: Date.now(),
      tabName: index ? undefined : 'Project dashboard',
    })),
  };
  (window.electron.ai.externalSessions as jest.Mock).mockResolvedValue(grouped);
  render(
    <Theme>
      <ExternalAISessions />
    </Theme>,
  );
  const summary = await screen.findByRole('button', {
    name: /Coding agent.*2 connections/,
  });
  expect(summary).toHaveAttribute('aria-expanded', 'false');
  expect(
    screen.queryByRole('button', { name: 'Group for Coding agent (1)' }),
  ).not.toBeInTheDocument();
  fireEvent.click(summary);
  expect(screen.getByText(/Project dashboard/)).toBeInTheDocument();
  expect(screen.getByText('Connection one')).toBeInTheDocument();
  expect(screen.getByText('Connection two')).toBeInTheDocument();
  (window.electron.ai.externalSessions as jest.Mock).mockResolvedValueOnce({
    ...grouped,
    sessions: [grouped.sessions[1]],
  });
  fireEvent.click(
    screen.getByRole('button', {
      name: 'Disconnect Coding agent connection one',
    }),
  );
  await waitFor(() =>
    expect(window.electron.ai.externalSessions).toHaveBeenLastCalledWith({
      action: 'disconnect',
      id: 'one',
    }),
  );
  expect(
    await screen.findByRole('button', { name: 'Group for Coding agent (1)' }),
  ).toHaveTextContent('Work');
  expect(screen.queryByText('Connection one')).not.toBeInTheDocument();
});

it('keeps identically named clients with different authenticated identities separate', async () => {
  (window.electron.ai.externalSessions as jest.Mock).mockResolvedValue({
    ...initial,
    sessions: initial.sessions.map((session, index) => ({
      ...session,
      clientId: 'client-' + index,
    })),
  });
  render(
    <Theme>
      <ExternalAISessions />
    </Theme>,
  );
  expect(
    await screen.findByRole('button', { name: 'Group for Coding agent (1)' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Group for Coding agent (2)' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: /2 connections/ }),
  ).not.toBeInTheDocument();
});

it('shows the effective connection mode and explains a client limit', async () => {
  (window.electron.ai.externalSessions as jest.Mock).mockResolvedValue({
    ...initial,
    sessions: [
      {
        ...initial.sessions[0],
        accessMode: 'standard',
        accessLimit: 'Client permission ceiling',
      },
    ],
  });
  render(
    <Theme>
      <ExternalAISessions />
    </Theme>,
  );
  expect(await screen.findByText(/Working · Standard/)).toHaveAttribute(
    'title',
    expect.stringContaining('Client permission ceiling'),
  );
});
