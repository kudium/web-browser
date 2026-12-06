import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { DeveloperPullRequests } from '../components/UI/DeveloperPullRequests';
import type {
  ProjectGitRequest,
  ProjectGitResult,
} from '../browser/projectGit';
const git = jest.fn<Promise<ProjectGitResult>, [string, ProjectGitRequest]>();
const info = {
  branch: 'main',
  version: 'a'.repeat(64),
  pullsUrl: 'https://github.com/team/repo/pulls',
};
const pr = {
  number: 42,
  title: 'Review AI changes',
  url: 'https://github.com/team/repo/pull/42',
  draft: false,
  checks: 'passing' as const,
  review: 'APPROVED',
  head: 'a'.repeat(40),
  state: 'OPEN' as const,
  author: 'dev',
  updatedAt: '2026-12-05T10:00:00Z',
  headBranch: 'feature/review',
  baseBranch: 'main',
};
const view = (active = true) => (
  <Theme>
    <DeveloperPullRequests sourceId="one" active={active} />
  </Theme>
);
beforeEach(() => {
  git.mockReset();
  git.mockImplementation(async (_id, input) =>
    input.action === 'repositories'
      ? { repositories: [{ path: '', name: 'Project' }] }
      : input.action === 'pull-requests'
        ? { repositoryInfo: info, pullRequests: [pr] }
        : {},
  );
  Object.assign(window, { electron: { siteDeveloper: { git } } });
});
it('opens PR details in the tab and preserves the list when navigating back', async () => {
  render(view());
  const row = await screen.findByRole('button', { name: /Review AI changes/ });
  expect(row).toHaveTextContent('Checks passing');
  const browserAction = screen.getByRole('button', {
    name: 'Open PR #42 in browser',
  });
  fireEvent.click(browserAction);
  await waitFor(() => expect(browserAction).toBeEnabled());
  expect(git).toHaveBeenCalledWith('one', {
    action: 'open-repository-link',
    repository: '',
    target: 'pull',
    number: 42,
  });
  expect(
    git.mock.calls.some(([, input]) => input.action === 'pull-request-detail'),
  ).toBe(false);
  fireEvent.click(row);
  await waitFor(() =>
    expect(git).toHaveBeenCalledWith('one', {
      action: 'pull-request-detail',
      repository: '',
      number: 42,
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'View PR' }));
  await waitFor(() =>
    expect(git).toHaveBeenCalledWith('one', {
      action: 'open-repository-link',
      repository: '',
      target: 'pull',
      number: 42,
    }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Back to pull requests' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Closed' }));
  await waitFor(() =>
    expect(git).toHaveBeenCalledWith('one', {
      action: 'pull-requests',
      repository: '',
      state: 'closed',
    }),
  );
  await screen.findByRole('button', { name: /Review AI changes/ });
  fireEvent.change(
    screen.getByRole('textbox', { name: 'Search pull requests' }),
    { target: { value: 'missing' } },
  );
  expect(
    screen.queryByRole('button', { name: /Review AI changes/ }),
  ).toBeNull();
  expect(screen.getByText('No matching pull requests')).toBeInTheDocument();
});
it('retains list and search while hidden and ignores a stale refresh', async () => {
  const rendered = render(view());
  await screen.findByRole('button', { name: /Review AI changes/ });
  fireEvent.change(
    screen.getByRole('textbox', { name: 'Search pull requests' }),
    { target: { value: 'review' } },
  );
  let finish!: (result: ProjectGitResult) => void;
  git.mockImplementation((_id, input) =>
    input.action === 'pull-requests'
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Promise.resolve({ repositories: [{ path: '', name: 'Project' }] }),
  );
  fireEvent.click(
    screen.getByRole('button', { name: 'Refresh pull requests' }),
  );
  expect(screen.getByText('Loading pull requests…')).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: /Review AI changes/ }),
  ).toBeInTheDocument();
  rendered.rerender(view(false));
  await act(async () =>
    finish({
      pullRequests: [{ ...pr, title: 'Stale response' }],
      repositoryInfo: info,
    }),
  );
  expect(screen.queryByRole('button', { name: /Stale response/ })).toBeNull();
  expect(
    screen.getByRole('button', { name: /Review AI changes/ }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('textbox', { name: 'Search pull requests' }),
  ).toHaveValue('review');
});
it('keeps a repository link available when the provider list cannot load', async () => {
  git.mockImplementation(async (_id, input) =>
    input.action === 'repositories'
      ? { repositories: [{ path: '', name: 'Project' }] }
      : { repositoryInfo: info, notice: 'Could not load pull requests.' },
  );
  render(view());
  expect(
    await screen.findByText('Could not load pull requests.'),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Open pull requests' }));
  await waitFor(() =>
    expect(git).toHaveBeenCalledWith('one', {
      action: 'open-repository-link',
      repository: '',
      target: 'pulls',
    }),
  );
});
