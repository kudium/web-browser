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
  expect(screen.getByText('No active sessions')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Group for Coding agent (1)' }),
  ).not.toBeInTheDocument();
});
