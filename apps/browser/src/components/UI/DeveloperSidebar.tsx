import {
  readDeveloperViews,
  setDeveloperView,
  watchDeveloperViews,
} from '../../browser/developerViews';
import {
  AssistantPanelWindowContext,
  useAssistantPanelVisible,
} from './AssistantPanelContext';
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  Search,
  Settings2,
  ChevronRight,
  ChevronDown,
  Plus,
  Pencil,
  Play,
} from 'lucide-react';
import { TextField, IconButton, Switch } from '@radix-ui/themes';
import { HookIcon } from './HookIcon';
import { AppIcon } from './AppIcon/AppIcon';
import { AssistantPageHeader } from './AssistantPageHeader';
import { ChromeIconButton } from './ChromeIconButton';
import { GroupPicker } from './GroupPicker';
import { EmptyState } from './EmptyState';
import { useAppList } from '../../utils/hooks/useAppList';
import { ScreenManager } from '../../utils/AppManager';
import { lockedGroup, useGroupAccess } from '../../utils/groupAccess';
import { aiGroupId } from '../../browser/aiGroups';
import { browser } from '../../browser/client';
import { developerPagesStore } from '../../browser/developerPagesStore';
import { DeveloperProjectSection } from './DeveloperProjectSection';
import { DeveloperTerminal } from './DeveloperTerminal';
import { projectErrorMessage } from '../../browser/developerProject';
import { developerProjectStore } from '../../browser/developerProjectStore';
import { FolderOpen } from 'lucide-react';

export function DeveloperSidebar({
  active: requestedActive,
  openTerminalRequest,
  focusedTabId,
  onFocusTab,
  onTabContextMenu,
  onGroupContextMenu,
  onManageGroup,
}: {
  active: boolean;
  openTerminalRequest?: { groupId: string };
  focusedTabId?: string;
  onFocusTab?: (id: string) => void;
  onTabContextMenu?: (id: string) => void;
  onGroupContextMenu?: (id: string) => void;
  onManageGroup?: (id: string) => void;
}) {
  const panelVisible = useAssistantPanelVisible();
  const floating = useContext(AssistantPanelWindowContext)?.floating;
  const active = requestedActive && panelVisible;
  const { appList } = useAppList();
  const access = useGroupAccess();
  const tabsById = useMemo(
    () => new Map(appList.map((tab) => [tab.id, tab])),
    [appList],
  );
  const options = useMemo(() => {
    const seen = new Set<string>();
    return appList
      .filter((tab) => {
        const id = aiGroupId(tab);
        if (tab.archived || lockedGroup(tab, access) || seen.has(id))
          return false;
        seen.add(id);
        return true;
      })
      .map((tab) => ({
        id: aiGroupId(tab),
        name: tab.sessionName || tab.name,
        detail: `@${tab.sessionSlug || ''}`,
        group: tab,
      }));
  }, [appList, access]);
  const [selected, setSelected] = useState(() => {
    const focused = appList.find(
      (tab) => tab.id === ScreenManager.getLastAppId(),
    );
    return focused ? aiGroupId(focused) : '';
  });
  const focused = appList.find(
    (tab) => tab.id === (focusedTabId ?? ScreenManager.getLastAppId()),
  );
  // Group View can browse another group without selecting a browser tab.
  // Resolve the shortcut through the same unlocked options as the picker.
  const selectedGroup = openTerminalRequest?.groupId ?? (focused ? aiGroupId(focused) : selected);
  const source = options.find((option) => option.id === selectedGroup)?.group;
  const [views, setViews] = useState(readDeveloperViews);
  const [railHost, setRailHost] = useState<HTMLElement | null>(null);
  useEffect(() => watchDeveloperViews(setViews), []);
  const view = views[selectedGroup] || 'files';
  const selectView = useCallback(
    (next: 'pages' | 'files' | 'git' | 'pulls') => setDeveloperView(selectedGroup, next),
    [selectedGroup],
  );
  const pageSourceId = source?.id || '';
  const pageSnapshot = useSyncExternalStore(
    useMemo(
      () => (listener: () => void) =>
        developerPagesStore.subscribe(pageSourceId, listener),
      [pageSourceId],
    ),
    () => developerPagesStore.getSnapshot(pageSourceId),
  );
  const { pages, loading } = pageSnapshot;
  const error = pageSnapshot.error
    ? projectErrorMessage(pageSnapshot.error)
    : '';
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const pendingHook = useRef<
    | { pageId: string; hookId: string; name: string; acknowledged?: boolean }
    | undefined
  >(undefined);
  const [hookFeedback, setHookFeedback] = useState('');
  useEffect(
    () =>
      browser.onState((state) => {
        const pending = pendingHook.current;
        if (!pending || state.id !== pending.pageId) return;
        const developer = state.siteSettings?.developer;
        const status = developer?.hookStatuses?.[pending.hookId];
        if (status === 'running') pending.acknowledged = true;
        if (status === 'success' || status === 'error') {
          const detail =
            status === 'error'
              ? developer?.logs
                  .slice()
                  .reverse()
                  .find(
                    (log) =>
                      log.level === 'error' && log.hookId === pending.hookId,
                  )?.message
              : undefined;
          setHookFeedback(
            `${pending.name}: ${status === 'success' ? 'Completed successfully' : detail || 'Failed'}`,
          );
          pendingHook.current = undefined;
        }
      }),
    [],
  );
  useEffect(() => {
    const pending = pendingHook.current;
    if (!pending) return undefined;
    const timer = setTimeout(() => {
      if (pendingHook.current !== pending || pending.acknowledged) return;
      pendingHook.current = undefined;
      setHookFeedback(
        `${pending.name}: No response from the hook runtime. Reopen this tab to load the updated runtime.`,
      );
    }, 5000);
    return () => clearTimeout(timer);
  }, [hookFeedback]);
  const [shortcutError, setShortcutError] = useState('');
  const [folderDragging, setFolderDragging] = useState(false);
  const [linkingFolder, setLinkingFolder] = useState(false);
  const folderDropBusy = useRef(false);
  const dropTarget = useRef({ sourceId: source?.id, active });
  dropTarget.current = { sourceId: source?.id, active };
  useEffect(
    () => () => {
      dropTarget.current = { sourceId: undefined, active: false };
    },
    [],
  );
  const dropProjectFolder = async (files: FileList) => {
    if (folderDropBusy.current) return;
    if (files.length !== 1) {
      setShortcutError('Drop one project folder at a time.');
      return;
    }
    if (!source) {
      setShortcutError('Choose or unlock a group before linking a folder.');
      return;
    }
    const sourceId = source.id;
    folderDropBusy.current = true;
    setLinkingFolder(true);
    setShortcutError('');
    try {
      const project = await window.electron.siteDeveloper.linkDroppedProject(
        sourceId,
        files[0],
      );
      if (!project) return;
      developerProjectStore.set(sourceId, project);
      if (
        dropTarget.current.sourceId === sourceId &&
        dropTarget.current.active &&
        project?.available
      ) {
        hideTerminal();
        selectView('files');
      }
    } catch (reason) {
      if (dropTarget.current.sourceId === sourceId && dropTarget.current.active)
        setShortcutError(projectErrorMessage(reason));
    } finally {
      folderDropBusy.current = false;
      setLinkingFolder(false);
    }
  };
  const [terminalRequest, setTerminalRequest] = useState({
    group: '',
    count: 0,
  });
  const [terminalReset, setTerminalReset] = useState(0);
  const handledTerminalRequest = useRef<typeof openTerminalRequest>(undefined);
  useEffect(() => {
    if (
      !active ||
      !source ||
      !openTerminalRequest ||
      handledTerminalRequest.current === openTerminalRequest
    )
      return;
    handledTerminalRequest.current = openTerminalRequest;
    selectView('files');
    setTerminalRequest((value) => ({
      group: selectedGroup,
      count: value.count + 1,
    }));
  }, [active, source, selectedGroup, openTerminalRequest, selectView]);

  const hideTerminal = () => {
    window.electron.siteDeveloper
      .terminal(selectedGroup, { action: 'preferences', open: false })
      .catch(() => {})
      .finally(() => setTerminalReset((value) => value + 1))
      .catch(() => {});
    setTerminalRequest({ group: '', count: 0 });
  };
  useEffect(() => {
    if (!source || !active || view !== 'pages') return undefined;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      developerPagesStore.refresh(source.id);
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 150);
    };
    refresh();
    const pagesInGroup = new Set(
      appList
        .filter((tab) => aiGroupId(tab) === aiGroupId(source))
        .map((tab) => tab.id),
    );
    const offState = browser.onState((state) => {
      if (pagesInGroup.has(state.id)) schedule();
    });
    const offChanges = window.electron.siteDeveloper.onPagesChanged(schedule);
    window.addEventListener('focus', schedule);
    return () => {
      clearTimeout(timer);
      offState();
      offChanges();
      window.removeEventListener('focus', schedule);
    };
  }, [source, appList, active, view]);
  useEffect(() => setQuery(''), [selectedGroup]);
  const showSearch = pages.length > 5;
  useEffect(() => {
    if (!showSearch) setQuery('');
  }, [showSearch]);
  const matches = pages.filter((page) =>
    `${page.name} ${page.url} ${(page.hooks || [])
      .map((hook) => `${hook.name} ${hook.path}`)
      .join(' ')}`
      .toLocaleLowerCase()
      .includes(showSearch ? query.toLocaleLowerCase() : ''),
  );
  return (
    <section
      hidden={!active}
      className="developer-sidebar"
      id="ai-developer-panel"
      aria-label="Developer"
      onDragOverCapture={(event) => {
        if ((event.target as Element).closest('.developer-terminal')) {
          setFolderDragging(false);
          return;
        }
        if (!Array.from(event.dataTransfer.types).includes('Files')) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = 'copy';
        setFolderDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setFolderDragging(false);
      }}
      onDropCapture={(event) => {
        if ((event.target as Element).closest('.developer-terminal')) {
          setFolderDragging(false);
          return;
        }
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        event.stopPropagation();
        setFolderDragging(false);
        void dropProjectFolder(event.dataTransfer.files);
      }}
    >
      {folderDragging && (
        <div className="developer-folder-drop-hint">
          <FolderOpen size={22} aria-hidden="true" />
          <span>Link project folder</span>
        </div>
      )}
      <AssistantPageHeader className="developer-sidebar-toolbar">
        <GroupPicker
          options={options}
          value={source ? selectedGroup : ''}
          onChange={(id) => {
            setSelected(id);
            const target = options.find((option) => option.id === id)?.group;
            if (target) onFocusTab?.(target.id);
            setQuery('');
          }}
          label="Developer group"
          unselectedLabel={floating ? 'Group' : undefined}
          onContextMenu={onGroupContextMenu}
          disabled={!options.length}
        />
        <ChromeIconButton
          icon={Settings2}
          label="Manage developer group"
          disabled={!source || !onManageGroup}
          onClick={() => source && onManageGroup?.(source.id)}
        />
        <ChromeIconButton
          icon={HookIcon}
          label="Global hooks"
          onClick={() => {
            setShortcutError('');
            browser
              .preferences('open', { section: 'hooks' })
              .catch((reason) =>
                setShortcutError(String(reason).replace(/^Error: /, '')),
              );
          }}
        />
      </AssistantPageHeader>
      {shortcutError && <p role="alert">{shortcutError}</p>}
      {linkingFolder && (
        <p className="developer-sidebar-feedback" role="status">
          Linking project folder…
        </p>
      )}
      <div className="developer-workbench">
        <nav
          className="developer-tool-rail"
          aria-label="Developer tools"
          ref={setRailHost}
        />
        <div
          className="developer-sidebar-pages assistant-page-body-wide"
          aria-busy={loading && !!source}
        >
          {!source ? (
            <EmptyState
              icon={<HookIcon size={24} />}
              title="Manage site hooks"
              description={
                options.length
                  ? 'Choose a group to see its pages and scripts.'
                  : 'Create or unlock a group to manage its scripts.'
              }
            />
          ) : (
            <>
              <DeveloperProjectSection
                key={source.id}
                sourceId={source.id}
                railHost={railHost}
                aiAlias={source.sessionSlug}
                active={active}
                view={view}
                onViewChange={selectView}
                onOpenTerminal={() =>
                  setTerminalRequest((value) => ({
                    group: selectedGroup,
                    count: value.count + 1,
                  }))
                }
                onProjectChange={hideTerminal}
              />
              <div
                hidden={view !== 'pages'}
                className="developer-pages-view"
                aria-label="Group pages"
              >
                {showSearch && (
                  <TextField.Root
                    placeholder="Search pages…"
                    aria-label="Search developer pages"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  >
                    <TextField.Slot>
                      <Search size={14} />
                    </TextField.Slot>
                  </TextField.Root>
                )}
                {error && <p role="alert">{error}</p>}
                {loading && (
                  <p className="developer-sidebar-feedback">Loading pages…</p>
                )}
                {!loading && !error && (
                  <p className="developer-sidebar-count">
                    {pages.length} {pages.length === 1 ? 'page' : 'pages'} ·{' '}
                    {
                      pages.filter((page) => page.hasHooks && page.enabled)
                        .length
                    }{' '}
                    with active hooks
                  </p>
                )}
                {matches.slice(0, 100).map((page) => {
                  const tab = tabsById.get(page.id);
                  let domain = page.url;
                  try {
                    domain = new URL(page.url).hostname || page.url;
                  } catch {
                    /* Keep labels for internal pages. */
                  }
                  const hasHookItems = !!page.hooks?.length;
                  const open = expanded[page.id] ?? false;
                  const editHook = (hookId: string) =>
                    browser.command({
                      id: page.id,
                      action: 'open-site-developer',
                      url: page.origin,
                      hookId,
                    });
                  return (
                    <div
                      key={page.id}
                      className="developer-page-card"
                      data-active={page.id === focused?.id ? 'true' : undefined}
                    >
                      <div className="developer-page-heading">
                        <button
                          type="button"
                          className="developer-sidebar-page"
                          onContextMenu={(event) => {
                            if (!tab || !onTabContextMenu) return;
                            event.preventDefault();
                            event.stopPropagation();
                            onTabContextMenu(tab.id);
                          }}
                          onKeyDown={(event) => {
                            if (
                              tab &&
                              onTabContextMenu &&
                              (event.key === 'ContextMenu' ||
                                (event.shiftKey && event.key === 'F10'))
                            ) {
                              event.preventDefault();
                              event.stopPropagation();
                              onTabContextMenu(tab.id);
                            }
                          }}
                          disabled={!onFocusTab && !page.origin}
                          aria-label={`Focus tab ${page.name}`}
                          aria-current={
                            page.id === focused?.id ? 'page' : undefined
                          }
                          title={`Focus ${page.name}`}
                          onClick={() => onFocusTab?.(page.id)}
                        >
                          <span
                            className="developer-page-icon"
                            aria-hidden="true"
                          >
                            <AppIcon icon={tab?.icon || ''} title="" />
                          </span>
                          <span className="developer-sidebar-page-copy">
                            <strong>{page.name}</strong>
                            <span className="developer-page-details">
                              <span
                                className="developer-page-hook-count"
                                data-state={hasHookItems ? 'success' : 'empty'}
                                title={
                                  page.status === 'error'
                                    ? 'Hook error: open the editor for details'
                                    : 'Saved hooks'
                                }
                              >
                                <HookIcon size={10} aria-hidden="true" />
                                {page.hooks?.length || 0}{' '}
                                {page.hooks?.length === 1 ? 'hook' : 'hooks'}
                                {page.status === 'error' ? ' · Error' : ''}
                              </span>
                              <small title={page.url}>{domain}</small>
                            </span>
                          </span>
                        </button>
                        {hasHookItems && (
                          <button
                            type="button"
                            className="developer-page-expand"
                            aria-label={`${open ? 'Collapse' : 'Expand'} hooks for ${page.name}`}
                            aria-expanded={open}
                            onClick={() =>
                              setExpanded((previous) => ({
                                ...previous,
                                [page.id]: !open,
                              }))
                            }
                          >
                            {open ? (
                              <ChevronDown size={13} aria-hidden="true" />
                            ) : (
                              <ChevronRight size={13} aria-hidden="true" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          className="developer-page-add-hook"
                          title="Add hook"
                          disabled={
                            !page.origin ||
                            (page.hooks?.filter((hook) => hook.id).length ||
                              0) >= 20
                          }
                          onClick={() => editHook('__new__')}
                          aria-label={`Add hook for ${page.name}`}
                        >
                          <Plus size={13} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="developer-page-manage"
                          disabled={!page.origin}
                          aria-label={`Open hook developer for ${page.name}`}
                          title="Manage site hooks"
                          onClick={() =>
                            browser.command({
                              id: page.id,
                              action: 'open-site-developer',
                              url: page.origin,
                            })
                          }
                        >
                          <Settings2 size={13} aria-hidden="true" />
                        </button>
                      </div>
                      {open && hasHookItems && page.origin && (
                        <ul
                          className="developer-page-hooks"
                          aria-label={`Hooks for ${page.name}`}
                        >
                          {(page.hooks || []).map((hook) => {
                            const status =
                              pendingHook.current?.pageId === page.id &&
                              pendingHook.current?.hookId === hook.id
                                ? 'running'
                                : hook.status;
                            return (
                              <li
                                key={hook.id}
                                className="developer-page-hook-row"
                              >
                                <button
                                  type="button"
                                  className="developer-page-hook-link"
                                  title={`${hook.name} · ${hook.path}`}
                                  aria-label={`Edit ${hook.name} for ${page.name}`}
                                  onClick={() => editHook(hook.id)}
                                >
                                  <HookIcon size={12} aria-hidden="true" />
                                  <span className="developer-page-hook-name">
                                    {hook.name.trim() || 'Untitled hook'}
                                  </span>
                                </button>
                                <span
                                  className="developer-hook-status"
                                  data-status={
                                    hook.enabled
                                      ? status || 'waiting'
                                      : 'disabled'
                                  }
                                  role="status"
                                  aria-label={`${hook.name}: ${!hook.enabled ? 'Disabled' : status === 'running' ? 'Running' : status === 'success' ? 'Success' : status === 'error' ? 'Failed' : 'Waiting'}`}
                                  title={
                                    !hook.enabled
                                      ? 'Disabled'
                                      : status === 'running'
                                        ? 'Running'
                                        : status === 'success'
                                          ? 'Success'
                                          : status === 'error'
                                            ? 'Failed'
                                            : 'Waiting'
                                  }
                                >
                                  <span
                                    className="developer-hook-status-dot"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {!hook.enabled
                                      ? 'Disabled'
                                      : status === 'running'
                                        ? 'Running'
                                        : status === 'success'
                                          ? 'Success'
                                          : status === 'error'
                                            ? 'Failed'
                                            : 'Waiting'}
                                  </span>
                                </span>
                                <Switch
                                  size="1"
                                  checked={hook.enabled}
                                  aria-label={`Enable ${hook.name} for ${page.name}`}
                                  onCheckedChange={() =>
                                    browser.command({
                                      id: page.id,
                                      action: 'toggle-site-hook',
                                      url: page.origin,
                                      hookId: hook.id,
                                    })
                                  }
                                />
                                <IconButton
                                  size="1"
                                  variant="ghost"
                                  color="gray"
                                  disabled={
                                    !hook.enabled || status === 'running'
                                  }
                                  aria-label={`Run ${hook.name} for ${page.name}`}
                                  title="Run hook again without reloading"
                                  onClick={() => {
                                    pendingHook.current = {
                                      pageId: page.id,
                                      hookId: hook.id,
                                      name: hook.name,
                                    };
                                    setHookFeedback(`${hook.name}: Running…`);
                                    browser.command({
                                      id: page.id,
                                      action: 'run-site-hook',
                                      url: page.origin,
                                      hookId: hook.id,
                                    });
                                  }}
                                >
                                  <Play size={12} />
                                </IconButton>
                                <IconButton
                                  size="1"
                                  variant="ghost"
                                  color="gray"
                                  aria-label={`Open editor for ${hook.name}`}
                                  onClick={() => editHook(hook.id)}
                                >
                                  <Pencil size={12} />
                                </IconButton>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  );
                })}
                {!loading && !error && !matches.length && (
                  <p className="developer-sidebar-feedback">
                    No matching pages.
                  </p>
                )}
                {matches.length > 100 && (
                  <p className="developer-sidebar-feedback">
                    Showing 100 of {matches.length}. Refine your search.
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {source && (
        <DeveloperTerminal
          key={`${selectedGroup}-${terminalReset}`}
          openRequest={
            terminalRequest.group === selectedGroup ? terminalRequest.count : 0
          }
          group={selectedGroup}
          active={active}
        />
      )}
    </section>
  );
}
