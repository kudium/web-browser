import { useCallback, useEffect, useMemo, useState } from 'react';
import type { IApp } from '../../types';
import {
  EMPTY_SPACE_SCOPE,
  resolveSpaceScope,
  type SpaceScope,
} from '../spaceScope';

/** Window-local scope: switching spaces retains selection without saving tab data. */
export function useSpaceScope<C extends { id: string }>(
  spaceId: string,
  groups: IApp[],
  collections: C[],
) {
  const [scopes, setScopes] = useState<Record<string, SpaceScope>>({});
  const scope = scopes[spaceId] || EMPTY_SPACE_SCOPE;
  const resolved = useMemo(
    () => resolveSpaceScope(scope, groups, collections),
    [scope, groups, collections],
  );
  const setScope = useCallback(
    (next: SpaceScope) => {
      setScopes((previous) => ({ ...previous, [spaceId]: next }));
    },
    [spaceId],
  );
  useEffect(() => {
    const clean = resolved.scope;
    if (
      clean.groupIds.length !== scope.groupIds.length ||
      clean.collectionIds.length !== scope.collectionIds.length
    )
      setScope(clean);
  }, [resolved, scope, setScope]);
  return { resolved, setScope };
}
