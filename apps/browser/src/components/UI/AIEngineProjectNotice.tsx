import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { Folder } from 'lucide-react';
import { developerProjectStore } from '../../browser/developerProjectStore';
import { projectErrorMessage } from '../../browser/developerProject';
import {
  engineWorkspaceMismatch,
  type AIEngineProject,
} from '../../browser/aiEngines';

const empty = { project: null, loading: false, error: undefined };
export function useAIEngineProject(
  sourceId: string | undefined,
  active: boolean,
) {
  const subscribe = useCallback(
    (listener: () => void) =>
      active && sourceId
        ? developerProjectStore.subscribe(sourceId, listener)
        : () => {},
    [sourceId, active],
  );
  return useSyncExternalStore(subscribe, () =>
    active && sourceId ? developerProjectStore.getSnapshot(sourceId) : empty,
  );
}
export function AIEngineProjectNotice({
  sourceId,
  groupId,
  engineName,
  snapshot,
  binding,
  disabled,
  onChooseGroup,
  onOpenError,
  breadcrumb = false,
}: {
  sourceId?: string;
  groupId: string | null;
  engineName: string;
  snapshot: ReturnType<typeof useAIEngineProject>;
  binding?: AIEngineProject;
  disabled: boolean;
  onChooseGroup?: (link: boolean) => void;
  onOpenError?: (error: Error) => void;
  breadcrumb?: boolean;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const revision = useRef(0);
  useEffect(() => {
    revision.current++;
    setBusy(false);
    setError('');
    return () => {
      revision.current++;
    };
  }, [sourceId, groupId, snapshot.project?.path]);
  const project = snapshot.project;
  const mismatch = engineWorkspaceMismatch(binding, groupId, project);
  const workspace = breadcrumb && !mismatch && (groupId === null || (!project && !snapshot.loading && !snapshot.error));
  const [workspacePath, setWorkspacePath] = useState('');
  useEffect(() => {
    if (!workspace || !window.electron.browser?.managedWorkspace) return;
    let current = true;
    window.electron.browser.managedWorkspace('get').then(info => {
      if (current) setWorkspacePath(info.path);
    }).catch(() => { if (current) setWorkspacePath(''); });
    return () => { current = false; };
  }, [workspace]);
  const perform = async (action: 'link' | 'folder' | 'workspace') => {
    if (busy) return;
    const version = revision.current;
    setBusy(true);
    setError('');
    try {
      if (action === 'workspace') {
        await window.electron.browser.managedWorkspace('open');
        return;
      }
      if (!sourceId) return;
      const result = await window.electron.siteDeveloper.project(
        sourceId,
        action,
      );
      if (version !== revision.current) return;
      if (action === 'link' && result) developerProjectStore.set(sourceId, result);
      if (action === 'folder' && !result)
        throw new Error('This project folder is no longer linked.');
    } catch (reason) {
      if (version !== revision.current) return;
      const message = projectErrorMessage(reason);
      if (action !== 'link') onOpenError?.(new Error(message));
      else setError(message);
    } finally {
      if (version === revision.current) setBusy(false);
    }
  };
  if (breadcrumb) {
    const linked = groupId !== null && sourceId && project?.available && !mismatch;
    const parts =
      project?.breadcrumbs?.slice(-2).map((part) => part.name) || [];
    const label =
      project?.available && groupId !== null
        ? project.managed
          ? 'Kudium Workspace'
          : parts.length
            ? parts.join(' / ')
            : project.name
        : project
          ? 'Folder unavailable'
          : 'Kudium Workspace';
    return (
      <div
        className="ai-project-breadcrumb"
        aria-label={`${engineName} project`}
      >
        <button
          type="button"
          disabled={busy || (!linked && !workspace && disabled)}
          aria-label={linked || workspace ? `Open ${label} in Finder` : undefined}
          title={linked ? project.path : workspace ? workspacePath || 'Open Kudium Workspace in Finder' : 'Choose a group or link a folder'}
          onClick={() => linked ? perform('folder') : workspace ? perform('workspace') : onChooseGroup?.(false)}
        >
          <Folder size={12} />
          <span>{mismatch ? `Chat uses ${binding!.name}` : label}</span>
        </button>
      </div>
    );
  }
  return (
    <div
      className="ai-engine-project"
      role="region"
      aria-label={`${engineName} project`}
    >
      <Folder size={14} />
      <div className="ai-engine-project-text">
        <span
          title={
            mismatch
              ? 'Select the original group and folder, or start a new chat.'
              : project?.path || 'Kudium manages this folder automatically.'
          }
        >
          {snapshot.loading && groupId !== null
            ? 'Checking project…'
            : mismatch
              ? `Chat uses ${binding!.name}`
              : project?.available && groupId !== null
                ? project.name
                : project && groupId !== null
                  ? 'Folder unavailable'
                  : 'Kudium Workspace'}
        </span>
        {!!(error || snapshot.error) && (
          <small role="alert">
            {error || projectErrorMessage(snapshot.error)}
          </small>
        )}
      </div>
      {(groupId === null || mismatch || !snapshot.loading) && (
        <button
          type="button"
          aria-label={
            mismatch
              ? 'Choose original project group'
              : project?.available
                ? 'Change project folder'
                : 'Link project folder'
          }
          title={
            groupId === null
              ? 'Choose a group, then link its project folder'
              : 'Link project folder'
          }
          disabled={disabled || busy}
          onClick={() =>
            groupId === null || mismatch
              ? onChooseGroup?.(groupId === null)
              : perform('link')
          }
        >
          {busy
            ? 'Linking…'
            : mismatch
              ? 'Choose group'
              : project?.available
                ? 'Change folder'
                : 'Link folder'}
        </button>
      )}
    </div>
  );
}
