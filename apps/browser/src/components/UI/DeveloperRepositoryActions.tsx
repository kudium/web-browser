import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Dialog, IconButton, TextField } from '@radix-ui/themes';
import {
  Check,
  Ellipsis,
  GitBranch,
  GitPullRequest,
  LoaderCircle,
  Search,
  X,
} from 'lucide-react';
import type {
  ProjectGitRequest,
  ProjectGitResult,
  ProjectGitState,
  ProjectRepositoryInfo,
} from '../../browser/projectGit';
import { projectErrorMessage } from '../../browser/developerProject';
import {
  showDeveloperContextMenu,
  menuSeparator,
} from './developerContextMenu';
import { PanelDialogContent, PanelDialogHeader } from './PanelDialog';
import { EmptyState } from './EmptyState';

export function DeveloperRepositoryActions({
  state,
  active,
  disabled,
  requestGit,
  onChanged,
  onError,
  onHistory,
  showPullRequestButton = true,
  onPullRequests,
}: {
  state: ProjectGitState;
  active: boolean;
  disabled: boolean;
  requestGit: (request: ProjectGitRequest) => Promise<ProjectGitResult>;
  onChanged: () => void;
  onError: (message: string) => void;
  onHistory: (
    name: string,
    entries: NonNullable<ProjectGitResult['history']>,
  ) => void;
  showPullRequestButton?: boolean;
  onPullRequests?: () => void;
}) {
  const repositories = state.repositories || [{ path: '', name: 'Repository' }];
  const [chosen, setChosen] = useState('');
  const repository = repositories.some((item) => item.path === chosen)
    ? chosen
    : repositories[0]?.path || '';
  const name =
    repositories.find((item) => item.path === repository)?.name || 'Repository';
  const [info, setInfo] = useState<ProjectRepositoryInfo>();
  const [infoLoading, setInfoLoading] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [branches, setBranches] = useState<
    NonNullable<ProjectGitResult['branches']>
  >([]);
  const [branchVersion, setBranchVersion] = useState('');
  const [branchLoading, setBranchLoading] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [branchError, setBranchError] = useState('');
  const [query, setQuery] = useState('');
  const live = useRef(active);
  live.current = active;
  const available = useRef(!disabled && active);
  available.current = !disabled && !switching && !historyLoading && active;
  const metadataRevision = useRef(0);
  const actionRevision = useRef(0);
  useEffect(() => {
    actionRevision.current += 1;
    setDialog(false);
    setInfo(undefined);
    setSwitching(false);
    setBranchLoading(false);
    setHistoryLoading(false);
    return () => {
      actionRevision.current += 1;
      metadataRevision.current += 1;
    };
  }, [active, repository]);
  const loadInfo = useCallback(
    async (refresh = false) => {
      const token = ++metadataRevision.current;
      setInfoLoading(true);
      try {
        const result = await requestGit({
          action: 'repository-info',
          repository,
          ...(refresh ? { refresh: true } : {}),
        });
        if (live.current && token === metadataRevision.current)
          setInfo(result.repositoryInfo);
      } catch (reason) {
        if (live.current && token === metadataRevision.current)
          setInfo({
            branch: '',
            version: '',
            statusNotice: projectErrorMessage(reason),
          });
      } finally {
        if (live.current && token === metadataRevision.current)
          setInfoLoading(false);
      }
    },
    [repository, requestGit],
  );
  useEffect(() => {
    if (active && !disabled) void loadInfo();
    return () => {
      metadataRevision.current += 1;
    };
  }, [
    active,
    disabled,
    loadInfo,
    state.head,
    state.branch,
    state.remote,
    state.head ? undefined : state.indexVersion,
  ]);
  const valid = (token: number) =>
    live.current && token === actionRevision.current;
  const openLink = async (target: 'pulls' | 'branches' | 'pull' | 'checks') => {
    const token = actionRevision.current;
    try {
      await requestGit({
        action: 'open-repository-link',
        repository,
        target,
        number: info?.pullRequest?.number,
      });
    } catch (reason) {
      if (valid(token)) onError(projectErrorMessage(reason));
    }
  };
  const loadBranches = async () => {
    const token = ++actionRevision.current;
    setDialog(true);
    setBranchLoading(true);
    setBranchError('');
    setBranches([]);
    setQuery('');
    try {
      const result = await requestGit({ action: 'branches', repository });
      if (!valid(token)) return;
      setBranches(result.branches || []);
      setBranchVersion(result.repositoryInfo?.version || '');
    } catch (reason) {
      if (valid(token)) setBranchError(projectErrorMessage(reason));
    } finally {
      if (valid(token)) setBranchLoading(false);
    }
  };
  const switchBranch = async (branch: string) => {
    const token = actionRevision.current;
    setSwitching(true);
    setBranchError('');
    try {
      await requestGit({
        action: 'switch-branch',
        repository,
        branch,
        version: branchVersion,
      });
      if (!valid(token)) return;
      setDialog(false);
      onChanged();
      void loadInfo(true);
    } catch (reason) {
      if (valid(token)) setBranchError(projectErrorMessage(reason));
    } finally {
      if (valid(token)) setSwitching(false);
    }
  };
  const history = async () => {
    const token = actionRevision.current;
    setHistoryLoading(true);
    try {
      const result = await requestGit({
        action: 'repository-history',
        repository,
      });
      if (valid(token)) onHistory(name, result.history || []);
    } catch (reason) {
      if (valid(token)) onError(projectErrorMessage(reason));
    } finally {
      if (valid(token)) setHistoryLoading(false);
    }
  };
  const menu = () => {
    const token = actionRevision.current;
    void showDeveloperContextMenu(
      [
        ...(repositories.length > 1
          ? [
              {
                label: `Repository: ${name}`,
                submenu: repositories.map((item) => ({
                  label: `${item.path === repository ? '✓ ' : ''}${item.name}`,
                  run: () => setChosen(item.path),
                })),
              },
              menuSeparator,
            ]
          : []),
        {
          label: 'Pull requests',
          disabled: !onPullRequests && !info?.pullsUrl,
          run: () => (onPullRequests ? onPullRequests() : openLink('pulls')),
        },
        {
          label: 'PR checks',
          disabled: !info?.pullRequest,
          run: () => openLink('checks'),
        },
        { label: 'Branches…', run: loadBranches },
        { label: 'History…', run: history },
        menuSeparator,
        {
          label: 'Refresh PR status',
          disabled: infoLoading,
          run: () => loadInfo(true),
        },
      ],
      () => valid(token) && available.current,
      onError,
    );
  };
  const pr = info?.pullRequest;
  const ahead = info?.ahead ?? (repositories.length === 1 ? state.ahead : 0);
  const behind = info?.behind ?? (repositories.length === 1 ? state.behind : 0);
  const checkLabel =
    pr?.checks === 'passing'
      ? 'Checks passing'
      : pr?.checks === 'pending'
        ? 'Checks pending'
        : pr?.checks === 'failed'
          ? 'Checks failed'
          : 'No checks';
  return (
    <>
      <div className="developer-git-branch">
        <button
          type="button"
          className="developer-git-branch-trigger"
          aria-label="Branches"
          title={`Branches in ${name}`}
          disabled={disabled || switching}
          onClick={() => void loadBranches()}
        >
          <GitBranch size={14} aria-hidden="true" />
          <strong>{info?.branch || state.branch || 'Detached HEAD'}</strong>
        </button>
        <span
          className="developer-git-counts"
          title={`Compared with locally cached upstream: ${ahead} ahead, ${behind} behind`}
        >
          {ahead > 0 && `↑${ahead} `}
          {behind > 0 && `↓${behind}`}
        </span>
      </div>
      {showPullRequestButton && (
        <Button
          type="button"
          size="1"
          variant="ghost"
          color="gray"
          className="developer-git-pr"
          data-checks={pr?.checks}
          disabled={disabled || infoLoading || !info?.pullsUrl}
          aria-label={pr ? `Open PR #${pr.number}` : 'Pull requests'}
          title={
            pr
              ? `${pr.title} · ${pr.draft ? 'Draft · ' : ''}${checkLabel}${pr.review ? ` · ${pr.review.replaceAll('_', ' ').toLowerCase()}` : ''}${pr.head !== (info?.head || state.head) ? ' (checks for the PR head)' : ''}`
              : info?.statusNotice || 'Pull requests'
          }
          onClick={() => void openLink(pr ? 'pull' : 'pulls')}
        >
          {infoLoading ? (
            <LoaderCircle
              size={14}
              className="loading-spinner"
              aria-hidden="true"
            />
          ) : (
            <GitPullRequest size={14} aria-hidden="true" />
          )}
          <span>{pr ? `PR #${pr.number}` : 'PRs'}</span>
          {pr && (
            <span className="developer-git-pr-checks">
              · {pr.draft ? 'Draft' : checkLabel}
            </span>
          )}
        </Button>
      )}
      <IconButton
        type="button"
        size="1"
        variant="ghost"
        color="gray"
        aria-label="Repository"
        title={historyLoading ? 'Loading history…' : 'Repository actions'}
        disabled={disabled || switching || historyLoading}
        onClick={menu}
      >
        {historyLoading ? (
          <LoaderCircle
            size={14}
            className="loading-spinner"
            aria-hidden="true"
          />
        ) : (
          <Ellipsis size={14} />
        )}
      </IconButton>
      <Dialog.Root
        open={dialog && active}
        onOpenChange={(open) => {
          if (!switching) {
            setDialog(open);
            if (!open) actionRevision.current += 1;
          }
        }}
      >
        <PanelDialogContent size="2" className="developer-git-branch-dialog">
          <PanelDialogHeader
            title="Branches"
            actions={
              <Dialog.Close>
                <IconButton
                  size="1"
                  variant="ghost"
                  color="gray"
                  aria-label="Close branches"
                  disabled={switching}
                >
                  <X size={15} />
                </IconButton>
              </Dialog.Close>
            }
          />
          <Dialog.Description size="1">
            {name}. Commit or stash changes before switching.
          </Dialog.Description>
          <TextField.Root
            size="1"
            aria-label="Filter branches"
            placeholder="Find a branch…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="developer-git-branch-search"
          >
            <TextField.Slot>
              <Search size={13} />
            </TextField.Slot>
          </TextField.Root>
          {branchLoading ? (
            <div role="status" className="developer-git-repository-loading">
              <LoaderCircle size={14} className="loading-spinner" /> Loading
              branches…
            </div>
          ) : (
            <div className="developer-git-branches">
              {branches
                .filter((branch) =>
                  branch.name.toLowerCase().includes(query.toLowerCase()),
                )
                .map((branch) => (
                  <button
                    type="button"
                    key={branch.name}
                    title={branch.name}
                    disabled={
                      disabled || switching || branch.current || !branchVersion
                    }
                    onClick={() => void switchBranch(branch.name)}
                  >
                    <GitBranch size={13} />
                    <span>{branch.name}</span>
                    {branch.current && (
                      <Check size={13} aria-label="Current branch" />
                    )}
                  </button>
                ))}
              {!branches.length && !branchError && (
                <EmptyState
                  icon={<GitBranch size={20} />}
                  title="No local branches"
                  description="Create a branch in your repository to get started."
                />
              )}
            </div>
          )}
          {branchError && (
            <p role="alert" className="developer-git-notice">
              {branchError}
            </p>
          )}
          <div className="developer-git-branch-footer">
            {switching && (
              <span role="status">
                <LoaderCircle size={12} className="loading-spinner" /> Switching
                branch…
              </span>
            )}
            <Button
              size="1"
              variant="ghost"
              color="gray"
              disabled={switching || branchLoading}
              onClick={() => void loadBranches()}
            >
              Refresh
            </Button>
            {info?.branchesUrl && (
              <Button
                size="1"
                variant="ghost"
                color="gray"
                disabled={switching}
                onClick={() => void openLink('branches')}
              >
                All branches
              </Button>
            )}
          </div>
        </PanelDialogContent>
      </Dialog.Root>
    </>
  );
}
