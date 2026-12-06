import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button, IconButton, TextField } from '@radix-ui/themes';
import {
  ExternalLink,
  GitPullRequest,
  LoaderCircle,
  RefreshCw,
  Search,
  FolderGit2,
} from 'lucide-react';
import type {
  ProjectGitRepository,
  ProjectPullRequest,
  ProjectRepositoryInfo,
} from '../../browser/projectGit';
import { projectErrorMessage } from '../../browser/developerProject';
import { showDeveloperContextMenu } from './developerContextMenu';
import { EmptyState } from './EmptyState';
import { DeveloperPullRequestDetails } from './DeveloperPullRequestDetails';

export function DeveloperPullRequests({
  sourceId,
  active,
  toolbarHeading,
}: {
  sourceId: string;
  active: boolean;
  toolbarHeading?: ReactNode;
}) {
  const request = useCallback(
    async (input: Parameters<typeof window.electron.siteDeveloper.git>[1]) =>
      window.electron.siteDeveloper.git(sourceId, input),
    [sourceId],
  );
  const [repositories, setRepositories] = useState<ProjectGitRepository[]>([]);
  const [chosen, setChosen] = useState<string>();
  const repository = chosen ?? repositories[0]?.path;
  const name = repositories.find((item) => item.path === repository)?.name;
  const [filter, setFilter] = useState<'open' | 'closed' | 'all'>('open');
  const [query, setQuery] = useState('');
  const [pulls, setPulls] = useState<ProjectPullRequest[]>([]);
  const [selected, setSelected] = useState<ProjectPullRequest>();
  const selectedButton = useRef<HTMLButtonElement | null>(null);
  const [info, setInfo] = useState<ProjectRepositoryInfo>();
  const [loading, setLoading] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const catalogRevision = useRef(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [opening, setOpening] = useState<number | 'all'>();
  const live = useRef(active);
  live.current = active;
  const revision = useRef(0);
  useEffect(() => {
    if (!active) return undefined;
    const token = ++catalogRevision.current;
    setDiscovering(true);
    request({ action: 'repositories' })
      .then((result) => {
        if (!live.current || token !== catalogRevision.current) return;
        const catalog = result.repositories || [];
        setRepositories(catalog);
        setChosen((previous) =>
          catalog.some((item) => item.path === previous)
            ? previous
            : catalog[0]?.path,
        );
        if (!catalog.length)
          setNotice(result.notice || 'No Git repositories found.');
      })
      .catch((reason) => {
        if (live.current && token === catalogRevision.current)
          setError(projectErrorMessage(reason));
      })
      .finally(() => {
        if (live.current && token === catalogRevision.current)
          setDiscovering(false);
      });
    return () => {
      catalogRevision.current += 1;
    };
  }, [active, request]);
  const refresh = useCallback(
    async (force = false) => {
      if (!active || repository === undefined) return;
      const token = ++revision.current;
      setLoading(true);
      setError('');
      try {
        const result = await request({
          action: 'pull-requests',
          repository,
          state: filter,
          ...(force ? { refresh: true } : {}),
        });
        if (!live.current || token !== revision.current) return;
        setPulls(result.pullRequests || []);
        setInfo(result.repositoryInfo);
        setNotice(result.notice || '');
      } catch (reason) {
        if (live.current && token === revision.current)
          setError(projectErrorMessage(reason));
      } finally {
        if (live.current && token === revision.current) setLoading(false);
      }
    },
    [active, repository, filter, request],
  );
  useEffect(() => {
    setPulls([]);
    setInfo(undefined);
    setNotice('');
    setOpening(undefined);
    setSelected(undefined);
  }, [repository, filter, request]);
  useEffect(() => {
    if (active) void refresh();
    else {
      setLoading(false);
      setDiscovering(false);
      setOpening(undefined);
    }
    return () => {
      revision.current += 1;
    };
  }, [refresh, active]);
  const open = async (number?: number) => {
    if (repository === undefined || opening !== undefined) return;
    const token = revision.current;
    setOpening(number ?? 'all');
    try {
      await request({
        action: 'open-repository-link',
        repository,
        target: number ? 'pull' : 'pulls',
        ...(number ? { number } : {}),
      });
    } catch (reason) {
      if (live.current && token === revision.current)
        setError(projectErrorMessage(reason));
    } finally {
      if (live.current && token === revision.current) setOpening(undefined);
    }
  };
  const chooseRepository = () => {
    const token = revision.current;
    void showDeveloperContextMenu(
      repositories.map((item) => ({
        label: `${item.path === repository ? '✓ ' : ''}${item.name}`,
        run: () => setChosen(item.path),
      })),
      () => live.current && token === revision.current,
      setError,
    );
  };
  const matches = pulls.filter((pr) =>
    `${pr.number} ${pr.title} ${pr.author} ${pr.headBranch}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <>
      <section
        className="developer-pulls"
        hidden={!!selected}
        aria-label="Pull requests"
        aria-busy={loading || discovering}
      >
        <div className="developer-pulls-toolbar">
          {toolbarHeading}
          <strong>Pull requests</strong>
          {repositories.length > 1 && (
            <IconButton
              size="1"
              variant="ghost"
              color="gray"
              aria-label="Choose PR repository"
              title={name}
              onClick={chooseRepository}
            >
              <FolderGit2 size={14} />
            </IconButton>
          )}
          <IconButton
            size="1"
            variant="ghost"
            color="gray"
            aria-label="Refresh pull requests"
            disabled={loading || discovering || repository === undefined}
            onClick={() => void refresh(true)}
          >
            <RefreshCw
              size={14}
              className={loading || discovering ? 'loading-spinner' : ''}
            />
          </IconButton>
          {info?.pullsUrl && (
            <IconButton
              size="1"
              variant="ghost"
              color="gray"
              aria-label="Open repository pull requests"
              title="Open repository pull requests"
              disabled={opening !== undefined}
              onClick={() => void open()}
            >
              <ExternalLink size={14} />
            </IconButton>
          )}
        </div>
        <div className="developer-pulls-filters">
          <div role="group" aria-label="Pull request state">
            {(['open', 'closed', 'all'] as const).map((value) => (
              <Button
                key={value}
                size="1"
                variant={filter === value ? 'soft' : 'ghost'}
                color="gray"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
              >
                {value[0].toUpperCase() + value.slice(1)}
              </Button>
            ))}
          </div>
          <TextField.Root
            size="1"
            aria-label="Search pull requests"
            placeholder="Search PRs…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          >
            <TextField.Slot>
              <Search size={12} />
            </TextField.Slot>
          </TextField.Root>
        </div>
        {(loading || discovering) && (
          <div role="status" className="developer-pulls-status">
            <LoaderCircle
              size={13}
              className="loading-spinner"
              aria-hidden="true"
            />{' '}
            Loading pull requests…
          </div>
        )}
        {error && (
          <p role="alert" className="developer-pulls-notice">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="developer-pulls-notice">
            {notice}
          </p>
        )}
        <div className="developer-pulls-list">
          {matches.map((pr) => (
            <div className="developer-pull-row" key={pr.number}>
              <button
                type="button"
                className="developer-pull-card"
                disabled={opening !== undefined}
                onClick={(event) => {
                  selectedButton.current = event.currentTarget;
                  setSelected(pr);
                }}
                title={pr.title}
              >
                <GitPullRequest
                  size={15}
                  data-state={pr.state}
                  aria-hidden="true"
                />
                <span className="developer-pull-copy">
                  <strong>{pr.title}</strong>
                  <span>
                    #{pr.number} · {pr.author || 'Unknown author'}
                    {pr.updatedAt
                      ? ` · ${new Date(pr.updatedAt).toLocaleDateString()}`
                      : ''}
                  </span>
                  <small title={`${pr.headBranch} → ${pr.baseBranch}`}>
                    {pr.headBranch} → {pr.baseBranch}
                  </small>
                </span>
                <span className="developer-pull-status" data-checks={pr.checks}>
                  {opening === pr.number
                    ? 'Opening…'
                    : pr.state === 'MERGED'
                      ? 'Merged'
                      : pr.state === 'CLOSED'
                        ? 'Closed'
                        : pr.draft
                          ? 'Draft'
                          : pr.checks === 'failed'
                            ? 'Checks failed'
                            : pr.checks === 'pending'
                              ? 'Checks pending'
                              : pr.checks === 'passing'
                                ? 'Checks passing'
                                : 'No checks'}
                </span>
              </button>
              <IconButton
                size="1"
                variant="ghost"
                color="gray"
                className="developer-pull-open"
                aria-label={`Open PR #${pr.number} in browser`}
                title="Open PR in browser"
                disabled={opening !== undefined}
                onClick={() => void open(pr.number)}
              >
                {opening === pr.number ? (
                  <LoaderCircle size={14} className="loading-spinner" />
                ) : (
                  <ExternalLink size={14} />
                )}
              </IconButton>
            </div>
          ))}
          {!loading && !matches.length && !error && !notice && (
            <EmptyState
              icon={<GitPullRequest size={24} />}
              title={
                query
                  ? 'No matching pull requests'
                  : `No ${filter === 'all' ? '' : `${filter} `}pull requests`
              }
              description="Pull requests for the selected repository appear here."
            />
          )}
        </div>
        {info?.pullsUrl && !!(notice || error) && (
          <Button
            size="1"
            variant="ghost"
            color="gray"
            onClick={() => void open()}
          >
            <ExternalLink size={13} /> Open pull requests
          </Button>
        )}
      </section>
      {selected && repository !== undefined && (
        <DeveloperPullRequestDetails
          key={`${repository}-${selected.number}`}
          pr={selected}
          repository={repository}
          active={active}
          request={request}
          toolbarHeading={toolbarHeading}
          onBack={() => {
            setSelected(undefined);
            requestAnimationFrame(() => {
              if (live.current) selectedButton.current?.focus();
            });
          }}
        />
      )}
    </>
  );
}
