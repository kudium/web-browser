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
import type { DeveloperMenuItem } from '../components/UI/developerContextMenu';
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
    onAction,
  }: {
    state: ProjectGitState;
    onAction: (
      action: string,
      side: 'staged',
      files: ProjectGitState['staged'],
    ) => void;
    onSelect: (file: unknown) => void;
  }) => (
    <>
      <button type="button" onClick={() => onSelect(state.staged[0])}>
        Select staged file
      </button>
      <button
        type="button"
        onClick={() => onAction('source', 'staged', state.staged)}
      >
        Jump to source
      </button>
      <button
        type="button"
        onClick={() => onAction('reveal', 'staged', state.staged)}
      >
        Reveal file
      </button>
    </>
  ),
}));
jest.mock('../components/UI/DeveloperGitDiff', () => ({
  __esModule: true,
  default: ({ text, actions = [] }: { text: string; actions?: DeveloperMenuItem[] }) => <><pre>{text}</pre>{actions.map((action) => <button key={action.label} type="button" disabled={action.disabled} onClick={() => action.run?.()}>{action.label}</button>)}</>,
}));
jest.mock('../components/UI/DeveloperFiles', () => ({ DeveloperFiles: () => <div role="region" aria-label="Working editor"/> }));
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
it('routes preview file actions through the existing editor and versioned Git mutation', async () => {
  git.mockImplementation(async (_id, request) => request.action === 'status' ? {state:snapshot} : request.action === 'diff' ? {diff:'fixture patch'} : {state:snapshot});
  render(<Theme><DeveloperGit sourceId="preview-actions" projectPath="/fixture" active/></Theme>);
  await screen.findByText('main');
  fireEvent.click(screen.getByRole('button',{name:'Select staged file'}));
  await screen.findByText('fixture patch');
  fireEvent.click(screen.getByRole('button',{name:'Unstage file'}));
  await waitFor(() => expect(git).toHaveBeenCalledWith('preview-actions',expect.objectContaining({action:'unstage',paths:['a.ts'],version:snapshot.version})));
  fireEvent.click(screen.getByRole('button',{name:'Open in editor'}));
  expect(await screen.findByRole('region',{name:'Working editor'})).toBeInTheDocument();
});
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
        git: async (id: string, request: ProjectGitRequest) => {
          const result = await git(id, request);
          return request.action === 'repositories'
            ? { repositories: [{ path: '', name: 'fixture' }], ...result }
            : result;
        },
        onGitChanged: jest.fn((listener: typeof changed) => {
          changed = listener;
          return off;
        }),
      },
    },
  });
});
it('keeps initial background discovery in the existing loading state without a banner', async () => {
  let reads=0;
  git.mockImplementation(async(_id,request)=>request.action==='status'?++reads===1?{partial:true}:{state:snapshot}:{});
  render(<Theme><DeveloperGit sourceId="quiet-discovery" projectPath="/fixture" active/></Theme>);
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,0));});
  expect(screen.getByText('Loading changes…')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.queryByText('Git unavailable')).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Retry'})).not.toBeInTheDocument();
  act(()=>changed('quiet-discovery'));
  await screen.findByText('main');
  expect(screen.queryByText('Loading changes…')).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('clears an obsolete discovery notice when a background status update succeeds', async () => {
  const notice='Repository discovery is still in progress.';
  let reads=0;
  git.mockImplementation(async(_id,request)=>request.action==='status'?{state:snapshot,...++reads===1?{notice}:{}}:{});
  render(<Theme><DeveloperGit sourceId="clear-discovery" projectPath="/fixture" active/></Theme>);
  await screen.findByText(notice);
  act(()=>changed('clear-discovery'));
  await waitFor(()=>expect(screen.queryByText(notice)).not.toBeInTheDocument());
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
it('keeps the selected diff mounted while its refreshed version is loading', async () => {
  let newer = false;
  let complete!: (result: any) => void;
  git.mockImplementation(async (_id, request) => {
    if (request.action === 'status')
      return {
        state: newer ? { ...snapshot, version: 'b'.repeat(64) } : snapshot,
      };
    if (request.action === 'diff')
      return newer
        ? new Promise((resolve) => {
            complete = resolve;
          })
        : { diff: 'reviewed diff' };
    return {};
  });
  render(
    <Theme>
      <DeveloperGit sourceId="retained-diff" projectPath="/fixture" active />
    </Theme>,
  );
  await screen.findByText('main');
  fireEvent.click(screen.getByRole('button', { name: 'Select staged file' }));
  const original = await screen.findByText('reviewed diff');
  newer = true;
  await act(async () => changed('retained-diff'));
  await waitFor(() => expect(complete).toBeDefined());
  expect(screen.getByText('reviewed diff')).toBe(original);
  await act(async () => complete({ diff: 'new diff' }));
  await screen.findByText('new diff');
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

it('uses one shared commit message and no repository picker for grouped repositories', async () => {
  const grouped = {
    ...snapshot,
    branch: 'Git',
    head: undefined,
    repositories: [
      { path: 'frontend', name: 'frontend' },
      { path: 'backend', name: 'backend' },
    ],
    staged: [
      {
        path: 'frontend/a.ts',
        repository: 'frontend',
        side: 'staged',
        status: 'M',
      },
      {
        path: 'backend/a.ts',
        repository: 'backend',
        side: 'staged',
        status: 'M',
      },
    ],
  };
  git.mockResolvedValue({ state: grouped });
  render(
    <Theme>
      <DeveloperGit sourceId="grouped" projectPath="/fixture" active />
    </Theme>,
  );
  const input = await screen.findByRole('textbox', { name: 'Commit message' });
  expect(
    screen.getAllByRole('textbox', { name: 'Commit message' }),
  ).toHaveLength(1);
  expect(screen.queryByLabelText('Git repository')).not.toBeInTheDocument();
  expect(
    screen.getByLabelText('0 added, 2 modified, 0 removed files'),
  ).toBeInTheDocument();
  fireEvent.change(input, { target: { value: 'feat: update both apps' } });
  fireEvent.click(screen.getByRole('button', { name: /^Commit$/ }));
  await waitFor(() =>
    expect(git).toHaveBeenCalledWith(
      'grouped',
      expect.objectContaining({
        action: 'commit',
        message: 'feat: update both apps',
        version: snapshot.version,
      }),
    ),
  );
  expect(
    git.mock.calls.find(([, request]) => request.action === 'commit')[1]
      .repository,
  ).toBeUndefined();
});
it('ignores delayed workspace status when the linked project changes', async () => {
  let resolveStatus: (result: unknown) => void = () => {};
  git.mockImplementation(async (id, request) =>
    request.action === 'status'
      ? id === 'old'
        ? new Promise((resolve) => {
            resolveStatus = resolve;
          })
        : { state: { ...snapshot, branch: 'new-workspace' } }
      : {},
  );
  const view = render(
    <Theme>
      <DeveloperGit sourceId="old" projectPath="/old" active />
    </Theme>,
  );
  view.rerender(
    <Theme>
      <DeveloperGit sourceId="new" projectPath="/new" active />
    </Theme>,
  );
  await screen.findByText('new-workspace');
  await act(async () =>
    resolveStatus({ state: { ...snapshot, branch: 'old-workspace' } }),
  );
  expect(screen.queryByText('old-workspace')).not.toBeInTheDocument();
});
it('opens and reveals grouped files using their full linked-folder path', async () => {
  git.mockResolvedValue({
    state: {
      ...snapshot,
      staged: [
        {
          path: 'apps/frontend/a.ts',
          repository: 'apps/frontend',
          side: 'staged',
          status: 'M',
        },
      ],
    },
  });
  const files = jest.fn().mockResolvedValue({});
  window.electron.siteDeveloper.files = files;
  const source = jest.fn();
  render(
    <Theme>
      <DeveloperGit
        sourceId="grouped-source"
        projectPath="/fixture"
        active
        onSource={source}
      />
    </Theme>,
  );
  fireEvent.click(await screen.findByText('Jump to source'));
  expect(source).toHaveBeenCalledWith('apps/frontend/a.ts');
  fireEvent.click(screen.getByText('Reveal file'));
  await waitFor(() =>
    expect(files).toHaveBeenCalledWith('grouped-source', {
      action: 'reveal',
      path: 'apps/frontend/a.ts',
    }),
  );
});

it('shows progressive changes before the status request finishes and ignores updates after hiding', async () => {
  let progress: (id: string, result: any) => void = () => {};
  const unsubscribe = jest.fn();
  window.electron.siteDeveloper.onGitProgress = (listener) => {
    progress = listener;
    return unsubscribe;
  };
  let finish: (value: any) => void = () => {};
  git.mockImplementation(async (_id, request) =>
    request.action === 'status'
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : { diff: 'partial diff' },
  );
  const view = render(
    <Theme>
      <DeveloperGit sourceId="progress" projectPath="/project" active />
    </Theme>,
  );
  await waitFor(() =>
    expect(git).toHaveBeenCalledWith('progress', { action: 'status' }),
  );
  expect(screen.getByRole('status')).toHaveTextContent('Loading changes…');
  expect(screen.getByRole('status').querySelector('.loading-spinner')).not.toBeNull();
  act(() => progress('progress', { state: snapshot, partial: true }));
  expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  expect(screen.getByRole('status').closest('.developer-git-footer')).not.toBeNull();
  expect(screen.getByRole('status').querySelector('.loading-spinner')).not.toBeNull();
  expect(
    screen.getByRole('button', { name: 'Select staged file' }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Select staged file' }));
  expect(await screen.findByText('partial diff')).toBeInTheDocument();
  view.rerender(
    <Theme>
      <DeveloperGit sourceId="progress" projectPath="/project" active={false} />
    </Theme>,
  );
  expect(unsubscribe).toHaveBeenCalled();
  act(() =>
    progress('progress', {
      state: { ...snapshot, branch: 'stale' },
      partial: true,
    }),
  );
  expect(screen.queryByText('stale')).toBeNull();
  await act(async () => finish({ state: snapshot }));
});

it('clears the loading status on completion or failure and retains the list and draft during refresh', async () => {
  let finish: (result: any) => void = () => {};
  let fail: (reason: Error) => void = () => {};
  git.mockImplementation(async (_id, request) => request.action === 'status'
    ? new Promise((resolve, reject) => { finish = resolve; fail = reject; })
    : {});
  render(<Theme><DeveloperGit sourceId="loading-status" projectPath="/fixture" active /></Theme>);
  expect(await screen.findByRole('status')).toHaveTextContent('Loading changes…');
  await act(async () => finish({state:snapshot}));
  expect(screen.queryByRole('status')).toBeNull();
  fireEvent.change(screen.getByRole('textbox',{name:'Commit message'}),{target:{value:'Keep this draft'}});
  fireEvent.click(screen.getByRole('button',{name:'Refresh Git'}));
  expect(screen.getByRole('status')).toHaveTextContent('Loading…');
  expect(screen.getByRole('status').querySelector('.loading-spinner')).not.toBeNull();
  expect(screen.getByRole('button',{name:'Select staged file'})).toBeInTheDocument();
  expect(screen.getByRole('textbox',{name:'Commit message'})).toHaveValue('Keep this draft');
  expect(screen.queryByRole('button',{name:'Stop Git operation'})).toBeNull();
  await act(async () => fail(new Error('Could not load Git changes')));
  expect(screen.queryByRole('status')).toBeNull();
  expect(screen.getByRole('alert')).toHaveTextContent('Could not load Git changes');
  expect(screen.getByRole('textbox',{name:'Commit message'})).toHaveValue('Keep this draft');
});

it('keeps commit failures visible across background refreshes and preserves the draft for retry', async () => {
  git.mockImplementation(async (_id, request) => request.action === 'status' ? {state:snapshot} : request.action === 'commit' ? Promise.reject(new Error('pre-commit: npm command not found')) : {});
  const view = render(<Theme><DeveloperGit sourceId="commit-error" projectPath="/fixture" active /></Theme>);
  await screen.findByText('main');
  fireEvent.change(screen.getByRole('textbox',{name:'Commit message'}), {target:{value:'fix: preserve error'}});
  fireEvent.click(screen.getByRole('button',{name:/^Commit$/}));
  expect(await screen.findByRole('alert')).toHaveTextContent('pre-commit: npm command not found');
  await waitFor(() => expect(git.mock.calls.filter(([,request])=>request.action==='status').length).toBeGreaterThan(1));
  await act(async () => changed('commit-error'));
  expect(screen.getByRole('alert')).toHaveTextContent('pre-commit: npm command not found');
  expect(screen.getByRole('textbox',{name:'Commit message'})).toHaveValue('fix: preserve error');
  view.rerender(<Theme><DeveloperGit sourceId="commit-error" projectPath="/fixture" active={false} /></Theme>);
  view.rerender(<Theme><DeveloperGit sourceId="commit-error" projectPath="/fixture" active /></Theme>);
  await act(async () => changed('commit-error'));
  expect(screen.getByRole('alert')).toHaveTextContent('pre-commit: npm command not found');
  fireEvent.click(screen.getByRole('button',{name:'Dismiss Git error'}));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('keeps a push failure visible after a successful commit and refresh without asking for a second commit', async () => {
  const committed = {...snapshot,staged:[],ahead:1};
  git.mockImplementation(async (_id, request) => request.action === 'status' ? {state:committed} : request.action === 'commit' ? {commit:'abcdef123',pushError:'pre-push lint failed',state:committed} : {});
  // Initial review still includes the staged changes.
  git.mockImplementationOnce(async () => ({state:snapshot}));
  render(<Theme><DeveloperGit sourceId="push-error" projectPath="/fixture" active /></Theme>);
  await screen.findByText('main');
  fireEvent.change(screen.getByRole('textbox',{name:'Commit message'}), {target:{value:'feat: result'}});
  fireEvent.click(screen.getByRole('button',{name:'Commit and Push'}));
  expect(await screen.findByRole('alert')).toHaveTextContent('Commit saved. Push failed: pre-push lint failed');
  await act(async () => changed('push-error'));
  expect(screen.getByRole('alert')).toHaveTextContent('Commit saved. Push failed: pre-push lint failed');
  expect(screen.getByRole('textbox',{name:'Commit message'})).toHaveValue('');
  expect(screen.getByRole('button',{name:'Push'})).toBeEnabled();
  expect(screen.getByRole('button',{name:/^Commit$/})).toBeDisabled();
});

it('shows the cancellable phase in the footer and keeps a stopped pre-commit draft', async () => {
  let finish: (result: unknown) => void = () => {};
  let phase: (id: string, requestId: string, phase: 'commit' | 'push') => void = () => {};
  Object.assign(window.electron.siteDeveloper,{onGitOperation:jest.fn(callback => {phase=callback;return jest.fn();})});
  git.mockImplementation(async (_id, request) => {
    if(request.action==='status') return {state:snapshot};
    if(request.action==='commit') return new Promise(resolve => {finish=resolve;});
    if(request.action==='stop-operation') {finish({stopped:true,state:snapshot});return {};}
    return {};
  });
  render(<Theme><DeveloperGit sourceId="stop-commit" projectPath="/fixture" active /></Theme>);
  await screen.findByText('main');
  fireEvent.change(screen.getByRole('textbox',{name:'Commit message'}),{target:{value:'fix: retained draft'}});
  fireEvent.click(screen.getByRole('button',{name:/^Commit$/}));
  expect(await screen.findByText('Committing…')).toBeVisible();
  const requestId = git.mock.calls.find(([,request])=>request.action==='commit')[1].requestId;
  act(() => phase('other-project',requestId,'push'));
  expect(screen.getByText('Committing…')).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Stop Git operation'}));
  await screen.findByText('Git operation stopped.');
  expect(git).toHaveBeenCalledWith('stop-commit',{action:'stop-operation',requestId});
  expect(screen.getByRole('textbox',{name:'Commit message'})).toHaveValue('fix: retained draft');
  expect(screen.queryByRole('button',{name:'Stop Git operation'})).toBeNull();
});

it('shows Pushing and preserves a saved commit when the push is stopped', async () => {
  let finish: (result: unknown) => void = () => {};
  let phase: (id: string, requestId: string, phase: 'commit' | 'push') => void = () => {};
  Object.assign(window.electron.siteDeveloper,{onGitOperation:jest.fn(callback => {phase=callback;return jest.fn();})});
  git.mockImplementation(async (_id,request) => request.action==='status'?{state:snapshot}:request.action==='commit'?new Promise(resolve => {finish=resolve;}):{});
  render(<Theme><DeveloperGit sourceId="stop-push" projectPath="/fixture" active /></Theme>);
  await screen.findByText('main');
  fireEvent.change(screen.getByRole('textbox',{name:'Commit message'}),{target:{value:'feat: committed'}});
  fireEvent.click(screen.getByRole('button',{name:'Commit and Push'}));
  const requestId = git.mock.calls.find(([,request])=>request.action==='commit')[1].requestId;
  act(() => phase('stop-push',requestId,'push'));
  expect(screen.getByText('Pushing…')).toBeVisible();
  await act(async () => finish({commit:'abcdef123',stopped:true,state:{...snapshot,staged:[],ahead:1}}));
  await screen.findByText('Commit saved. Git operation stopped.');
  expect(screen.getByRole('textbox',{name:'Commit message'})).toHaveValue('');
  expect(screen.getByRole('button',{name:'Push'})).toBeEnabled();
});
