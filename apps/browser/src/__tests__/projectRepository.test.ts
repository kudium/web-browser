/** @jest-environment node */
import {
  repositoryLinks,
  pullRequestSummary,
  githubPullRequest,
  githubPullRequests,
} from '../main/projectRepository';
import { execFile } from 'child_process';
jest.mock('child_process', () => ({
  ...jest.requireActual('child_process'),
  execFile: jest.fn(),
}));
const spawn = execFile as unknown as jest.Mock;
const url = 'https://github.com/team/repo';
const pr = {
  number: 42,
  title: 'Review changes',
  url: `${url}/pull/42`,
  headRefOid: 'a'.repeat(40),
  isDraft: false,
  reviewDecision: 'REVIEW_REQUIRED',
};
it('normalizes known repository hosts without exporting remote credentials', () => {
  expect(repositoryLinks('git@github.com:team/repo.git').pullsUrl).toBe(
    `${url}/pulls`,
  );
  expect(
    repositoryLinks('https://user:secret@github.com/team/repo.git').url,
  ).toBe(url);
  expect(
    repositoryLinks('ssh://git@gitlab.com/team/sub/repo.git').branchesUrl,
  ).toBe('https://gitlab.com/team/sub/repo/-/branches');
  expect(repositoryLinks('https://github.com.evil.invalid/team/repo')).toEqual(
    {},
  );
  expect(repositoryLinks('file:///private/repo')).toEqual({});
});
it.each([
  [[{ conclusion: 'SUCCESS', status: 'COMPLETED' }], 'passing'],
  [[{ state: 'SUCCESS' }, { conclusion: 'SKIPPED' }], 'passing'],
  [[{ status: 'IN_PROGRESS' }], 'pending'],
  [[{ state: 'FAILURE' }, { state: 'PENDING' }], 'failed'],
  [[{ conclusion: 'UNKNOWN' }], 'pending'],
  [[], 'none'],
])(
  'summarizes checks without reporting unknown results as passing',
  (checks, expected) => {
    expect(
      pullRequestSummary([{ ...pr, statusCheckRollup: checks }], url)?.checks,
    ).toBe(expected);
  },
);
it('rejects provider URLs that do not belong to the selected repository', () => {
  expect(() =>
    pullRequestSummary([{ ...pr, url: 'https://evil.invalid/pr' }], url),
  ).toThrow('Invalid');
});
it('bounds and coalesces status reads and does not expose authentication failures', async () => {
  spawn.mockImplementation((_bin, _args, _options, done) =>
    done(null, JSON.stringify([{ ...pr, statusCheckRollup: [] }])),
  );
  const info = { branch: 'feature/test', version: 'a'.repeat(64), url };
  const check = jest.fn();
  await Promise.all([
    githubPullRequest('/fixture', info, 'head', {}, check),
    githubPullRequest('/fixture', info, 'head', {}, check),
  ]);
  expect(spawn).toHaveBeenCalledTimes(1);
  expect(spawn.mock.calls[0][2]).toMatchObject({
    timeout: 15000,
    maxBuffer: 256 * 1024,
    env: { GH_PROMPT_DISABLED: '1', GH_HOST: 'github.com' },
  });
  spawn.mockImplementation((_bin, _args, _options, done) =>
    done(new Error('secret-auth-error')),
  );
  const failure = await githubPullRequest(
    '/fixture',
    info,
    'head',
    {},
    check,
    true,
  );
  expect(JSON.stringify(failure)).not.toContain('secret-auth-error');
  expect(failure).toHaveProperty('statusNotice');
  expect(check).toHaveBeenCalled();
});

it('loads bounded PR lists with closed/merged states and coalesces repeated reads', async () => {
  spawn.mockClear();
  spawn.mockImplementation((_bin, _args, _options, done) =>
    done(
      null,
      JSON.stringify([
        {
          ...pr,
          state: 'MERGED',
          author: { login: 'dev' },
          headRefName: 'feature',
          baseRefName: 'main',
          updatedAt: '2026-12-05T10:00:00Z',
          statusCheckRollup: [],
        },
      ]),
    ),
  );
  const info = { branch: 'main', version: 'a'.repeat(64), url };
  const results = await Promise.all([
    githubPullRequests('/list-fixture', info, 'closed', {}, () => {}),
    githubPullRequests('/list-fixture', info, 'closed', {}, () => {}),
  ]);
  expect(spawn).toHaveBeenCalledTimes(1);
  expect(spawn.mock.calls[0][1]).toEqual(
    expect.arrayContaining(['--limit', '50', '--state', 'closed']),
  );
  expect(results[0].pullRequests?.[0]).toMatchObject({
    number: 42,
    state: 'MERGED',
    author: 'dev',
    headBranch: 'feature',
  });
});
