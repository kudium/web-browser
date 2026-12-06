import { execFile } from 'child_process';
import type {
  ProjectRepositoryInfo,
  ProjectPullRequest,
  ProjectPullRequestDetail,
  ProjectPullCheckLog,
} from '../browser/projectGit';

/** Only known HTTPS repository hosts become navigation targets. Credentials never leave main. */
export function repositoryLinks(
  remote: string,
): Pick<ProjectRepositoryInfo, 'url' | 'pullsUrl' | 'branchesUrl'> {
  const ssh =
    /^(?:ssh:\/\/)?git@(github\.com|gitlab\.com|bitbucket\.org)[:/]([^\s?#]+)$/.exec(
      remote.trim(),
    );
  let url: URL;
  try {
    url = new URL(ssh ? `https://${ssh[1]}/${ssh[2]}` : remote.trim());
  } catch {
    return {};
  }
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    !['github.com', 'gitlab.com', 'bitbucket.org'].includes(url.hostname)
  )
    return {};
  const parts = url.pathname
    .replace(/\.git\/?$/, '')
    .split('/')
    .filter(Boolean);
  if (
    parts.length < 2 ||
    (url.hostname !== 'gitlab.com' && parts.length !== 2) ||
    parts.some(
      (part) =>
        !/^[a-zA-Z0-9_.-]+$/.test(part) || part === '.' || part === '..',
    )
  )
    return {};
  const base = `https://${url.hostname}/${parts.join('/')}`;
  return {
    url: base,
    pullsUrl: `${base}/${url.hostname === 'gitlab.com' ? '-/merge_requests' : url.hostname === 'bitbucket.org' ? 'pull-requests' : 'pulls'}`,
    branchesUrl: `${base}/${url.hostname === 'gitlab.com' ? '-/branches' : 'branches'}`,
  };
}

export function pullRequestSummary(
  value: unknown,
  repositoryUrl: string,
): ProjectRepositoryInfo['pullRequest'] {
  if (!Array.isArray(value)) throw new Error('Invalid pull request response.');
  const pr = value[0];
  if (!pr) return undefined;
  if (
    !Number.isSafeInteger(pr.number) ||
    pr.number < 1 ||
    pr.url !== `${repositoryUrl}/pull/${pr.number}` ||
    typeof pr.title !== 'string' ||
    typeof pr.headRefOid !== 'string'
  )
    throw new Error('Invalid pull request response.');
  const checks = Array.isArray(pr.statusCheckRollup)
    ? pr.statusCheckRollup
    : [];
  const failed = checks.some((check: { conclusion?: string; state?: string }) =>
    [
      'FAILURE',
      'ERROR',
      'CANCELLED',
      'TIMED_OUT',
      'ACTION_REQUIRED',
      'STARTUP_FAILURE',
    ].includes(check.conclusion || check.state || ''),
  );
  const pending = checks.some(
    (check: { status?: string; conclusion?: string; state?: string }) =>
      check.state === 'PENDING' ||
      (check.status && check.status !== 'COMPLETED') ||
      !['SUCCESS', 'NEUTRAL', 'SKIPPED'].includes(
        check.conclusion || check.state || '',
      ),
  );
  return {
    number: pr.number,
    title: pr.title.slice(0, 500),
    url: pr.url,
    draft: pr.isDraft === true,
    checks: failed
      ? 'failed'
      : pending
        ? 'pending'
        : checks.length
          ? 'passing'
          : 'none',
    review: ['APPROVED', 'CHANGES_REQUESTED', 'REVIEW_REQUIRED'].includes(
      pr.reviewDecision,
    )
      ? pr.reviewDecision
      : '',
    head: pr.headRefOid,
  };
}
const cache = new Map<
  string,
  {
    time: number;
    work: Promise<Pick<ProjectRepositoryInfo, 'pullRequest' | 'statusNotice'>>;
  }
>();
export async function githubPullRequest(
  root: string,
  info: ProjectRepositoryInfo,
  head: string,
  env: NodeJS.ProcessEnv,
  check: () => void,
  refresh = false,
) {
  check();
  if (!info.url?.startsWith('https://github.com/') || !info.branch) return {};
  const key = `${root}\0${info.url}\0${info.branch}\0${head}`;
  let cached = cache.get(key);
  if (refresh || !cached || Date.now() - cached.time >= 60000) {
    const work = githubRead(
      root,
      [
        'pr',
        'list',
        '--repo',
        info.url!.slice('https://github.com/'.length),
        '--head',
        info.branch,
        '--state',
        'open',
        '--limit',
        '1',
        '--json',
        'number,title,url,isDraft,reviewDecision,statusCheckRollup,headRefOid',
      ],
      env,
    )
      .then((output) => ({
        pullRequest: pullRequestSummary(JSON.parse(output), info.url!),
      }))
      .catch(() => ({
        statusNotice: 'PR status unavailable. Open pull requests to review.',
      }));
    cached = { time: Date.now(), work };
    if (cache.size >= 128) cache.delete(cache.keys().next().value!);
    cache.set(key, cached);
  }
  const result = await cached.work;
  check();
  return result;
}

function githubRead(
  root: string,
  args: string[],
  env: NodeJS.ProcessEnv,
): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      'gh',
      args,
      {
        cwd: root,
        env: { ...env, GH_PROMPT_DISABLED: '1', GH_HOST: 'github.com' },
        timeout: 15000,
        maxBuffer: 256 * 1024,
        encoding: 'utf8',
        windowsHide: true,
      },
      (error, stdout) => (error ? reject(error) : resolve(stdout)),
    );
  });
}
const listCache = new Map<
  string,
  {
    time: number;
    work: Promise<{ pullRequests?: ProjectPullRequest[]; notice?: string }>;
  }
>();
export async function githubPullRequests(
  root: string,
  info: ProjectRepositoryInfo,
  state: 'open' | 'closed' | 'all',
  env: NodeJS.ProcessEnv,
  check: () => void,
  refresh = false,
) {
  check();
  if (!info.url?.startsWith('https://github.com/'))
    return {
      notice:
        'Pull request lists are available for GitHub. Open your repository to review requests.',
    };
  const key = `${root}\0${info.url}\0${state}`;
  let cached = listCache.get(key);
  if (refresh || !cached || Date.now() - cached.time >= 60000) {
    const work = githubRead(
      root,
      [
        'pr',
        'list',
        '--repo',
        info.url.slice('https://github.com/'.length),
        '--state',
        state,
        '--limit',
        '50',
        '--json',
        'number,title,url,isDraft,reviewDecision,statusCheckRollup,headRefOid,state,author,updatedAt,headRefName,baseRefName',
      ],
      env,
    )
      .then((output) => {
        const records: unknown = JSON.parse(output);
        if (!Array.isArray(records))
          throw new Error('Invalid pull request list.');
        const pullRequests = records.slice(0, 50).map((record) => {
          const summary = pullRequestSummary([record], info.url!);
          if (!summary || !['OPEN', 'CLOSED', 'MERGED'].includes(record.state))
            throw new Error('Invalid pull request list.');
          return {
            ...summary,
            state: record.state as ProjectPullRequest['state'],
            author: String(record.author?.login || '').slice(0, 100),
            updatedAt:
              typeof record.updatedAt === 'string' &&
              Number.isFinite(Date.parse(record.updatedAt))
                ? record.updatedAt
                : '',
            headBranch: String(record.headRefName || '').slice(0, 200),
            baseBranch: String(record.baseRefName || '').slice(0, 200),
          };
        });
        return { pullRequests };
      })
      .catch(() => ({
        notice:
          'Could not load pull requests. You can still open them in your repository.',
      }));
    cached = { time: Date.now(), work };
    if (listCache.size >= 128) listCache.delete(listCache.keys().next().value!);
    listCache.set(key, cached);
  }
  const result = await cached.work;
  check();
  return result;
}

const detailCache = new Map<
  string,
  {
    time: number;
    work: Promise<{
      pullRequestDetail?: ProjectPullRequestDetail;
      notice?: string;
    }>;
  }
>();
const logCache = new Map<
  string,
  {
    time: number;
    work: Promise<{ checkLog?: ProjectPullCheckLog; notice?: string }>;
  }
>();
const failedResults = [
  'FAILURE',
  'ERROR',
  'CANCELLED',
  'TIMED_OUT',
  'ACTION_REQUIRED',
  'STARTUP_FAILURE',
];
const cleanText = (value: unknown, limit: number) =>
  typeof value === 'string' ? value.slice(0, limit) : '';

/** Only same-repository Actions job URLs can become log reads. Never accept renderer URLs. */
function actionsJob(value: unknown, repositoryUrl: string) {
  if (
    typeof value !== 'string' ||
    !value.startsWith(`${repositoryUrl}/actions/runs/`)
  )
    return undefined;
  const match = /^([1-9]\d*)\/job\/([1-9]\d*)(?:\?[^#]*)?(?:#.*)?$/.exec(
    value.slice(`${repositoryUrl}/actions/runs/`.length),
  );
  if (!match || !match.slice(1).every((id) => Number.isSafeInteger(Number(id))))
    return undefined;
  return { run: match[1], job: match[2] };
}

export function pullRequestDetail(
  value: unknown,
  repositoryUrl: string,
  number: number,
): ProjectPullRequestDetail {
  if (!value || typeof value !== 'object')
    throw new Error('Invalid pull request detail.');
  const pr = value as Record<string, any>;
  const summary = pullRequestSummary([pr], repositoryUrl);
  if (
    !summary ||
    summary.number !== number ||
    !/^[a-f0-9]{40,64}$/.test(summary.head) ||
    !['OPEN', 'CLOSED', 'MERGED'].includes(pr.state)
  )
    throw new Error('Invalid pull request detail.');
  const checks = Array.isArray(pr.statusCheckRollup)
    ? pr.statusCheckRollup
    : [];
  return {
    ...summary,
    state: pr.state,
    author: cleanText(pr.author?.login, 100),
    updatedAt:
      typeof pr.updatedAt === 'string' &&
      Number.isFinite(Date.parse(pr.updatedAt))
        ? pr.updatedAt
        : '',
    headBranch: cleanText(pr.headRefName, 200),
    baseBranch: cleanText(pr.baseRefName, 200),
    body: cleanText(pr.body, 32768),
    bodyTruncated: typeof pr.body === 'string' && pr.body.length > 32768,
    mergeState: [
      'BLOCKED',
      'CLEAN',
      'DIRTY',
      'BEHIND',
      'DRAFT',
      'HAS_HOOKS',
      'UNKNOWN',
      'UNSTABLE',
    ].includes(pr.mergeStateStatus)
      ? pr.mergeStateStatus
      : 'UNKNOWN',
    checksTruncated: checks.length > 200,
    checksList: checks.slice(0, 200).map((item, index) => {
      const result = cleanText(
        item?.conclusion || item?.state || item?.status,
        40,
      );
      const state = failedResults.includes(result)
        ? 'failed'
        : ['SUCCESS', 'NEUTRAL', 'SKIPPED'].includes(result) &&
            (!item.status || item.status === 'COMPLETED')
          ? 'passing'
          : 'pending';
      const job = actionsJob(item?.detailsUrl, repositoryUrl);
      return {
        id: job ? `job-${job.job}` : `check-${index}`,
        name: cleanText(item?.name || item?.context, 200) || 'Check',
        state,
        result,
        logsAvailable: state === 'failed' && !!job,
      };
    }),
  };
}

export async function githubPullRequestDetail(
  root: string,
  info: ProjectRepositoryInfo,
  number: number,
  env: NodeJS.ProcessEnv,
  check: () => void,
  refresh = false,
) {
  check();
  if (!info.url?.startsWith('https://github.com/'))
    return {
      notice:
        'PR details are available for GitHub. Open your repository to review.',
    };
  const key = `${root}\0${info.url}\0${number}`;
  let cached = detailCache.get(key);
  if (refresh || !cached || Date.now() - cached.time >= 60000) {
    const work = githubRead(
      root,
      [
        'pr',
        'view',
        String(number),
        '--repo',
        info.url.slice('https://github.com/'.length),
        '--json',
        'number,title,url,isDraft,reviewDecision,statusCheckRollup,headRefOid,state,author,updatedAt,headRefName,baseRefName,body,mergeStateStatus',
      ],
      env,
    )
      .then((output) => ({
        pullRequestDetail: pullRequestDetail(
          JSON.parse(output),
          info.url!,
          number,
        ),
      }))
      .catch(() => ({
        notice: 'Could not load PR details. Open on GitHub to review.',
      }));
    cached = { time: Date.now(), work };
    if (detailCache.size >= 128)
      detailCache.delete(detailCache.keys().next().value!);
    detailCache.set(key, cached);
  }
  const result = await cached.work;
  check();
  return result;
}

export async function githubPullCheckLog(
  root: string,
  info: ProjectRepositoryInfo,
  number: number,
  head: string,
  checkId: string,
  env: NodeJS.ProcessEnv,
  check: () => void,
) {
  check();
  // Revalidate against the current PR before reading either cached or fresh logs.
  const detail = await githubPullRequestDetail(
    root,
    info,
    number,
    env,
    check,
    true,
  );
  const selected = detail.pullRequestDetail?.checksList.find(
    (item) => item.id === checkId,
  );
  if (!selected?.logsAvailable || detail.pullRequestDetail?.head !== head)
    return {
      notice:
        'This check has changed or has no failed-step logs. Refresh the PR or open checks on GitHub.',
    };
  const jobId = /^job-([1-9]\d*)$/.exec(checkId)?.[1];
  if (!jobId || !info.url)
    return {
      notice: 'Failed-step logs are unavailable. Open checks on GitHub.',
    };
  const key = `${root}\0${info.url}\0${number}\0${head}\0${jobId}`;
  let cached = logCache.get(key);
  if (!cached || Date.now() - cached.time >= 60000) {
    const work = (async () => {
      const repo = info.url!.slice('https://github.com/'.length);
      const job = JSON.parse(
        await githubRead(
          root,
          ['api', `repos/${repo}/actions/jobs/${jobId}`],
          env,
        ),
      );
      check();
      // gh's job metadata must agree with both the PR commit and the validated job URL.
      const jobUrl = actionsJob(job.html_url, info.url!);
      if (
        !jobUrl ||
        jobUrl.job !== jobId ||
        job.id !== Number(jobId) ||
        job.run_id !== Number(jobUrl.run) ||
        job.head_sha !== head
      )
        throw new Error('Stale check.');
      const failedSteps = (Array.isArray(job.steps) ? job.steps : [])
        .slice(0, 200)
        .filter((step: { conclusion?: string }) =>
          failedResults.includes(step.conclusion || ''),
        )
        .map(
          (step: { name?: string }) =>
            cleanText(step.name, 200) || 'Failed step',
        );
      if (!failedSteps.length)
        return {
          notice:
            'No failed-step logs are available for this job. Open checks on GitHub.',
        };
      const attempt =
        Number.isSafeInteger(job.run_attempt) && job.run_attempt > 0
          ? ['--attempt', String(job.run_attempt)]
          : [];
      const output = await githubRead(
        root,
        [
          'run',
          'view',
          '--repo',
          repo,
          '--job',
          jobId,
          ...attempt,
          '--log-failed',
        ],
        env,
      );
      check();
      const text = output
        .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '')
        .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
        .replace(
          /\b(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)\b/g,
          '[redacted]',
        )
        .replace(/(https?:\/\/)[^\s/@]+(?::[^\s/@]*)?@/g, '$1')
        .trim();
      return text
        ? { checkLog: { failedSteps, text } }
        : {
            notice:
              'No failed-step logs are available yet. Open checks on GitHub.',
          };
    })().catch(() => ({
      notice:
        'Could not load failed-step logs. Logs may be expired, too large, or require access. Open checks on GitHub.',
    }));
    cached = { time: Date.now(), work };
    if (logCache.size >= 128) logCache.delete(logCache.keys().next().value!);
    logCache.set(key, cached);
  }
  const result = await cached.work;
  check();
  return result;
}
