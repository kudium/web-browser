import {
  type ReactNode,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  useMemo,
} from 'react';
import {
  Button,
  Checkbox,
  DropdownMenu,
  IconButton,
  Dialog,
} from '@radix-ui/themes';
import {
  Columns2,
  FilePenLine,
  GitBranch,
  RefreshCw,
  LoaderCircle,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import type {
  GitSide,
  ProjectGitFile,
  ProjectGitRequest,
  ProjectGitState,
  ProjectGitResult,
} from '../../browser/projectGit';
import { projectErrorMessage } from '../../browser/developerProject';
import { DeveloperGitCommitLayout } from './DeveloperGitCommitLayout';
import { DeveloperRepositoryActions } from './DeveloperRepositoryActions';
import { DeveloperGitTree } from './DeveloperGitTree';
import { DeveloperGitWorkspace } from './DeveloperGitWorkspace';
import {
  PanelDropdownContent,
  PanelDialogContent,
  PanelDialogHeader,
} from './PanelDialog';
import { EmptyState } from './EmptyState';
const FileEditor = lazy(() =>
  import('./DeveloperFiles').then((module) => ({
    default: module.DeveloperFiles,
  })),
);
const Diff = lazy(() => import('./DeveloperGitDiff'));
const drafts = new Map<string, string>();
const amendDrafts = new Map<string, { head: string; original: string }>();
const diffModeKey = 'kudiumbrowser-git-diff-mode';
type GitProps = {
  sourceId: string;
  projectPath: string;
  active: boolean;
  onSource?: (path: string) => void;
  toolbarHeading?: ReactNode;
  onPullRequests?: () => void;
};
export function DeveloperGit(props: GitProps) {
  const requestGit = useCallback(
    (request: ProjectGitRequest) =>
      window.electron.siteDeveloper.git(props.sourceId, request),
    [props.sourceId],
  );
  return (
    <RepositoryGit
      key={`${props.sourceId}:${props.projectPath}`}
      {...props}
      requestGit={requestGit}
    />
  );
}
function RepositoryGit({
  sourceId,
  projectPath,
  active,
  onSource = () => {},
  toolbarHeading,
  onPullRequests,
  requestGit,
}: {
  sourceId: string;
  projectPath: string;
  active: boolean;
  onSource?: (path: string) => void;
  toolbarHeading?: ReactNode;
  onPullRequests?: () => void;
  requestGit: (request: ProjectGitRequest) => Promise<ProjectGitResult>;
}) {
  const draftKey = `${sourceId}:${projectPath}`;
  const [state, setState] = useState<ProjectGitState>();
  const [message, setMessage] = useState(() => drafts.get(draftKey) || '');
  const [amend, setAmend] = useState(() => amendDrafts.has(draftKey));
  const [amendHead, setAmendHead] = useState(
    () => amendDrafts.get(draftKey)?.head,
  );
  const [amendLoading, setAmendLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [diffMode, setDiffMode] = useState<'unified' | 'split'>(() =>
    localStorage.getItem(diffModeKey) === 'split' ? 'split' : 'unified',
  );
  const textRevision = useRef(0);
  const generation = useRef<string | undefined>(undefined);
  const cancelGeneration = useCallback(() => {
    const requestId = generation.current;
    generation.current = undefined;
    if (requestId)
      void requestGit({ action: 'cancel-generation', requestId }).catch(
        () => {},
      );
    setGenerating(false);
  }, [requestGit]);
  useEffect(
    () => () => {
      textRevision.current += 1;
      cancelGeneration();
    },
    [active, draftKey, cancelGeneration],
  );
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [receipt, setReceipt] = useState('');
  useEffect(() => { setActionError(''); setError(''); setReceipt(''); }, [sourceId, projectPath]);
  const [history, setHistory] = useState<{
    path: string;
    entries: NonNullable<ProjectGitResult['history']>;
  }>();
  const contextActive = useRef(active);
  contextActive.current = active;
  useEffect(() => {
    if (!active) setHistory(undefined);
  }, [active]);
  const [loading, setLoading] = useState(false);
  const [partial, setPartial] = useState(false);
  const [busy, setBusy] = useState(false);
  const [operation, setOperation] = useState<'commit' | 'push'>();
  const [stopping, setStopping] = useState(false);
  const operationId = useRef<string | undefined>(undefined);
  useEffect(() => window.electron.siteDeveloper.onGitOperation?.((id, requestId, phase) => {
    if (id === sourceId && requestId === operationId.current) setOperation(phase);
  }), [sourceId]);
  const stopOperation = async () => {
    const requestId = operationId.current;
    if (!requestId || stopping) return;
    setStopping(true);
    try { await requestGit({action:'stop-operation',requestId}); }
    catch (reason) { if (operationId.current === requestId) { setActionError(projectErrorMessage(reason)); setStopping(false); } }
  };
  useEffect(() => () => {
    const requestId = operationId.current;
    if (requestId) void requestGit({action:'stop-operation',requestId}).catch(() => {});
  }, [sourceId,projectPath,requestGit]);
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState<ProjectGitFile>();
  const editorRequest = useMemo(
    () => (selected ? { path: selected.path, token: 0 } : undefined),
    [selected?.path],
  );
  useEffect(() => setEditing(false), [selected?.path, selected?.side]);
  const [diff, setDiff] = useState('');
  const [notice, setNotice] = useState('');
  const [diffLoading, setDiffLoading] = useState(false);
  const operationRevision = useRef(0);
  useEffect(
    () => () => {
      operationRevision.current += 1;
    },
    [sourceId, projectPath],
  );
  const revision = useRef(0);
  const diffRevision = useRef(0);
  const diffIdentity = useRef('');
  const acting = useRef(false);
  const refreshing = useRef(false);
  const refreshAgain = useRef(false);
  const forceRefreshAgain = useRef(false);
  const refresh = useCallback(
    async (force = false) => {
      if (!active) return;
      if (refreshing.current || acting.current) {
        refreshAgain.current = true;
        forceRefreshAgain.current ||= force;
        return;
      }
      const current = revision.current;
      refreshing.current = true;
      setLoading(true);
      let incomplete = false;
      try {
        const result = await requestGit({
          action: 'status',
          ...(force ? { refresh: true } : {}),
        });
        if (current === revision.current) {
          setState((previous) =>
            previous?.version === result.state?.version
              ? previous
              : result.state,
          );
          incomplete = !!result.partial;
          setPartial(incomplete);
          setError('');
          setReceipt((previous) => result.notice || (/^Repository (?:search|discovery)/.test(previous) ? '' : previous));
        }
      } catch (reason) {
        if (current === revision.current) setError(projectErrorMessage(reason));
      } finally {
        if (current === revision.current) {
          refreshing.current = false;
          setLoading(false);
          setPartial(incomplete);
          if (refreshAgain.current) {
            refreshAgain.current = false;
            const nextForce = forceRefreshAgain.current;
            forceRefreshAgain.current = false;
            void refresh(nextForce);
          }
        }
      }
    },
    [active, requestGit],
  );
  useEffect(() => {
    revision.current += 1;
    refreshing.current = false;
    refreshAgain.current = false;
    forceRefreshAgain.current = false;
    if (!active) return undefined;
    const current = revision.current;
    const offProgress = window.electron.siteDeveloper.onGitProgress?.(
      (id, result) => {
        if (
          id !== sourceId ||
          current !== revision.current ||
          !refreshing.current ||
          acting.current ||
          !result.state
        )
          return;
        setState(result.state);
        setPartial(true);
      },
    );
    void refresh();
    const off = window.electron.siteDeveloper.onGitChanged((id) => {
      if (id === sourceId) void refresh();
    });
    void requestGit({ action: 'watch', enabled: true }).catch(() => {
      /* Refresh and focus remain available when native watching is unavailable. */
    });
    const focus = () => void refresh();
    window.addEventListener('focus', focus);
    return () => {
      revision.current += 1;
      diffRevision.current += 1;
      off();
      offProgress?.();
      window.removeEventListener('focus', focus);
      void requestGit({ action: 'watch', enabled: false }).catch(() => {});
    };
  }, [sourceId, projectPath, active, refresh]);
  const select = useCallback((file: ProjectGitFile) => {
    setSelected(file);
  }, []);
  useEffect(() => {
    const current = ++diffRevision.current;
    const identity = selected ? `${selected.side}:${selected.path}` : '';
    if (diffIdentity.current !== identity) setDiff('');
    diffIdentity.current = identity;
    setNotice('');
    if (!selected || !state || !active) {
      setDiffLoading(false);
      return;
    }
    const file = state[selected.side].find(
      (entry) => entry.path === selected.path,
    );
    if (!file) {
      setSelected(undefined);
      setDiffLoading(false);
      return;
    }
    setDiffLoading(true);
    void (async () => {
      try {
        const result = await requestGit({
          action: 'diff',
          path: file.path,
          side: file.side,
          version: state.version,
        });
        if (current === diffRevision.current) {
          setDiff(result.diff || '');
          setNotice(result.notice || '');
        }
      } catch (reason) {
        if (current === diffRevision.current)
          setNotice(projectErrorMessage(reason));
      } finally {
        if (current === diffRevision.current) setDiffLoading(false);
      }
    })();
    return () => {
      diffRevision.current += 1;
    };
  }, [selected, state, active, requestGit]);
  const execute = async (request: ProjectGitRequest) => {
    if (acting.current) return;
    // A user action takes priority over a background status read. Ignore that
    // read's response so it cannot overwrite the mutation's newer snapshot.
    if (refreshing.current) {
      revision.current += 1;
      refreshing.current = false;
      setLoading(false);
    }
    const current = operationRevision.current;
    acting.current = true;
    if (request.action === 'commit' || request.action === 'push') {
      operationId.current = crypto.randomUUID();
      request = {...request,requestId:operationId.current};
      setOperation(request.action);
      setStopping(false);
    }
    setBusy(true);
    setActionError('');
    setReceipt('');
    try {
      const result = await requestGit(request);
      if (request.action === 'commit' && result.commit) {
        drafts.delete(draftKey);
        amendDrafts.delete(draftKey);
      }
      if (current !== operationRevision.current) return;
      if (result.state) setState(result.state);
      if (result.notice) setReceipt(result.notice);
      if (result.commit) {
        setMessage('');
        setAmend(false);
        setAmendHead(undefined);
        setReceipt(
          result.notice ||
            `Committed ${result.commit.slice(0, 7)}${result.pushed ? ' and pushed' : ''}`,
        );
      } else if (result.pushed)
        setReceipt(result.notice || 'Pushed successfully');
      if (result.stopped) setReceipt(result.notice || `${result.commit ? 'Commit saved. ' : ''}Git operation stopped.`);
      if (result.pushError)
        setActionError(`${result.commit ? 'Commit saved. ' : ''}Push failed: ${result.pushError}`);
    } catch (reason) {
      if (current === operationRevision.current) {
        setActionError(projectErrorMessage(reason));
        refreshAgain.current = true;
      }
    } finally {
      acting.current = false;
      if (current === operationRevision.current) {
        setBusy(false);
        operationId.current = undefined;
        setOperation(undefined);
        setStopping(false);
        if (refreshAgain.current) {
          refreshAgain.current = false;
          void refresh();
        }
      }
    }
  };
  const move = (side: GitSide, paths: string[]) => {
    if (state)
      void execute({
        action: side === 'staged' ? 'unstage' : 'stage',
        paths,
        version: state.version,
      });
  };
  const disabled = busy || partial || (loading && !state);
  const setDraft = (value: string) => {
    setMessage(value);
    drafts.set(draftKey, value);
  };
  const toggleAmend = async (enabled: boolean) => {
    cancelGeneration();
    const current = ++textRevision.current;
    if (!enabled) {
      setDraft(amendDrafts.get(draftKey)?.original || '');
      amendDrafts.delete(draftKey);
      setAmend(false);
      setAmendHead(undefined);
      return;
    }
    if (!state?.head) return;
    const original = message;
    setAmendLoading(true);
    setActionError('');
    try {
      const result = await requestGit({
        action: 'last-commit',
        version: state.indexVersion || state.version,
      });
      if (current !== textRevision.current || !result.head) return;
      amendDrafts.set(draftKey, { head: result.head, original });
      setAmendHead(result.head);
      setAmend(true);
      setDraft(result.message || '');
    } catch (reason) {
      if (current === textRevision.current)
        setActionError(projectErrorMessage(reason));
    } finally {
      setAmendLoading(false);
    }
  };
  const generate = async () => {
    if (!state || generating) return;
    const requestId = crypto.randomUUID();
    generation.current = requestId;
    const current = textRevision.current;
    setGenerating(true);
    setActionError('');
    try {
      const result = await requestGit({
        action: 'generate-message',
        requestId,
        version: state.indexVersion || state.version,
        amend,
        head: amendHead,
      });
      if (
        generation.current === requestId &&
        current === textRevision.current &&
        result.message
      )
        setDraft(result.message);
    } catch (reason) {
      if (generation.current === requestId && current === textRevision.current)
        setActionError(projectErrorMessage(reason));
    } finally {
      if (generation.current === requestId) {
        generation.current = undefined;
        setGenerating(false);
      }
    }
  };
  const contextAction = async (
    action: string,
    side: GitSide,
    files: ProjectGitFile[],
  ) => {
    if (action === 'source') {
      onSource(files[0].path);
      return;
    }
    if (!state || busy) return;
    if (action === 'stash' || action === 'discard') {
      await execute({
        action,
        side,
        paths: files
          .filter((file) => !file.restricted)
          .map((file) => file.path),
        version: state.version,
      });
      return;
    }
    if (action === 'save-patch') {
      await execute({
        action,
        side,
        path: files[0].path,
        version: state.version,
      });
      return;
    }
    const current = operationRevision.current;
    try {
      if (action === 'reveal' || action === 'trash') {
        if (action === 'trash') {
          const confirmed = await window.electron.browser.confirm({
            message: 'Move this file to Trash?',
            detail: files[0].path.slice(0, 900),
            confirm: 'Move to Trash',
          });
          if (
            !confirmed ||
            current !== operationRevision.current ||
            !contextActive.current
          )
            return;
        }
        await window.electron.siteDeveloper.files(sourceId, {
          action,
          path: files[0].path,
        });
        if (current === operationRevision.current) void refresh();
      } else {
        const result = await requestGit({
          action: action === 'history' ? 'history' : 'diff',
          side,
          path: files[0].path,
          version: state.version,
        });
        if (current !== operationRevision.current || !contextActive.current)
          return;
        if (action === 'history')
          setHistory({ path: files[0].path, entries: result.history || [] });
        else if (!result.diff || result.notice)
          setActionError(result.notice || 'No patch to copy.');
        else {
          await navigator.clipboard.writeText(result.diff);
          setReceipt('Patch copied.');
        }
      }
    } catch (reason) {
      if (current === operationRevision.current)
        setActionError(projectErrorMessage(reason));
    }
  };
  const commitScope =
    !!state &&
    !state.outsideStaged &&
    !state.conflicts &&
    !state.staged.some((file) => file.restricted);
  const amendValid = !amend || (!!amendHead && amendHead === state?.head);
  const totals = useMemo(() => {
    const changedFiles = new Map<string, string>();
    [...(state?.unstaged || []), ...(state?.staged || [])].forEach((file) =>
      changedFiles.set(file.path, file.status),
    );
    const result = { added: 0, modified: 0, removed: 0 };
    changedFiles.forEach((status) => {
      if (status === 'A' || status === '?') result.added += 1;
      else if (status === 'D') result.removed += 1;
      else result.modified += 1;
    });
    return result;
  }, [state?.staged, state?.unstaged]);
  const canCommit =
    (!!state?.staged.length || amend) &&
    commitScope &&
    amendValid &&
    !!message.trim() &&
    !disabled &&
    !amendLoading &&
    !generating;
  return (
    <div className="developer-git" aria-label="Git">
      <div className="developer-git-toolbar" data-project-heading={!!toolbarHeading || undefined}>
        {toolbarHeading}
        {state ? <DeveloperRepositoryActions showPullRequestButton={false} onPullRequests={onPullRequests} state={state} active={active} disabled={disabled}
          requestGit={requestGit} onChanged={() => void refresh(true)} onError={setActionError}
          onHistory={(path, entries) => setHistory({ path, entries })} /> : <div className="developer-git-branch"><GitBranch size={15} /><strong>Git</strong></div>}
        <IconButton
          type="button"
          variant="ghost"
          size="1"
          color="gray"
          disabled={disabled}
          title="Refresh Git"
          aria-label="Refresh Git"
          onClick={() => void refresh(true)}
        >
          <RefreshCw size={15} className={loading || partial ? 'loading-spinner' : ''} />
        </IconButton>
        <IconButton
          type="button"
          variant="ghost"
          size="1"
          color="gray"
          disabled={disabled || !state?.remote || !state.branch}
          title="Push"
          aria-label="Push"
          onClick={() =>
            state && void execute({ action: 'push', version: state.version })
          }
        >
          <Upload size={15} />
        </IconButton>
      </div>
      {(actionError || error) && (
        <div role="alert" className="developer-git-notice developer-git-error">
          <span>{actionError || error}</span>
          <IconButton type="button" variant="ghost" size="1" color="gray"
            title="Dismiss error" aria-label="Dismiss Git error"
            onClick={() => { setActionError(''); setError(''); }}>
            <X size={14} />
          </IconButton>
        </div>
      )}
      {receipt && (
        <p role="status" className="developer-git-receipt">
          {receipt}
        </p>
      )}
      {state?.outsideStaged ? (
        <p className="developer-git-notice">
          {state.outsideStaged} staged files are outside this folder. Link the
          repository root to commit.
        </p>
      ) : null}
      {state?.conflicts && (
        <p className="developer-git-notice">
          Resolve merge conflicts before committing.
        </p>
      )}
      {!state ? (
        <div role={loading || partial ? 'status' : undefined}>
          <EmptyState
            icon={loading || partial ? <LoaderCircle size={16} className="loading-spinner" /> : undefined}
            title={loading || partial ? 'Loading changes…' : 'Git unavailable'}
            description={
              loading || partial
                ? ''
                : 'Open a folder with a Git repository and ensure Git is installed.'
            }
            action={
              loading || partial
                ? undefined
                : { label: 'Retry', onClick: () => void refresh(true) }
            }
          />
        </div>
      ) : (
        <DeveloperGitCommitLayout
          preview={
            <>
              <DeveloperGitWorkspace
                changes={
                  <DeveloperGitTree
                    state={state}
                    busy={disabled}
                    onSelect={select}
                    onAction={(action, side, files) => {
                      void contextAction(action, side, files);
                    }}
                    onMove={move}
                  />
                }
                preview={
                  selected ? (
                    <section
                      className="developer-git-preview"
                      aria-label="File diff"
                    >
                      <header>
                        <span title={selected.path}>{selected.path}</span>
                        <small>
                          {editing
                            ? 'Working file'
                            : selected.side === 'staged'
                              ? 'Staged'
                              : 'Unstaged'}
                        </small>
                        {selected.status !== 'D' && !selected.restricted && (
                          <IconButton
                            size="1"
                            variant="ghost"
                            color="gray"
                            aria-label={
                              editing ? 'Show diff' : 'Edit working file'
                            }
                            title={editing ? 'Show diff' : 'Edit working file'}
                            aria-pressed={editing}
                            onClick={() => setEditing((value) => !value)}
                          >
                            <FilePenLine size={15} />
                          </IconButton>
                        )}
                        <DropdownMenu.Root>
                          <DropdownMenu.Trigger>
                            <IconButton
                              type="button"
                              variant="ghost"
                              color="gray"
                              size="1"
                              title="Diff layout"
                              aria-label="Diff layout"
                            >
                              <Columns2 size={15} />
                            </IconButton>
                          </DropdownMenu.Trigger>
                          <PanelDropdownContent size="1">
                            <DropdownMenu.RadioGroup
                              value={diffMode}
                              onValueChange={(value) => {
                                const mode =
                                  value === 'split' ? 'split' : 'unified';
                                setDiffMode(mode);
                                localStorage.setItem(diffModeKey, mode);
                              }}
                            >
                              <DropdownMenu.RadioItem value="unified">
                                Combined
                              </DropdownMenu.RadioItem>
                              <DropdownMenu.RadioItem value="split">
                                Side by side
                              </DropdownMenu.RadioItem>
                            </DropdownMenu.RadioGroup>
                          </PanelDropdownContent>
                        </DropdownMenu.Root>
                        <IconButton
                          type="button"
                          variant="ghost"
                          color="gray"
                          size="1"
                          aria-label="Close diff"
                          onClick={() => setSelected(undefined)}
                        >
                          <X size={14} />
                        </IconButton>
                      </header>
                      {editing ? (
                        <Suspense
                          fallback={<p role="status">Opening editor…</p>}
                        >
                          <FileEditor
                            sourceId={sourceId}
                            projectName={
                              projectPath.split('/').pop() || 'Project'
                            }
                            projectPath={projectPath}
                            previewOnly
                            openFileRequest={editorRequest}
                          />
                        </Suspense>
                      ) : diffLoading && !diff ? (
                        <p role="status">Loading diff…</p>
                      ) : notice ? (
                        <p role="status">{notice}</p>
                      ) : (
                        <Suspense fallback={<p role="status">Loading diff…</p>}>
                          <Diff text={diff} mode={diffMode} onError={setActionError}
                            scopeKey={`${sourceId}:${projectPath}:${selected.side}:${selected.path}:${state.version}:${disabled}:${active}`}
                            actions={[
                              { label: 'Open in editor', disabled: selected.status === 'D' || !!selected.restricted, run: () => setEditing(true) },
                              { label: selected.side === 'staged' ? 'Unstage file' : 'Stage file', disabled: disabled || !!selected.restricted, run: () => move(selected.side, [selected.path]) },
                            ]}
                          />
                        </Suspense>
                      )}
                    </section>
                  ) : null
                }
              />
              {!state.staged.length && !state.unstaged.length && (
                <p className="developer-git-clean">Working tree is clean</p>
              )}
            </>
          }
          commit={
            <div className="developer-git-commit">
              <div className="developer-git-message-toolbar">
                <label>
                  <Checkbox
                    size="1"
                    checked={amend}
                    disabled={disabled || amendLoading || !state.head}
                    onCheckedChange={(value) =>
                      void toggleAmend(value === true)
                    }
                  />{' '}
                  Amend
                </label>
                <Button
                  type="button"
                  size="1"
                  variant="ghost"
                  color="gray"
                  disabled={
                    disabled ||
                    amendLoading ||
                    !commitScope ||
                    !amendValid ||
                    (!amend && !state.staged.length)
                  }
                  title="Send staged changes and repository commit guidance to your selected AI provider. Review the result before committing."
                  className="developer-git-generate"
                  aria-label={
                    generating ? 'Cancel generation' : 'Generate message'
                  }
                  onClick={() =>
                    generating ? cancelGeneration() : void generate()
                  }
                >
                  <Sparkles size={12} />
                  <span>{generating ? 'Cancel' : 'Generate'}</span>
                </Button>
                <span
                  className="developer-git-summary"
                  aria-label={`${totals.added} added, ${totals.modified} modified, ${totals.removed} removed files`}
                  title="Changed files in this folder, counted once across Staged and Unstaged"
                >
                  {!!totals.added && (
                    <span className="added" title={`${totals.added} added files`}>
                      <b>+{totals.added}</b>
                      <span> added</span>
                    </span>
                  )}
                  {!!totals.modified && (
                    <span className="modified" title={`${totals.modified} modified files`}>
                      <b>~{totals.modified}</b>
                      <span> modified</span>
                    </span>
                  )}
                  {!!totals.removed && (
                    <span className="removed" title={`${totals.removed} removed files`}>
                      <b>−{totals.removed}</b>
                      <span> removed</span>
                    </span>
                  )}
                </span>
              </div>
              {amend && (
                <p className="developer-git-amend-note" role="status">
                  {amendValid
                    ? 'Rewrites the last commit. Pushed commits may require a history rewrite to push again.'
                    : 'The last commit changed. Clear Amend and select it again to review the new commit.'}
                </p>
              )}
              <textarea
                aria-label="Commit message"
                placeholder="Commit message"
                value={message}
                disabled={busy || amendLoading}
                maxLength={10000}
                onChange={(event) => {
                  textRevision.current += 1;
                  cancelGeneration();
                  setDraft(event.target.value);
                }}
              />
              <div className="developer-git-footer">
                <Button
                  type="button"
                  title="Commit"
                  size="1"
                  variant="soft"
                  disabled={!canCommit}
                  onClick={() =>
                    void execute({
                      action: 'commit',
                      message,
                      version: state.indexVersion || state.version,
                      amend,
                      head: amendHead,
                    })
                  }
                >
                  <span>Commit</span>
                </Button>
                <Button
                  type="button"
                  title="Commit and Push"
                  size="1"
                  variant="ghost"
                  color="gray"
                  disabled={!canCommit || !state.remote || !state.branch}
                  onClick={() =>
                    void execute({
                      action: 'commit',
                      message,
                      version: state.indexVersion || state.version,
                      amend,
                      head: amendHead,
                      push: true,
                    })
                  }
                >
                  <span>Commit and Push</span>
                </Button>
                {(busy || loading) && <span className="developer-git-operation" role="status">
                  {!busy && <LoaderCircle size={12} className="loading-spinner" aria-hidden="true" />}
                  {operation && <IconButton type="button" variant="ghost" size="1" color="gray"
                    aria-label="Stop Git operation" title="Stop operation" disabled={stopping} onClick={stopOperation}>
                    <X size={14} />
                  </IconButton>}
                  {stopping ? 'Stopping…' : operation === 'commit' ? 'Committing…' : operation === 'push' ? 'Pushing…' : busy ? 'Working…' : 'Loading…'}
                </span>}
              </div>
            </div>
          }
        />
      )}
      <Dialog.Root
        open={!!history}
        onOpenChange={(open) => {
          if (!open) setHistory(undefined);
        }}
      >
        <PanelDialogContent size="2" maxWidth="600px">
          <PanelDialogHeader
            title="Git history"
            actions={
              <Dialog.Close>
                <IconButton
                  variant="ghost"
                  color="gray"
                  size="1"
                  aria-label="Close Git history"
                >
                  <X size={16} />
                </IconButton>
              </Dialog.Close>
            }
          />
          <Dialog.Description>{history?.path}</Dialog.Description>
          {history?.entries.length ? (
            <ol className="developer-git-history">
              {history.entries.map((entry) => (
                <li key={entry.hash}>
                  <strong>{entry.subject}</strong>
                  <span>
                    {entry.author} · {new Date(entry.date).toLocaleDateString()}
                  </span>
                  <code>{entry.hash.slice(0, 8)}</code>
                </li>
              ))}
            </ol>
          ) : (
            <p>No commits yet.</p>
          )}
        </PanelDialogContent>
      </Dialog.Root>
    </div>
  );
}
