import { windowWorkspace } from '../utils/windowWorkspace';
import type { DeveloperProject } from './developerProject';

interface ProjectSnapshot {
  project: DeveloperProject | null;
  loading: boolean;
  error: unknown;
}
export function createDeveloperProjectStore(
  load: (sourceId: string) => Promise<DeveloperProject | null>,
  watch?: (refresh: (id?: string) => void) => () => void,
) {
  const entries = new Map<
    string,
    {
      snapshot: ProjectSnapshot;
      listeners: Set<() => void>;
      revision: number;
      retained: number;
    }
  >();
  let stopWatching: (() => void) | undefined;
  const entry = (id: string) => {
    if (!entries.has(id))
      entries.set(id, {
        snapshot: { project: null, loading: true, error: undefined },
        listeners: new Set(),
        revision: 0,
        retained: 0,
      });
    return entries.get(id)!;
  };
  const publish = (id: string, snapshot: ProjectSnapshot) => {
    const current = entry(id);
    current.snapshot = snapshot;
    current.listeners.forEach((listener) => listener());
  };
  const refresh = async (id: string) => {
    const current = entry(id);
    current.revision += 1;
    const { revision } = current;
    try {
      const project = await load(id);
      if (entries.get(id) === current && current.revision === revision)
        publish(id, { project, loading: false, error: undefined });
    } catch (error) {
      if (entries.get(id) === current && current.revision === revision)
        publish(id, { project: null, loading: false, error });
    }
  };
  const refreshActive = (sourceId?: string) => {
    entries.forEach((current, id) => {
      if (current.listeners.size && (sourceId === undefined || sourceId === id))
        refresh(id);
    });
  };
  return {
    getSnapshot: (id: string) => entry(id).snapshot,
    refresh,
    set(id: string, project: DeveloperProject | null) {
      entry(id).revision += 1;
      publish(id, { project, loading: false, error: undefined });
    },
    // A hidden Developer page pauses subscriptions but keeps the editor mounted.
    // Resubscribing refreshes the link. File operations still validate it in main.
    retain(id: string) {
      const current = entry(id);
      current.retained++;
      return () => {
        current.retained--;
        if (!current.retained && !current.listeners.size) entries.delete(id);
      };
    },
    subscribe(id: string, listener: () => void) {
      const current = entry(id);
      const first = current.listeners.size === 0;
      current.listeners.add(listener);
      if (!stopWatching && watch) stopWatching = watch(refreshActive);
      if (first) refresh(id);
      return () => {
        current.listeners.delete(listener);
        if (!current.listeners.size) {
          current.revision += 1;
          if (!current.retained) entries.delete(id);
        }
        if (![...entries.values()].some((value) => value.listeners.size)) {
          stopWatching?.();
          stopWatching = undefined;
        }
      };
    },
  };
}
export const developerProjectStore = createDeveloperProjectStore(
  (id) => windowWorkspace.state()?.private
    ? Promise.resolve(null)
    : window.electron.siteDeveloper.project(id, 'get'),
  (refresh) => {
    const stop = window.electron.siteDeveloper.onPagesChanged?.(refresh);
    const stopGit = window.electron.siteDeveloper.onGitChanged?.((id) =>
      refresh(id),
    );
    const focused = () => refresh();
    window.addEventListener('focus', focused);
    return () => {
      stop?.();
      stopGit?.();
      window.removeEventListener('focus', focused);
    };
  },
);
