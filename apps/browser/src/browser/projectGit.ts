export type GitSide = 'staged' | 'unstaged';
export interface ProjectGitFile {
  path: string;
  previousPath?: string;
  status: string;
  side: GitSide;
  restricted?: boolean;
  repository?: string;
}
export interface ProjectGitState {
  repositories?: ProjectGitRepository[];
  version: string;
  indexVersion?: string;
  head?: string;
  branch: string;
  ahead: number;
  behind: number;
  remote?: string;
  staged: ProjectGitFile[];
  unstaged: ProjectGitFile[];
  outsideStaged: number;
  conflicts: boolean;
}
export interface ProjectGitRepository {
  path: string;
  name: string;
}
export interface ProjectRepositoryInfo {
  branch: string;
  version: string;
  head?: string;
  ahead?: number;
  behind?: number;
  url?: string;
  pullsUrl?: string;
  branchesUrl?: string;
  pullRequest?: {
    number: number;
    title: string;
    url: string;
    draft: boolean;
    checks: 'passing' | 'pending' | 'failed' | 'none';
    review: string;
    head: string;
  };
  statusNotice?: string;
}
export type ProjectPullRequest = NonNullable<
  ProjectRepositoryInfo['pullRequest']
> & {
  state: 'OPEN' | 'CLOSED' | 'MERGED';
  author: string;
  updatedAt: string;
  headBranch: string;
  baseBranch: string;
};
export interface ProjectPullCheck {
  id: string;
  name: string;
  state: 'passing' | 'pending' | 'failed';
  result: string;
  logsAvailable: boolean;
}
export interface ProjectPullRequestDetail extends ProjectPullRequest {
  body: string;
  bodyTruncated: boolean;
  mergeState: string;
  checksList: ProjectPullCheck[];
  checksTruncated: boolean;
}
export interface ProjectPullCheckLog {
  failedSteps: string[];
  text: string;
}
export type ProjectGitRequest = { repository?: string } & (
  | { action: 'repositories'; refresh?: boolean }
  | { action: 'status'; refresh?: boolean }
  | { action: 'watch'; enabled: boolean }
  | { action: 'repository-info'; refresh?: boolean }
  | {
      action: 'pull-requests';
      state: 'open' | 'closed' | 'all';
      refresh?: boolean;
    }
  | { action: 'pull-request-detail'; number: number; refresh?: boolean }
  | { action: 'pull-check-log'; number: number; head: string; checkId: string }
  | { action: 'branches' | 'repository-history' }
  | {
      action: 'open-repository-link';
      target: 'pulls' | 'branches' | 'pull' | 'checks';
      number?: number;
    }
  | { action: 'switch-branch'; branch: string; version: string }
  | { action: 'diff'; side: GitSide; path: string; version: string }
  | { action: 'stage' | 'unstage'; paths: string[]; version: string }
  | {
      action: 'stash' | 'discard';
      side: GitSide;
      paths: string[];
      version: string;
    }
  | {
      action: 'history' | 'save-patch';
      side: GitSide;
      path: string;
      version: string;
    }
  | { action: 'last-commit'; version: string }
  | {
      action: 'generate-message';
      version: string;
      requestId: string;
      amend?: boolean;
      head?: string;
    }
  | { action: 'cancel-generation'; requestId: string }
  | { action: 'stop-operation'; requestId: string }
  | {
      action: 'commit';
      requestId?: string;
      message: string;
      version: string;
      push?: boolean;
      amend?: boolean;
      head?: string;
    }
  | { action: 'push'; version: string; requestId?: string }
);
export interface ProjectGitResult {
  partial?: boolean;
  stopped?: boolean;
  repositories?: ProjectGitRepository[];
  state?: ProjectGitState;
  diff?: string;
  notice?: string;
  commit?: string;
  pushed?: boolean;
  pushError?: string;
  message?: string;
  head?: string;
  history?: { hash: string; subject: string; author: string; date: string }[];
  repositoryInfo?: ProjectRepositoryInfo;
  branches?: { name: string; current: boolean }[];
  openUrl?: string;
  pullRequests?: ProjectPullRequest[];
  pullRequestDetail?: ProjectPullRequestDetail;
  checkLog?: ProjectPullCheckLog;
}
