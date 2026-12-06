import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button, IconButton } from '@radix-ui/themes';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  ExternalLink,
  LoaderCircle,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  ProjectGitRequest,
  ProjectGitResult,
  ProjectPullCheckLog,
  ProjectPullRequest,
  ProjectPullRequestDetail,
} from '../../browser/projectGit';
import { projectErrorMessage } from '../../browser/developerProject';

const reviewLabel: Record<string, string> = {
  APPROVED: 'Approved',
  CHANGES_REQUESTED: 'Changes requested',
  REVIEW_REQUIRED: 'Review required',
};
const mergeLabel: Record<string, string> = {
  CLEAN: 'No merge conflicts',
  DIRTY: 'Merge conflicts',
  BLOCKED: 'Merge blocked',
  BEHIND: 'Branch needs updating',
  DRAFT: 'Draft',
  UNSTABLE: 'Checks need attention',
  HAS_HOOKS: 'Merge requirements apply',
  UNKNOWN: 'Merge status unavailable',
};
const resultLabel = (value: string) =>
  value ? value.toLowerCase().replace(/_/g, ' ') : 'pending';

export function DeveloperPullRequestDetails({
  pr,
  repository,
  active,
  request,
  onBack,
  toolbarHeading,
}: {
  pr: ProjectPullRequest;
  repository: string;
  active: boolean;
  request: (input: ProjectGitRequest) => Promise<ProjectGitResult>;
  onBack: () => void;
  toolbarHeading?: ReactNode;
}) {
  const [detail, setDetail] = useState<ProjectPullRequestDetail>();
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<string>();
  const [log, setLog] = useState<ProjectPullCheckLog>();
  const [logLoading, setLogLoading] = useState(false);
  const [logNotice, setLogNotice] = useState('');
  const [opening, setOpening] = useState(false);
  const revision = useRef(0);
  const logRevision = useRef(0);
  const live = useRef(active);
  live.current = active;
  const refresh = useCallback(
    async (force = false) => {
      const token = ++revision.current;
      ++logRevision.current;
      setSelected(undefined);
      setLog(undefined);
      setLogLoading(false);
      setLoading(true);
      setError('');
      setNotice('');
      try {
        const result = await request({
          action: 'pull-request-detail',
          repository,
          number: pr.number,
          ...(force ? { refresh: true } : {}),
        });
        if (!live.current || token !== revision.current) return;
        setDetail(result.pullRequestDetail);
        setNotice(result.notice || '');
      } catch (reason) {
        if (live.current && token === revision.current)
          setError(projectErrorMessage(reason));
      } finally {
        if (live.current && token === revision.current) setLoading(false);
      }
    },
    [pr.number, repository, request],
  );
  useEffect(() => {
    if (active) void refresh();
    else {
      setLoading(false);
      setLogLoading(false);
      setOpening(false);
    }
    return () => {
      ++revision.current;
      ++logRevision.current;
    };
  }, [active, refresh]);
  const open = async (checks = false) => {
    const token = revision.current;
    setOpening(true);
    try {
      await request({
        action: 'open-repository-link',
        repository,
        target: checks ? 'checks' : 'pull',
        number: pr.number,
      });
    } catch (reason) {
      if (live.current && token === revision.current)
        setError(projectErrorMessage(reason));
    } finally {
      if (live.current && token === revision.current) setOpening(false);
    }
  };
  const loadLog = async (checkId: string) => {
    const token = ++logRevision.current;
    if (selected === checkId) {
      setSelected(undefined);
      setLogLoading(false);
      return;
    }
    if (!detail || loading) return;
    setSelected(checkId);
    setLog(undefined);
    setLogNotice('');
    setLogLoading(true);
    try {
      const result = await request({
        action: 'pull-check-log',
        repository,
        number: pr.number,
        head: detail.head,
        checkId,
      });
      if (!live.current || token !== logRevision.current) return;
      setLog(result.checkLog);
      setLogNotice(result.notice || '');
    } catch (reason) {
      if (live.current && token === logRevision.current)
        setLogNotice(projectErrorMessage(reason));
    } finally {
      if (live.current && token === logRevision.current) setLogLoading(false);
    }
  };
  const current = detail || pr;
  return (
    <section
      className="developer-pulls developer-pr-detail"
      aria-label={`Pull request ${pr.number}`}
      aria-busy={loading}
    >
      <div className="developer-pulls-toolbar">
        <IconButton
          size="1"
          variant="ghost"
          color="gray"
          aria-label="Back to pull requests"
          title="Back to pull requests"
          autoFocus={active}
          onClick={onBack}
        >
          <ArrowLeft size={14} />
        </IconButton>
        {toolbarHeading}
        <strong>#{pr.number}</strong>
        <IconButton
          size="1"
          variant="ghost"
          color="gray"
          aria-label="Refresh PR details"
          title="Refresh PR details"
          disabled={loading}
          onClick={() => void refresh(true)}
        >
          <RefreshCw size={14} className={loading ? 'loading-spinner' : ''} />
        </IconButton>
        <IconButton
          size="1"
          variant="ghost"
          color="gray"
          aria-label="Open PR on GitHub"
          title="Open on GitHub"
          disabled={opening}
          onClick={() => void open()}
        >
          <ExternalLink size={14} />
        </IconButton>
      </div>
      {loading && (
        <div className="developer-pulls-status" role="status">
          <LoaderCircle size={13} className="loading-spinner" />
          Loading PR details…
        </div>
      )}
      {error && (
        <p className="developer-pulls-notice" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="developer-pulls-notice" role="status">
          {notice}
        </p>
      )}
      <div className="developer-pr-content">
        <div className="developer-pr-overview">
          <h3>{current.title}</h3>
          <div className="developer-pr-meta">
            <span>
              {current.state === 'MERGED'
                ? 'Merged'
                : current.state === 'CLOSED'
                  ? 'Closed'
                  : current.draft
                    ? 'Draft'
                    : 'Open'}
            </span>
            <span>{current.author || 'Unknown author'}</span>
            <span>{reviewLabel[current.review] || 'No review decision'}</span>
          </div>
          <p
            className="developer-pr-branches"
            title={`${current.headBranch} → ${current.baseBranch}`}
          >
            {current.headBranch} → {current.baseBranch}
          </p>
          {detail && (
            <p className="developer-pr-merge">
              {mergeLabel[detail.mergeState] || mergeLabel.UNKNOWN}
            </p>
          )}
        </div>
        {detail && (
          <>
            <details className="developer-pr-description" open>
              <summary>Description</summary>
              <div>{detail.body || 'No description provided.'}</div>
              {detail.bodyTruncated && (
                <p className="developer-pulls-notice">
                  Description shortened. Open on GitHub for the full text.
                </p>
              )}
            </details>
            <div className="developer-pr-checks-heading">
              <h4>
                Checks{' '}
                <span>
                  {detail.checksList.length}
                  {detail.checksTruncated ? '+' : ''}
                </span>
              </h4>
            </div>
            {!detail.checksList.length && (
              <p className="developer-pulls-notice">No checks reported.</p>
            )}
            <div className="developer-pr-checks">
              {detail.checksList.map((item, index) => (
                <div className="developer-pr-check" key={`${item.id}-${index}`}>
                  <button
                    className="developer-pr-check-row"
                    type="button"
                    data-state={item.state}
                    aria-label={`${item.name}: ${resultLabel(item.result)}${item.logsAvailable ? ', show failed-step logs' : ', open on GitHub'}`}
                    aria-expanded={
                      item.logsAvailable ? selected === item.id : undefined
                    }
                    disabled={loading || opening}
                    onClick={() =>
                      item.logsAvailable
                        ? void loadLog(item.id)
                        : void open(true)
                    }
                  >
                    {item.state === 'passing' ? (
                      <Check size={14} />
                    ) : item.state === 'failed' ? (
                      <X size={14} />
                    ) : (
                      <LoaderCircle size={14} />
                    )}
                    <span className="developer-pr-check-name" title={item.name}>
                      {item.name}
                    </span>
                    <small>{resultLabel(item.result)}</small>
                    {item.logsAvailable ? (
                      <ChevronRight
                        size={13}
                        className={selected === item.id ? 'expanded' : ''}
                      />
                    ) : (
                      <ExternalLink size={12} />
                    )}
                  </button>
                  {selected === item.id && (
                    <div className="developer-pr-log" aria-busy={logLoading}>
                      {logLoading && (
                        <div role="status" className="developer-pulls-status">
                          <LoaderCircle size={13} className="loading-spinner" />
                          Loading failed-step logs…
                        </div>
                      )}
                      {logNotice && (
                        <p role="status" className="developer-pulls-notice">
                          {logNotice}
                        </p>
                      )}
                      {log && (
                        <>
                          <ul
                            className="developer-pr-failed-steps"
                            aria-label="Failed steps"
                          >
                            {log.failedSteps.map((step, stepIndex) => (
                              <li key={stepIndex}>
                                <X size={12} />
                                {step}
                              </li>
                            ))}
                          </ul>
                          <pre
                            tabIndex={0}
                            aria-label={`${item.name} failed-step logs`}
                          >
                            {log.text}
                          </pre>
                        </>
                      )}
                      <button
                        type="button"
                        className="developer-pr-log-link"
                        disabled={opening}
                        onClick={() => void open(true)}
                      >
                        <ExternalLink size={12} />
                        Open checks on GitHub
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
      <footer className="developer-pr-footer">
        <Button
          size="2"
          variant="soft"
          aria-label="View PR"
          disabled={opening}
          onClick={() => void open()}
        >
          {opening ? (
            <LoaderCircle size={14} className="loading-spinner" />
          ) : (
            <ExternalLink size={14} />
          )}
          {opening ? 'Opening…' : 'View PR'}
        </Button>
      </footer>
    </section>
  );
}
