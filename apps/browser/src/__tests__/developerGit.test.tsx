import type { ReactNode } from 'react';
import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { DeveloperGit } from '../components/UI/DeveloperGit';
import type { ProjectGitState, ProjectGitRequest } from '../browser/projectGit';
jest.mock('../components/UI/DeveloperGitWorkspace', () => ({
  DeveloperGitWorkspace: ({
    changes,
    preview,
  }: {
    changes: ReactNode;
    preview: ReactNode;
  }) => (
    <>
      {changes}
      {preview}
    </>
  ),
}));
jest.mock('../components/UI/DeveloperGitCommitLayout', () => ({
  DeveloperGitCommitLayout: ({
    preview,
    commit,
  }: {
    preview: ReactNode;
    commit: ReactNode;
  }) => (
    <>
      {preview}
      {commit}
    </>
  ),
}));
jest.mock('../components/UI/DeveloperGitTree', () => ({
  DeveloperGitTree: ({
    state,
    onSelect,
  }: {
    state: ProjectGitState;
    onSelect: (file: unknown) => void;
  }) => (
    <button type="button" onClick={() => onSelect(state.staged[0])}>
      Select staged file
    </button>
  ),
}));
jest.mock('../components/UI/DeveloperGitDiff', () => ({
  __esModule: true,
  default: ({ text }: { text: string }) => <pre>{text}</pre>,
}));
const snapshot: ProjectGitState = {
  version: 'a'.repeat(64),
  head: '1'.repeat(40),
  branch: 'main',
  ahead: 0,
  behind: 0,
  remote: 'origin',
  staged: [{ path: 'a.ts', side: 'staged', status: 'M' }],
  unstaged: [],
  outsideStaged: 0,
  conflicts: false,
};
it('counts partially staged files once in the compact changes summary', async () => {
  git.mockResolvedValue({
    state: {
      ...snapshot,
      unstaged: [
        { path: 'a.ts', side: 'unstaged', status: 'M' },
        { path: 'new.ts', side: 'unstaged', status: '?' },
        { path: 'removed.ts', side: 'unstaged', status: 'D' },
      ],
    },
  });
  render(
    <Theme>
      <DeveloperGit sourceId="summary-fixture" projectPath="/fixture" active />
    </Theme>,
  );
  expect(
    await screen.findByLabelText('1 added, 1 modified, 1 removed files'),
  ).toBeInTheDocument();
});
let git: jest.Mock;
let changed: (id: string) => void;
let off: jest.Mock;
beforeEach(() => {
  off = jest.fn();
  git = jest.fn(async (_id: string, request: ProjectGitRequest) =>
    request.action === 'status'
      ? { state: snapshot }
      : request.action === 'diff'
        ? { diff: 'reviewed diff' }
        : {},
  );
  Object.assign(window, {
    electron: {
      siteDeveloper: {
        git,
        onGitChanged: jest.fn((listener: typeof changed) => {
          changed = listener;
          return off;
        }),
      },
    },
  });
});
it('loads the last message only when Amend is selected and restores the normal draft when cleared', async () => {
  git.mockImplementation(async (_id, request) =>
    request.action === 'status'
      ? { state: snapshot }
      : request.action === 'last-commit'
        ? { message: 'feat: previous commit', head: snapshot.head }
        : {},
  );
  render(
    <Theme>
      <DeveloperGit sourceId="amend-fixture" projectPath="/fixture" active />
    </Theme>,
  );
  await screen.findByText('main');
  const input = screen.getByRole('textbox', { name: 'Commit message' });
  fireEvent.change(input, { target: { value: 'fix: normal draft' } });
  expect(
    git.mock.calls.some(([, request]) => request.action === 'last-commit'),
  ).toBe(false);
  fireEvent.click(screen.getByRole('checkbox', { name: 'Amend' }));
  await waitFor(() => expect(input).toHaveValue('feat: previous commit'));
  fireEvent.click(screen.getByRole('button', { name: /^Commit$/ }));
  await waitFor(() =>
    expect(git).toHaveBeenCalledWith(
      'amend-fixture',
      expect.objectContaining({
        action: 'commit',
        amend: true,
        head: snapshot.head,
        message: 'feat: previous commit',
      }),
    ),
  );
  await waitFor(() =>
    expect(screen.getByRole('checkbox', { name: 'Amend' })).not.toBeDisabled(),
  );
  fireEvent.click(screen.getByRole('checkbox', { name: 'Amend' }));
  await waitFor(() => expect(input).toHaveValue('fix: normal draft'));
});
it('prefills generated text but cancels and ignores a late answer after the user edits', async () => {
  let finish: (value: unknown) => void = () => {};
  git.mockImplementation((_id, request) =>
    request.action === 'generate-message'
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Promise.resolve(request.action === 'status' ? { state: snapshot } : {}),
  );
  render(
    <Theme>
      <DeveloperGit sourceId="generate-fixture" projectPath="/fixture" active />
    </Theme>,
  );
  await screen.findByText('main');
  const input = screen.getByRole('textbox', { name: 'Commit message' });
  fireEvent.click(screen.getByRole('button', { name: 'Generate message' }));
  fireEvent.change(input, { target: { value: 'fix: my own message' } });
  expect(git).toHaveBeenCalledWith(
    'generate-fixture',
    expect.objectContaining({ action: 'cancel-generation' }),
  );
  await act(async () => finish({ message: 'feat: late answer' }));
  expect(input).toHaveValue('fix: my own message');
  fireEvent.click(screen.getByRole('button', { name: 'Generate message' }));
  await act(async () => finish({ message: 'feat: accepted answer' }));
  expect(input).toHaveValue('feat: accepted answer');
  expect(
    git.mock.calls.some(([, request]) => request.action === 'commit'),
  ).toBe(false);
});
it('retains draft and successful commit results when its view is temporarily hidden', async () => {
  const view = render(
    <Theme>
      <DeveloperGit sourceId="draft-fixture" projectPath="/fixture" active />
    </Theme>,
  );
  await screen.findByText('main');
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Refresh Git' }),
    ).not.toBeDisabled(),
  );
  fireEvent.change(screen.getByRole('textbox', { name: 'Commit message' }), {
    target: { value: 'Reviewed change' },
  });
  let finish: (value: unknown) => void = () => {};
  git.mockImplementation((_id: string, request: ProjectGitRequest) =>
    request.action === 'commit'
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Promise.resolve(request.action === 'status' ? { state: snapshot } : {}),
  );
  fireEvent.click(screen.getByRole('button', { name: /^Commit$/ }));
  view.rerender(
    <Theme>
      <DeveloperGit
        sourceId="draft-fixture"
        projectPath="/fixture"
        active={false}
      />
    </Theme>,
  );
  expect(off).toHaveBeenCalled();
  await act(async () =>
    finish({
      commit: '123456789',
      state: { ...snapshot, version: 'b'.repeat(64), staged: [] },
    }),
  );
  expect(screen.getByRole('textbox')).toHaveValue('');
  expect(screen.getByRole('status')).toHaveTextContent('Committed 1234567');
  view.rerender(
    <Theme>
      <DeveloperGit sourceId="draft-fixture" projectPath="/fixture" active />
    </Theme>,
  );
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Refresh Git' }),
    ).not.toBeDisabled(),
  );
  expect(screen.getByRole('textbox')).toHaveValue('');
});
it('loads diffs only on selection and avoids refetching an unchanged diff after a watcher event', async () => {
  render(
    <Theme>
      <DeveloperGit sourceId="diff-fixture" projectPath="/fixture" active />
    </Theme>,
  );
  await screen.findByText('main');
  expect(git.mock.calls.some(([, request]) => request.action === 'diff')).toBe(
    false,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Select staged file' }));
  await screen.findByText('reviewed diff');
  await act(async () => changed('diff-fixture'));
  expect(
    git.mock.calls.filter(([, request]) => request.action === 'diff'),
  ).toHaveLength(1);
});

it('lets an explicit commit take priority over an in-flight background refresh', async () => {
  render(
    <Theme>
      <DeveloperGit sourceId="priority-fixture" projectPath="/fixture" active />
    </Theme>,
  );
  await screen.findByText('main');
  fireEvent.change(screen.getByRole('textbox', { name: 'Commit message' }), {
    target: { value: 'Priority action' },
  });
  let finish: (value: unknown) => void = () => {};
  git.mockImplementation((_id: string, request: ProjectGitRequest) =>
    request.action === 'status'
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Promise.resolve(
          request.action === 'commit'
            ? {
                commit: 'abcdef123',
                state: { ...snapshot, version: 'b'.repeat(64), staged: [] },
              }
            : {},
        ),
  );
  await act(async () => changed('priority-fixture'));
  fireEvent.click(screen.getByRole('button', { name: /^Commit$/ }));
  await screen.findByText('Committed abcdef1');
  await act(async () => finish({ state: snapshot }));
  expect(screen.getByRole('textbox')).toHaveValue('');
  expect(
    git.mock.calls.filter(([, request]) => request.action === 'commit'),
  ).toHaveLength(1);
});
