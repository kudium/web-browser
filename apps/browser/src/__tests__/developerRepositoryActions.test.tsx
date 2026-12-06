import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { DeveloperRepositoryActions } from '../components/UI/DeveloperRepositoryActions';
import { browser } from '../browser/client';
import type {
  ProjectGitRequest,
  ProjectGitResult,
  ProjectGitState,
} from '../browser/projectGit';
jest.mock('../browser/client', () => ({ browser: { nativeMenu: jest.fn() } }));
const state: ProjectGitState = {
  branch: 'main',
  head: 'a'.repeat(40),
  version: 'a'.repeat(64),
  ahead: 0,
  behind: 0,
  staged: [],
  unstaged: [],
  outsideStaged: 0,
  conflicts: false,
};
const info = {
  branch: 'main',
  version: state.version,
  url: 'https://github.com/team/repo',
  pullsUrl: 'https://github.com/team/repo/pulls',
  branchesUrl: 'https://github.com/team/repo/branches',
  pullRequest: {
    number: 42,
    title: 'Review changes',
    url: 'https://github.com/team/repo/pull/42',
    head: state.head!,
    draft: false,
    checks: 'passing' as const,
    review: 'APPROVED',
  },
};
const request = jest.fn<Promise<ProjectGitResult>, [ProjectGitRequest]>();
const changed = jest.fn(),
  error = jest.fn(),
  history = jest.fn();
const menu = browser.nativeMenu as jest.Mock;
const view = (active = true, snapshot = state) => (
  <Theme>
    <DeveloperRepositoryActions
      active={active}
      disabled={false}
      state={snapshot}
      requestGit={request}
      onChanged={changed}
      onError={error}
      onHistory={history}
    />
  </Theme>
);
beforeEach(() => {
  jest.clearAllMocks();
  menu.mockResolvedValue(null);
  request.mockImplementation(async (input) =>
    input.action === 'repository-info'
      ? { repositoryInfo: info }
      : input.action === 'branches'
        ? {
            repositoryInfo: info,
            branches: [
              { name: 'main', current: true },
              { name: 'feature/test', current: false },
            ],
          }
        : {},
  );
});
it('opens the current PR using validated repository navigation and keeps menu opening read-only', async () => {
  render(view());
  const pr = await screen.findByRole('button', { name: 'Open PR #42' });
  expect(pr).toHaveAttribute(
    'title',
    expect.stringContaining('Checks passing'),
  );
  fireEvent.click(pr);
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({
      action: 'open-repository-link',
      repository: '',
      target: 'pull',
      number: 42,
    }),
  );
  const count = request.mock.calls.length;
  fireEvent.click(screen.getByRole('button', { name: 'Repository' }));
  await waitFor(() => expect(menu).toHaveBeenCalled());
  expect(request).toHaveBeenCalledTimes(count);
  expect(
    menu.mock.calls[0][0].map((item: { label: string }) => item.label),
  ).toEqual(
    expect.arrayContaining([
      'Pull requests',
      'PR checks',
      'Branches…',
      'History…',
    ]),
  );
});
it('loads branches only on selection and refreshes Git after a successful switch', async () => {
  render(view());
  await screen.findByRole('button', { name: 'Open PR #42' });
  expect(
    request.mock.calls.some(([input]) => input.action === 'branches'),
  ).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Branches' }));
  fireEvent.click(await screen.findByRole('button', { name: 'feature/test' }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({
      action: 'switch-branch',
      repository: '',
      branch: 'feature/test',
      version: state.version,
    }),
  );
  await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
});
it('keeps branch errors visible and ignores a stale result after the context closes', async () => {
  request.mockImplementation(async (input) =>
    input.action === 'repository-info'
      ? { repositoryInfo: info }
      : input.action === 'branches'
        ? {
            repositoryInfo: info,
            branches: [{ name: 'feature/test', current: false }],
          }
        : Promise.reject(new Error('Commit or stash your changes')),
  );
  const rendered = render(view());
  await screen.findByRole('button', { name: 'Open PR #42' });
  fireEvent.click(screen.getByRole('button', { name: 'Branches' }));
  fireEvent.click(await screen.findByRole('button', { name: 'feature/test' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Commit or stash');
  expect(changed).not.toHaveBeenCalled();
  let finish!: (result: ProjectGitResult) => void;
  request.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  rendered.rerender(view(true, { ...state, head: 'b'.repeat(40) }));
  rendered.rerender(view(false));
  await act(async () =>
    finish({
      repositoryInfo: {
        ...info,
        pullRequest: { ...info.pullRequest, number: 99 },
      },
    }),
  );
  expect(screen.queryByRole('button', { name: 'Open PR #99' })).toBeNull();
});
it('falls back to pull request links when provider status is unavailable', async () => {
  request.mockResolvedValue({
    repositoryInfo: {
      ...info,
      pullRequest: undefined,
      statusNotice: 'PR status unavailable',
    },
  });
  render(view());
  const button = await screen.findByRole('button', { name: 'Pull requests' });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  expect(request).toHaveBeenCalledWith({
    action: 'open-repository-link',
    repository: '',
    target: 'pulls',
    number: undefined,
  });
});
