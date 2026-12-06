/** @jest-environment node */
import { execFile } from 'child_process';
import {
  githubPullRequestDetail,
  githubPullCheckLog,
  pullRequestDetail,
} from '../main/projectRepository';
jest.mock('child_process', () => ({
  ...jest.requireActual('child_process'),
  execFile: jest.fn(),
}));
const spawn = execFile as unknown as jest.Mock;
const url = 'https://github.com/team/repo';
const head = 'a'.repeat(40);
const info = { branch: 'main', version: 'a'.repeat(64), url };
const record = {
  number: 42,
  title: 'Fix AI changes',
  url: `${url}/pull/42`,
  headRefOid: head,
  state: 'OPEN',
  author: { login: 'dev' },
  headRefName: 'feature',
  baseRefName: 'main',
  body: 'A small fix',
  reviewDecision: 'CHANGES_REQUESTED',
  mergeStateStatus: 'BLOCKED',
  statusCheckRollup: [
    {
      name: 'Build',
      status: 'COMPLETED',
      conclusion: 'FAILURE',
      detailsUrl: `${url}/actions/runs/123/job/456`,
    },
  ],
};
const job = {
  id: 456,
  run_id: 123,
  html_url: `${url}/actions/runs/123/job/456`,
  head_sha: head,
  run_attempt: 2,
  steps: [
    { name: 'Install', conclusion: 'SUCCESS' },
    { name: 'Build', conclusion: 'FAILURE' },
  ],
};
beforeEach(() => spawn.mockReset());
it('loads and coalesces bounded details with explicit check and review states', async () => {
  spawn.mockImplementation((_bin, _args, _options, done) =>
    done(null, JSON.stringify(record)),
  );
  const check = jest.fn();
  const results = await Promise.all([
    githubPullRequestDetail('/detail', info, 42, {}, check),
    githubPullRequestDetail('/detail', info, 42, {}, check),
  ]);
  expect(spawn).toHaveBeenCalledTimes(1);
  expect(spawn.mock.calls[0][1]).toEqual(
    expect.arrayContaining(['pr', 'view', '42', '--repo', 'team/repo']),
  );
  expect(spawn.mock.calls[0][2]).toMatchObject({
    timeout: 15000,
    maxBuffer: 256 * 1024,
    env: { GH_PROMPT_DISABLED: '1', GH_HOST: 'github.com' },
  });
  expect(results[0].pullRequestDetail).toMatchObject({
    body: 'A small fix',
    review: 'CHANGES_REQUESTED',
    mergeState: 'BLOCKED',
    checksList: [{ id: 'job-456', state: 'failed', logsAvailable: true }],
  });
  expect(check).toHaveBeenCalledTimes(4);
});
it('bounds descriptions and checks and rejects another PR or untrusted log targets', () => {
  const detail = pullRequestDetail(
    {
      ...record,
      body: 'x'.repeat(40000),
      statusCheckRollup: Array.from({ length: 205 }, () => ({
        name: 'Third party',
        conclusion: 'FAILURE',
        detailsUrl: 'https://github.com/other/repo/actions/runs/123/job/456',
      })),
    },
    url,
    42,
  );
  expect(detail.body.length).toBe(32768);
  expect(detail.bodyTruncated).toBe(true);
  expect(detail.checksList).toHaveLength(200);
  expect(detail.checksTruncated).toBe(true);
  expect(detail.checksList.every((item) => !item.logsAvailable)).toBe(true);
  expect(() => pullRequestDetail(record, url, 43)).toThrow('Invalid');
  expect(
    pullRequestDetail(
      { ...record, statusCheckRollup: [{ state: 'UNKNOWN' }] },
      url,
      42,
    ).checksList[0].state,
  ).toBe('pending');
});
it('loads only failed-step output after checking PR and job ownership', async () => {
  spawn.mockImplementation((_bin, args, _options, done) =>
    done(
      null,
      args[0] === 'pr'
        ? JSON.stringify(record)
        : args[0] === 'api'
          ? JSON.stringify(job)
          : '\u001b[31mBuild failed\u001b[0m\nexpected true\nghp_fakeToken123',
    ),
  );
  const result = await githubPullCheckLog(
    '/log',
    info,
    42,
    head,
    'job-456',
    {},
    () => {},
  );
  expect(spawn.mock.calls.map((call) => call[1][0])).toEqual([
    'pr',
    'api',
    'run',
  ]);
  expect(spawn.mock.calls[2][1]).toEqual([
    'run',
    'view',
    '--repo',
    'team/repo',
    '--job',
    '456',
    '--attempt',
    '2',
    '--log-failed',
  ]);
  expect(result.checkLog).toEqual({
    failedSteps: ['Build'],
    text: 'Build failed\nexpected true\n[redacted]',
  });
  await githubPullCheckLog('/log', info, 42, head, 'job-456', {}, () => {});
  expect(spawn).toHaveBeenCalledTimes(4); // Current PR is revalidated even for cached logs.
});
it('refuses stale PR heads and jobs from another commit before loading logs', async () => {
  spawn.mockImplementation((_bin, args, _options, done) =>
    done(
      null,
      args[0] === 'pr'
        ? JSON.stringify(record)
        : JSON.stringify({ ...job, head_sha: 'b'.repeat(40) }),
    ),
  );
  expect(
    await githubPullCheckLog(
      '/stale-head',
      info,
      42,
      'b'.repeat(40),
      'job-456',
      {},
      () => {},
    ),
  ).toHaveProperty('notice');
  expect(spawn).toHaveBeenCalledTimes(1);
  expect(
    await githubPullCheckLog(
      '/stale-job',
      info,
      42,
      head,
      'job-456',
      {},
      () => {},
    ),
  ).toHaveProperty('notice');
  expect(spawn.mock.calls.some((call) => call[1][0] === 'run')).toBe(false);
});
it('does not load foreign jobs or expose authentication and oversized-log errors', async () => {
  spawn.mockImplementation((_bin, args, _options, done) =>
    args[0] === 'pr'
      ? done(null, JSON.stringify(record))
      : args[0] === 'api'
        ? done(
            null,
            JSON.stringify({
              ...job,
              html_url:
                'https://github.com/other/repo/actions/runs/123/job/456',
            }),
          )
        : done(new Error('secret token')),
  );
  expect(
    await githubPullCheckLog(
      '/foreign-job',
      info,
      42,
      head,
      'job-456',
      {},
      () => {},
    ),
  ).toHaveProperty('notice');
  expect(spawn.mock.calls.some((call) => call[1][0] === 'run')).toBe(false);
  spawn.mockImplementation((_bin, args, _options, done) =>
    args[0] === 'pr'
      ? done(null, JSON.stringify(record))
      : args[0] === 'api'
        ? done(null, JSON.stringify(job))
        : done(new Error('secret auth maxBuffer')),
  );
  const result = await githubPullCheckLog(
    '/oversize',
    info,
    42,
    head,
    'job-456',
    {},
    () => {},
  );
  expect(JSON.stringify(result)).not.toContain('secret auth');
  expect(result).toHaveProperty('notice');
});
it('rechecks project access before returning provider content', async () => {
  spawn.mockImplementation((_bin, _args, _options, done) =>
    done(null, JSON.stringify(record)),
  );
  let calls = 0;
  await expect(
    githubPullRequestDetail('/locked', info, 42, {}, () => {
      if (++calls > 1) throw new Error('Access revoked');
    }),
  ).rejects.toThrow('Access revoked');
});
