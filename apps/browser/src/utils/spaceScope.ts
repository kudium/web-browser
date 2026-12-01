import type { IApp } from '../types';
import { groupKey } from './groups';

export interface SpaceScope {
  groupIds: string[];
  collectionIds: string[];
}
export const EMPTY_SPACE_SCOPE: SpaceScope = {
  groupIds: [],
  collectionIds: [],
};

/** A view projection only: never modifies tabs, profiles or collection membership. */
export function resolveSpaceScope<C extends { id: string }>(
  scope: SpaceScope,
  groups: IApp[],
  collections: C[],
) {
  const availableGroups = new Set(groups.map(groupKey));
  const availableCollections = new Set(
    collections.map((collection) => collection.id),
  );
  const groupIds = scope.groupIds.filter((id) => availableGroups.has(id));
  const collectionIds = scope.collectionIds.filter((id) =>
    availableCollections.has(id),
  );
  const included = new Set(groupIds);
  const selectedCollections = new Set(collectionIds);
  for (const group of groups) {
    if (group.folderId && selectedCollections.has(group.folderId))
      included.add(groupKey(group));
  }
  const visibleCollections = new Set(selectedCollections);
  for (const group of groups) {
    if (group.folderId && included.has(groupKey(group)))
      visibleCollections.add(group.folderId);
  }
  const active = groupIds.length + collectionIds.length > 0;
  return {
    scope: { groupIds, collectionIds },
    active,
    included,
    groups: active
      ? groups.filter((group) => included.has(groupKey(group)))
      : groups,
    collections: active
      ? collections.filter((collection) =>
          visibleCollections.has(collection.id),
        )
      : collections,
  };
}
