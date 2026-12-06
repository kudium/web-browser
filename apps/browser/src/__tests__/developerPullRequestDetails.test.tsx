import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { DeveloperPullRequestDetails } from '../components/UI/DeveloperPullRequestDetails';
import type {
  ProjectGitRequest,
  ProjectGitResult,
  ProjectPullRequestDetail,
} from '../browser/projectGit';
const request = jest.fn<Promise<ProjectGitResult>, [ProjectGitRequest]>();
const pr: ProjectPullRequestDetail = {
  number: 42,
  title: 'Fix AI changes',
  url: 'https://github.com/team/repo/pull/42',
  draft: false,
  checks: 'failed',
  review: 'CHANGES_REQUESTED',
  head: 'a'.repeat(40),
  state: 'OPEN',
  author: 'dev',
  updatedAt: '',
  headBranch: 'feature',
  baseBranch: 'main',
  body: '<script>window.bad = true</script>\nA small fix',
  bodyTruncated: false,
  mergeState: 'BLOCKED',
  checksTruncated: false,
  checksList: [
    {
      id: 'job-456',
      name: 'Build',
      state: 'failed',
      result: 'FAILURE',
      logsAvailable: true,
    },
    {
      id: 'check-1',
      name: 'Third party',
      state: 'failed',
      result: 'ERROR',
      logsAvailable: false,
    },
    {
      id: 'job-789',
      name: 'Tests',
      state: 'failed',
      result: 'FAILURE',
      logsAvailable: true,
    },
  ],
};
const view = (active = true) => (
  <Theme>
    <DeveloperPullRequestDetails
      pr={pr}
      repository=""
      active={active}
      request={request}
      onBack={() => {}}
    />
  </Theme>
);
beforeEach(() => {
  request.mockReset();
  request.mockImplementation(async (input) =>
    input.action === 'pull-request-detail'
      ? { pullRequestDetail: pr }
      : input.action === 'pull-check-log'
        ? {
            checkLog: {
              failedSteps: ['Build'],
              text: 'Expected true, received false\n<script>bad()</script>',
            },
          }
        : {},
  );
});
it('shows a compact overview and loads plain-text failed-step logs only on demand', async () => {
  render(view());
  const build = await screen.findByRole('button', { name: /Build: failure/ });
  expect(screen.getByText('Changes requested')).toBeInTheDocument();
  expect(screen.getByText('Merge blocked')).toBeInTheDocument();
  expect(
    screen.getByText(/window.bad = true/).querySelector('script'),
  ).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
  fireEvent.click(build);
  expect(
    await screen.findByLabelText('Build failed-step logs'),
  ).toHaveTextContent('Expected true, received false');
  expect(
    screen.getByLabelText('Build failed-step logs').querySelector('script'),
  ).toBeNull();
  expect(request).toHaveBeenCalledWith({
    action: 'pull-check-log',
    repository: '',
    number: 42,
    head: pr.head,
    checkId: 'job-456',
  });
  fireEvent.click(build);
  expect(screen.queryByLabelText('Build failed-step logs')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Third party: error/ }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({
      action: 'open-repository-link',
      repository: '',
      number: 42,
      target: 'checks',
    }),
  );
});
it('ignores logs from an earlier selection and when the panel becomes hidden', async () => {
  const rendered = render(view());
  await screen.findByRole('button', { name: /Build: failure/ });
  const pending = new Map<string, (result: ProjectGitResult) => void>();
  request.mockImplementation((input) =>
    input.action === 'pull-check-log'
      ? new Promise((resolve) => pending.set(input.checkId, resolve))
      : Promise.resolve({ pullRequestDetail: pr }),
  );
  fireEvent.click(screen.getByRole('button', { name: /Build: failure/ }));
  expect(screen.getByText('Loading failed-step logs…')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Tests: failure/ }));
  await act(async () =>
    pending.get('job-456')!({
      checkLog: { failedSteps: ['Build'], text: 'Stale build' },
    }),
  );
  expect(screen.queryByText('Stale build')).toBeNull();
  rendered.rerender(view(false));
  await act(async () =>
    pending.get('job-789')!({
      checkLog: { failedSteps: ['Tests'], text: 'Hidden response' },
    }),
  );
  expect(screen.queryByText('Hidden response')).toBeNull();
});
it('offers hosted checks when logs are unavailable and invalidates old logs on refresh', async () => {
  render(view());
  const build = await screen.findByRole('button', { name: /Build: failure/ });
  request.mockImplementation(async (input) =>
    input.action === 'pull-request-detail'
      ? { pullRequestDetail: pr }
      : input.action === 'pull-check-log'
        ? { notice: 'Logs have expired.' }
        : {},
  );
  fireEvent.click(build);
  expect(await screen.findByText('Logs have expired.')).toBeInTheDocument();
  fireEvent.click(
    screen.getByRole('button', { name: 'Open checks on GitHub' }),
  );
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({
      action: 'open-repository-link',
      repository: '',
      target: 'checks',
      number: 42,
    }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Refresh PR details' }));
  expect(screen.queryByText('Logs have expired.')).toBeNull();
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({
      action: 'pull-request-detail',
      repository: '',
      number: 42,
      refresh: true,
    }),
  );
});
it('keeps the PR title and hosted link available when detail loading fails', async () => {
  request.mockResolvedValue({ notice: 'Could not load PR details.' });
  render(view());
  expect(
    await screen.findByText('Could not load PR details.'),
  ).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: pr.title })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'View PR' }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({
      action: 'open-repository-link',
      repository: '',
      target: 'pull',
      number: 42,
    }),
  );
});
