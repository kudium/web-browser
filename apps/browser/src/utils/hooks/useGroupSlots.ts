import { useEffect, useMemo, useState } from 'react';
import type { GroupSlot } from '../../browser/shortcuts';
import type { IApp } from '../../types';
import { assignGroup, groupNavigation, parseAssignments } from '../groupShortcuts';

export function useGroupSlots(spaceId: string, groups: IApp[], folders: { id: string }[],
  separateUnpinned: boolean, ephemeral: boolean) {
  const key = 'kudium-group-numbers:' + spaceId;
  const storage = ephemeral ? sessionStorage : localStorage;
  const [revision, refresh] = useState(0);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === key || event.key === null) refresh(value => value + 1);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [key]);
  const assignments = useMemo(() => parseAssignments(storage.getItem(key)), [storage, key, revision]);
  const navigation = useMemo(() => groupNavigation(groups, folders, separateUnpinned, assignments),
    [groups, folders, separateUnpinned, assignments]);
  const assign = (id: string, slot?: GroupSlot) => {
    const next = assignGroup(parseAssignments(storage.getItem(key)), id, slot);
    storage.setItem(key, JSON.stringify(next));
    refresh(value => value + 1);
  };
  return { ...navigation, assignments, assign };
}
