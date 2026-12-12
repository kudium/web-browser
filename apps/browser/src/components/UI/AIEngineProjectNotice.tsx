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
  sameAIEngineProject,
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
  breadcrumb = false,
}: {
  sourceId?: string;
  groupId: string | null;
  engineName: string;
  snapshot: ReturnType<typeof useAIEngineProject>;
  binding?: AIEngineProject;
  disabled: boolean;
  onChooseGroup?: (link: boolean) => void;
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
  }, [sourceId]);
  const project = snapshot.project;
  const mismatch =
    project &&
    binding &&
    !sameAIEngineProject(binding, {
      groupId: groupId || '',
      root: project.path,
      name: project.name,
    });
  const link = async () => {
    if (!sourceId || busy) return;
    const version = revision.current;
    setBusy(true);
    setError('');
    try {
      const result = await window.electron.siteDeveloper.project(
        sourceId,
        'link',
      );
      if (version === revision.current && result)
        developerProjectStore.set(sourceId, result);
    } catch (reason) {
      if (version === revision.current) setError(projectErrorMessage(reason));
    } finally {
      if (version === revision.current) setBusy(false);
    }
  };
  if (breadcrumb) {
    const parts =
      project?.breadcrumbs?.slice(-2).map((part) => part.name) || [];
    const label =
      project?.available && groupId !== null
        ? parts.length
          ? parts.join(' / ')
          : project.name
        : 'Link project';
    return (
      <div
        className="ai-project-breadcrumb"
        aria-label={`${engineName} project`}
      >
        <button
          type="button"
          disabled={disabled}
          title={project?.path || 'Choose a group and link a project folder'}
          onClick={() =>
            onChooseGroup?.(!project?.available || groupId === null)
          }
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
              : project?.path || `Link a project folder to use ${engineName}.`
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
                  : groupId === null
                    ? 'Choose a group'
                    : 'Project required'}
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
              : link()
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
