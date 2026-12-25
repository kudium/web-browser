import type { DeveloperMenuItem } from './developerContextMenu';
import {
  KeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  Fragment,
} from 'react';
import { createPortal } from 'react-dom';
import { Button, DropdownMenu, IconButton, Popover } from '@radix-ui/themes';
import {
  Folder,
  FolderPlus,
  Files,
  FileJson,
  FileText,
  PanelTop,
  Terminal,
  Code2,
  FilePenLine,
  GitBranch,
  GitPullRequest,
  Link as LinkIcon,
  ArrowUpRight,
  MoreHorizontal,
  ChevronDown,
  AlertTriangle,
  Copy,
  Check,
} from 'lucide-react';
import { developerProjectStore } from '../../browser/developerProjectStore';
import { PanelDropdownContent, PanelPopoverContent } from './PanelDialog';
import type {
  ProjectAction,
  DeveloperProject,
  ProjectEditors,
} from '../../browser/developerProject';
import { DeveloperGit } from './DeveloperGit';
import { DeveloperPullRequests } from './DeveloperPullRequests';
import { DeveloperFiles } from './DeveloperFiles';
import { RenderErrorBoundary } from './RenderErrorBoundary';
import { DeveloperScripts } from './DeveloperScripts';
import { projectErrorMessage } from '../../browser/developerProject';

export function DeveloperProjectSection({
  sourceId,
  active,
  onOpenTerminal = () => {},
  onProjectChange = () => {},
  onProjectLinked = () => {},
  view,
  onViewChange,
  settingsOnly = false,
  onOpenDeveloper = () => {},
  aiAlias,
  railHost,
}: {
  sourceId: string;
  active: boolean;
  onOpenTerminal?: () => void;
  onProjectChange?: () => void;
  onProjectLinked?: () => void;
  view?: 'pages' | 'files' | 'git' | 'pulls';
  onViewChange?: (next: 'pages' | 'files' | 'git' | 'pulls') => void;
  settingsOnly?: boolean;
  onOpenDeveloper?: () => void;
  aiAlias?: string;
  railHost?: HTMLElement | null;
}) {
  const pagesButton = useRef<HTMLButtonElement>(null);
  const filesButton = useRef<HTMLButtonElement>(null);
  const gitButton = useRef<HTMLButtonElement>(null);
  const [localView, setLocalView] = useState<
    'pages' | 'files' | 'git' | 'pulls'
  >('pages');
  const currentView = view ?? localView;
  const filesOpen = currentView === 'files';
  const pullsButton = useRef<HTMLButtonElement>(null);
  const pullsOpen = currentView === 'pulls';
  const [pullsVisited, setPullsVisited] = useState(false);
  useEffect(() => {
    if (pullsOpen) setPullsVisited(true);
  }, [pullsOpen]);
  const gitOpen = currentView === 'git';
  const [gitVisited, setGitVisited] = useState(false);
  const [sourceRequest, setSourceRequest] = useState<{
    path: string;
    token: number;
  }>();
  useEffect(() => {
    if (gitOpen) setGitVisited(true);
  }, [gitOpen]);
  const selectView = (next: 'pages' | 'files' | 'git' | 'pulls') => {
    if (onViewChange) onViewChange(next);
    else setLocalView(next);
  };
  const setFilesOpen = (open: boolean) => {
    if (onViewChange) onViewChange(open ? 'files' : 'pages');
    else setLocalView(open ? 'files' : 'pages');
  };
  useLayoutEffect(() => developerProjectStore.retain(sourceId), [sourceId]);
  const subscribe = useCallback(
    (listener: () => void) =>
      active ? developerProjectStore.subscribe(sourceId, listener) : () => {},
    [sourceId, active],
  );
  const snapshot = useSyncExternalStore(subscribe, () =>
    developerProjectStore.getSnapshot(sourceId),
  );
  const { project, loading } = snapshot;
  const [busy, setBusy] = useState(false);
  const [fileRefreshToken, setFileRefreshToken] = useState(0);
  const [actionError, setError] = useState('');
  const error =
    actionError || (snapshot.error ? projectErrorMessage(snapshot.error) : '');
  const [editors, setEditors] = useState<ProjectEditors>({ editors: [] });
  const [editorLoading, setEditorLoading] = useState(false);
  const editorsLoaded = useRef(false);
  const editorRequest = useRef(0);
  const editorsPending = useRef(false);
  const revision = useRef(0);
  const acting = useRef(false);
  const [copiedAlias, setCopiedAlias] = useState<string>();
  useEffect(() => {
    revision.current += 1;
    setError('');
    setEditorLoading(false);
    editorsPending.current = false;
    editorRequest.current += 1;
    setBusy(false);
    acting.current = false;
    return () => {
      revision.current += 1;
    };
  }, [sourceId, active]);
  useEffect(() => {
    if (
      !loading &&
      !project &&
      (view === 'files' || view === 'git' || view === 'pulls')
    )
      onViewChange?.('pages');
  }, [loading, project, view, onViewChange]);
  const navigateViews = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (
      !onViewChange ||
      ![
        'ArrowLeft',
        'ArrowRight',
        'ArrowUp',
        'ArrowDown',
        'Home',
        'End',
      ].includes(event.key)
    )
      return;
    event.preventDefault();
    const choices = ['files', 'pages', 'git', 'pulls'] as const;
    const index = choices.indexOf(currentView);
    const nextIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? 3
          : (index + (['ArrowLeft', 'ArrowUp'].includes(event.key) ? 3 : 1)) %
            4;
    const next = choices[nextIndex];
    if (next !== 'pages' && (busy || !project?.available)) return;
    selectView(next);
    [filesButton, pagesButton, gitButton, pullsButton][
      nextIndex
    ].current?.focus();
  };
  const refreshEditors = async (choose?: true) => {
    if (editorsPending.current) return;
    const request = ++editorRequest.current;
    const scope = revision.current;
    editorsPending.current = true;
    setEditorLoading(true);
    try {
      const result = await window.electron.siteDeveloper.editors(choose);
      if (request === editorRequest.current && scope === revision.current) {
        setEditors(result);
        editorsLoaded.current = true;
      }
    } catch {
      if (request === editorRequest.current && scope === revision.current)
        setError('Could not load editors. Try again or choose an application.');
    } finally {
      if (request === editorRequest.current) {
        editorsPending.current = false;
        if (scope === revision.current) setEditorLoading(false);
      }
    }
  };
  const perform = async (
    action: ProjectAction,
    editorId?: string,
    folderPath?: string,
  ) => {
    if (acting.current) return;
    const request = revision.current;
    acting.current = true;
    setBusy(true);
    setError('');
    try {
      const value = await window.electron.siteDeveloper.project(
        sourceId,
        action,
        editorId,
        ...(folderPath === undefined ? [] : [folderPath]),
      );
      if (request === revision.current) {
        developerProjectStore.set(sourceId, value);
        if (action === 'link' || action === 'workspace' || action === 'get')
          setFileRefreshToken((token) => token + 1);
        if (
          (action === 'link' || action === 'workspace') &&
          value?.available &&
          value.path !== project?.path
        ) {
          onProjectChange();
          setFilesOpen(true);
          onProjectLinked();
        } else if (action === 'unlink') {
          setFilesOpen(false);
          onProjectChange();
        }
        if (action === 'editor' && editorId)
          setEditors((previous) => ({ ...previous, preferred: editorId }));
      }
    } catch (reason) {
      if (request === revision.current) setError(projectErrorMessage(reason));
    } finally {
      if (request === revision.current) {
        acting.current = false;
        setBusy(false);
      }
    }
  };
  const editorControl = project && (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        <Button
          type="button"
          size="1"
          variant="ghost"
          color="gray"
          disabled={busy || !project.available}
          title="Choose an editor"
          aria-label="Editor"
        >
          <FilePenLine size={14} />
          <span className="developer-project-action-label">Editor</span>
          <ChevronDown size={12} />
        </Button>
      </DropdownMenu.Trigger>
      <PanelDropdownContent size="1">
        <DropdownMenu.Label>Open project in</DropdownMenu.Label>
        <DropdownMenu.Item
          disabled={editorLoading}
          onSelect={(event) => {
            event.preventDefault();
            void refreshEditors();
          }}
        >
          {editorsLoaded.current ? 'Refresh editors' : 'Find editors'}
        </DropdownMenu.Item>
        {editorLoading && (
          <DropdownMenu.Item disabled>Finding editors…</DropdownMenu.Item>
        )}
        {!editorLoading &&
          editors.editors.map((editor) => (
            <DropdownMenu.CheckboxItem
              key={editor.id}
              checked={editor.id === editors.preferred}
              onSelect={() => perform('editor', editor.id)}
            >
              {editor.icon ? (
                <img
                  className="developer-editor-icon"
                  src={editor.icon}
                  alt=""
                  aria-hidden="true"
                />
              ) : (
                <Code2 size={16} aria-hidden="true" />
              )}
              {editor.name}
            </DropdownMenu.CheckboxItem>
          ))}
        {!editorLoading && !editors.editors.length && (
          <DropdownMenu.Item disabled>No editors found</DropdownMenu.Item>
        )}
        <DropdownMenu.Separator />
        <DropdownMenu.Item
          disabled={editorLoading}
          onSelect={() => refreshEditors(true)}
        >
          <FolderPlus size={16} aria-hidden="true" />
          Choose application…
        </DropdownMenu.Item>
      </PanelDropdownContent>
    </DropdownMenu.Root>
  );
  const projectControls = project && (
    <div className="developer-project-management">
      {(project.workspacePending ||
        project.workspaceError ||
        project.instructionsNotice ||
        !project.available) && (
        <Popover.Root>
          <Popover.Trigger>
            <IconButton
              type="button"
              variant="ghost"
              color={
                project.workspacePending && !project.workspaceError
                  ? 'gray'
                  : 'amber'
              }
              size="1"
              className={`developer-project-warning${project.workspacePending && !project.workspaceError ? ' developer-project-pending' : ''}`}
              aria-label={
                project.workspacePending && !project.workspaceError
                  ? 'Review project changes'
                  : 'Project needs attention'
              }
              title={
                project.workspacePending && !project.workspaceError
                  ? 'Review project changes'
                  : 'Project needs attention'
              }
            >
              <AlertTriangle size={15} aria-hidden="true" />
            </IconButton>
          </Popover.Trigger>
          <PanelPopoverContent
            size="1"
            align="end"
            className="developer-project-status"
          >
            <strong>
              {project.workspacePending && !project.workspaceError
                ? 'Project configuration'
                : 'Project needs attention'}
            </strong>
            <p role="status">
              {project.workspaceError?.message ||
                (project.workspacePending
                  ? 'Workspace configuration changed.'
                  : undefined) ||
                project.instructionsNotice ||
                'The linked folder is unavailable. Choose its new location to reconnect it.'}
            </p>
            {project.workspaceError && !settingsOnly && (
              <Popover.Close>
                <Button
                  size="1"
                  variant="soft"
                  color="gray"
                  onClick={() => {
                    setSourceRequest((previous) => ({
                      path: 'kudium.workspace.json',
                      token: (previous?.token || 0) + 1,
                    }));
                    selectView('files');
                  }}
                >
                  Open JSON
                </Button>
              </Popover.Close>
            )}
            {project.folderAccessBlocked &&
              project.permissionsSettingsAvailable && (
                <Button
                  size="1"
                  variant="soft"
                  color="gray"
                  disabled={busy}
                  onClick={() => perform('folder-permissions')}
                >
                  Open System Settings
                </Button>
              )}
            {!project.workspaceError && (
              <Popover.Close>
                <Button
                  type="button"
                  size="1"
                  variant="soft"
                  color="gray"
                  disabled={busy}
                  onClick={() =>
                    perform(
                      project.folderAccessBlocked
                        ? 'get'
                        : project.workspacePending
                          ? 'review-workspace'
                          : 'link',
                    )
                  }
                >
                  {project.folderAccessBlocked
                    ? 'Retry'
                    : project.available
                      ? project.workspacePending
                        ? 'Review changes…'
                        : 'Review folder…'
                      : 'Choose folder…'}
                </Button>
              </Popover.Close>
            )}
          </PanelPopoverContent>
        </Popover.Root>
      )}
      <DropdownMenu.Root>
        <DropdownMenu.Trigger>
          <IconButton
            variant="ghost"
            color="gray"
            size="1"
            disabled={busy}
            aria-label="Project options"
            title={`${project.name} · ${project.path}`}
          >
            <MoreHorizontal size={16} />
          </IconButton>
        </DropdownMenu.Trigger>
        <PanelDropdownContent size="1">
          {settingsOnly && <>
            {!project.managed && <DropdownMenu.Item disabled={busy} onSelect={() => perform('workspace')}>Use Kudium Workspace</DropdownMenu.Item>}
            <DropdownMenu.Item disabled={busy} onSelect={() => perform('link')}>Change folder…</DropdownMenu.Item>
            <DropdownMenu.Item disabled={busy} onSelect={() => perform('unlink')}>Unlink project</DropdownMenu.Item>
            <DropdownMenu.Separator />
          </>}
          <DropdownMenu.Item
            disabled={busy || !project.available}
            onSelect={() => perform('terminal')}
          >
            Open system terminal
          </DropdownMenu.Item>
        </PanelDropdownContent>
      </DropdownMenu.Root>
    </div>
  );
  const projectHeading = project && (
    <div className="developer-project-heading">
      {!railHost && <Folder size={18} aria-hidden="true" />}
      <div className="developer-project-copy">
        <strong title={project.path}>{project.name}</strong>
        {aiAlias && !settingsOnly && (
          <div className="developer-project-alias">
            <span title={`AI alias: @${aiAlias}`}>@{aiAlias}</span>
            <button
              type="button"
              aria-label={`Copy AI alias @${aiAlias}`}
              title={copiedAlias === aiAlias ? 'Copied' : 'Copy AI alias'}
              onClick={() => {
                navigator.clipboard
                  .writeText(`@${aiAlias}`)
                  .then(() => setCopiedAlias(aiAlias))
                  .catch(() => setError('Could not copy the AI alias.'));
              }}
            >
              {copiedAlias === aiAlias ? (
                <Check size={12} />
              ) : (
                <Copy size={12} />
              )}
            </button>
          </div>
        )}
        {settingsOnly && (
          <nav
            className="developer-project-breadcrumbs"
            aria-label="Project directory"
            title={project.path}
          >
            {(
              project.managed ? [{name:'Files',path:project.path}] : project.breadcrumbs || [
                { name: project.path, path: project.path },
              ]
            ).map((crumb, index) => (
              <span className="developer-project-crumb" key={crumb.path}>
                {index > 0 && (
                  <span
                    className="developer-project-crumb-divider"
                    aria-hidden="true"
                  >
                    ›
                  </span>
                )}
                <button
                  type="button"
                  disabled={busy || !project.available}
                  title={`Open ${crumb.path}`}
                  onClick={() => perform('folder', undefined, crumb.path)}
                >
                  {crumb.name}
                </button>
              </span>
            ))}
          </nav>
        )}
      </div>
      {settingsOnly && projectControls}
    </div>
  );
  const projectLinks: NonNullable<DeveloperProject['links']> = project?.links
    ?.length
    ? project.links
    : project?.repository
      ? [{ id: 'repository', label: 'Repository', url: project.repository }]
      : [];
  const navigation = project && (
    <>
      <div
        className={onViewChange ? 'developer-project-views' : undefined}
        role={onViewChange ? 'group' : undefined}
        aria-label={onViewChange ? 'Developer view' : undefined}
      >
        <Button
          type="button"
          size="1"
          variant="ghost"
          color="gray"
          disabled={busy || !project.available}
          ref={filesButton}
          aria-expanded={filesOpen}
          onKeyDown={navigateViews}
          aria-pressed={view === undefined ? undefined : filesOpen}
          aria-controls="developer-project-files"
          aria-label="Files"
          title="Files"
          onClick={() => setFilesOpen(onViewChange ? true : !filesOpen)}
        >
          <Files size={16} />
          <span className="developer-project-view-label">Files</span>
        </Button>
        {onViewChange && (
          <Button
            type="button"
            size="1"
            variant="ghost"
            ref={pagesButton}
            color="gray"
            aria-pressed={currentView === 'pages'}
            aria-label="Pages"
            title="Pages and hooks"
            onKeyDown={navigateViews}
            onClick={() => setFilesOpen(false)}
          >
            <PanelTop size={16} />
            <span className="developer-project-view-label">Pages</span>
          </Button>
        )}

        <Button
          type="button"
          size="1"
          variant={gitOpen ? 'soft' : 'ghost'}
          color="gray"
          disabled={busy || !project.available}
          ref={gitButton}
          onKeyDown={navigateViews}
          onClick={() => selectView(gitOpen ? 'pages' : 'git')}
          title="Git changes"
          aria-label="Git changes"
          aria-pressed={gitOpen}
        >
          <GitBranch size={14} aria-hidden="true" />
          <span className="developer-project-action-label">Git</span>
        </Button>
        <Button
          type="button"
          size="1"
          variant={pullsOpen ? 'soft' : 'ghost'}
          color="gray"
          disabled={busy || !project.available}
          ref={pullsButton}
          onKeyDown={navigateViews}
          onClick={() => selectView('pulls')}
          title="Pull requests"
          aria-label="Pull requests"
          aria-pressed={pullsOpen}
        >
          <GitPullRequest size={14} aria-hidden="true" />
          <span className="developer-project-action-label">PRs</span>
        </Button>
      </div>
      <div className="developer-project-launchers">
        <Button
          type="button"
          size="1"
          variant="ghost"
          color="gray"
          disabled={busy || !project.available}
          aria-label="Terminal"
          title="Terminal"
          onClick={onOpenTerminal}
        >
          <Terminal size={14} />
          <span className="developer-project-action-label">Terminal</span>
        </Button>
        <DeveloperScripts
          sourceId={sourceId}
          disabled={busy || !project.available}
          onRun={onOpenTerminal}
        />
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            <Button
              type="button"
              size="1"
              variant="ghost"
              color="gray"
              disabled={busy || !project.available}
              title="Project links"
              aria-label="Project links"
            >
              <LinkIcon size={14} aria-hidden="true" />
              <span className="developer-project-action-label">Links</span>
            </Button>
          </DropdownMenu.Trigger>
          <PanelDropdownContent
            size="1"
            className="developer-project-links-menu"
          >
            {projectLinks.map((link, index, links) => (
              <Fragment key={link.id}>
                {index > 0 && !link.path && links[index - 1].path && (
                  <DropdownMenu.Separator />
                )}
                <DropdownMenu.Item
                  onSelect={() => {
                    if (link.path && !settingsOnly) {
                      setSourceRequest((previous) => ({
                        path: link.path!,
                        token: (previous?.token || 0) + 1,
                      }));
                      selectView('files');
                    } else perform('open-link', link.id);
                  }}
                  title={link.path || link.url}
                >
                  {link.path ? (
                    link.path.endsWith('.json') ? (
                      <FileJson size={14} aria-hidden="true" />
                    ) : (
                      <FileText size={14} aria-hidden="true" />
                    )
                  ) : (
                    <GitBranch size={14} aria-hidden="true" />
                  )}
                  <span className="developer-project-link-label">
                    {link.label}
                  </span>
                </DropdownMenu.Item>
              </Fragment>
            ))}
            {!projectLinks.length && (
              <DropdownMenu.Item disabled>No project links</DropdownMenu.Item>
            )}
          </PanelDropdownContent>
        </DropdownMenu.Root>

        {editorControl}
        {projectControls}
      </div>
    </>
  );
  return (
    <section
      className={`developer-project${
        settingsOnly ? ' group-project-folder' : ''
      }${filesOpen ? ' developer-project-files-open' : ''}${gitOpen ? ' developer-project-git-open' : ''}${pullsOpen ? ' developer-project-pulls-open' : ''}`}
      aria-label="Linked project"
      aria-busy={busy || loading}
    >
      {settingsOnly && (
        <div className="group-project-folder-header">
          <strong>Project folder</strong>
          <Button
            type="button"
            size="1"
            variant="ghost"
            color="gray"
            onClick={onOpenDeveloper}
          >
            <Code2 size={15} aria-hidden="true" />
            Open Developer
            <ArrowUpRight size={13} aria-hidden="true" />
          </Button>
        </div>
      )}
      {loading && (
        <p className="developer-sidebar-feedback">Loading project…</p>
      )}
      {!loading && project && (
        <>
          <div
            className={settingsOnly ? undefined : 'developer-project-toolbar'}
          >
            {settingsOnly && projectHeading}
            {!settingsOnly && (
              <div className="developer-project-actions">
                {!filesOpen && !gitOpen && !pullsOpen && projectHeading}
                {railHost ? createPortal(navigation, railHost) : navigation}
              </div>
            )}
          </div>
          {!settingsOnly && (gitVisited || gitOpen) && (
            <div id="developer-project-git" hidden={!gitOpen}>
              <RenderErrorBoundary
                key={`git:${sourceId}:${project.path}`}
                label="Git changes"
              >
                <DeveloperGit
                  sourceId={sourceId}
                  projectPath={project.path}
                  toolbarHeading={projectHeading}
                  onPullRequests={() => selectView('pulls')}
                  active={active && gitOpen}
                  onSource={(path) => {
                    setSourceRequest((previous) => ({
                      path,
                      token: (previous?.token || 0) + 1,
                    }));
                    selectView('files');
                  }}
                />
              </RenderErrorBoundary>
            </div>
          )}
          {!settingsOnly && (pullsVisited || pullsOpen) && (
            <div id="developer-project-pulls" hidden={!pullsOpen}>
              <RenderErrorBoundary label="Pull requests">
                <DeveloperPullRequests
                  sourceId={sourceId}
                  active={active && pullsOpen}
                  toolbarHeading={projectHeading}
                />
              </RenderErrorBoundary>
            </div>
          )}
          {!settingsOnly && filesOpen && (
            <div id="developer-project-files">
              <RenderErrorBoundary
                key={`${sourceId}:${project.path}`}
                label="Project files"
                recovery={
                  <button type="button" onClick={() => setFilesOpen(false)}>
                    Return to pages
                  </button>
                }
              >
                <DeveloperFiles
                  toolbarHeading={projectHeading}
                  projectMenu={() =>
                    [
                      {
                        label: 'Show folder',
                        disabled: busy || !project.available,
                        run: () => perform('folder'),
                      },
                      {
                        label: 'Change folder…',
                        disabled: busy,
                        run: () => perform('link'),
                      },
                      ...(!project.managed ? [{
                        label: 'Use Kudium Workspace',
                        disabled: busy,
                        run: () => perform('workspace'),
                      }] : []),
                      { separator: true },
                      {
                        label: 'Unlink project',
                        disabled: busy,
                        run: () => perform('unlink'),
                      },
                    ] satisfies DeveloperMenuItem[]
                  }
                  refreshToken={fileRefreshToken}
                  sourceId={sourceId}
                  compactHeader
                  projectName={project.name}
                  projectPath={project.path}
                  openFileRequest={sourceRequest}
                  onOpenTerminal={onOpenTerminal}
                />
              </RenderErrorBoundary>
            </div>
          )}
        </>
      )}
      {!loading && !project && (
        <div className="developer-project-empty">
          <div>
            {!settingsOnly && <strong>Project folder</strong>}
            <p>
              Use a folder managed by Kudium or link an existing project.
            </p>
          </div>
          <div className="workspace-link-actions">
          <Button type="button" variant="soft" disabled={busy} onClick={() => perform('workspace')}>
            Use Kudium Workspace
          </Button>
          <Button
            type="button"
            size="2"
            color="gray"
            variant="soft"
            disabled={busy}
            onClick={() => perform('link')}
          >
            <FolderPlus size={17} aria-hidden="true" />
            {busy ? 'Linking…' : 'Link Folder'}
          </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="developer-project-notice">
          {error}
        </p>
      )}
    </section>
  );
}
