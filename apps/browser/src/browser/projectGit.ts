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
export type ProjectGitRequest = { repository?: string } & (
  | { action: 'repositories'; refresh?: boolean }
  | { action: 'status'; refresh?: boolean }
  | { action: 'watch'; enabled: boolean }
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
  | {
      action: 'commit';
      message: string;
      version: string;
      push?: boolean;
      amend?: boolean;
      head?: string;
    }
  | { action: 'push'; version: string }
);
export interface ProjectGitResult {
  partial?: boolean;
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
}
