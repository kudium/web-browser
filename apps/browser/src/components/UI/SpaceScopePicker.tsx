import { useCallback, useMemo, useState } from 'react';
import { Button } from '@radix-ui/themes';
import { Focus, FolderPlus, X } from 'lucide-react';
import type { IApp } from '../../types';
import type { Collection } from '../../utils/SpaceManager';
import { groupKey } from '../../utils/groups';
import type { SpaceScope } from '../../utils/spaceScope';
import { ChromeIconButton } from './ChromeIconButton';
import { GroupPicker, type GroupOption } from './GroupPicker';
import { GroupIcon } from './GroupIcon';
import { CollectionIcon } from './CollectionIcon';

export function SpaceScopePicker({
  groups,
  collections,
  scope,
  onChange,
  onCreate,
  bottom = false,
  open: controlledOpen,
  onOpenChange,
}: {
  groups: IApp[];
  collections: Collection[];
  scope: SpaceScope;
  onChange: (scope: SpaceScope) => void;
  onCreate: () => void;
  bottom?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      setInternalOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );
  const values = useMemo(
    () => [
      ...scope.groupIds.map((id) => `group:${id}`),
      ...scope.collectionIds.map((id) => `collection:${id}`),
    ],
    [scope],
  );
  // Metadata only, built on request. Pass representatives to avoid per-row scans.
  const options = useMemo<GroupOption[]>(() => {
    if (!open) return [];
    return [
      ...collections.map((collection) => ({
        id: `collection:${collection.id}`,
        name: collection.name,
        detail: 'Collection',
        leadingIcon: <CollectionIcon collection={collection} size={16} />,
      })),
      ...groups.map((group) => ({
        id: `group:${groupKey(group)}`,
        name: group.sessionName || group.name,
        detail: 'Group',
        group,
        leadingIcon: <GroupIcon item={group} tabs={[group]} />,
      })),
    ];
  }, [open, groups, collections]);
  return (
    <GroupPicker
      open={open}
      onOpenChange={setOpen}
      options={options}
      value=""
      values={values}
      disabled={false}
      label={bottom ? 'Add to focus' : 'Filter groups and collections'}
      placeholder="Search groups and collections…"
      triggerClassName={`space-scope-trigger ${bottom ? 'space-scope-bottom' : ''}`}
      contentClassName="space-scope-picker"
      trigger={
        <ChromeIconButton
          icon={Focus}
          className={`space-scope-trigger ${bottom ? 'space-scope-bottom' : ''}`}
          label={bottom ? 'Add to focus' : 'Filter groups and collections'}
          title={
            bottom
              ? 'Add groups or collections to focus'
              : 'Choose groups and collections to show'
          }
          aria-pressed={values.length > 0}
        />
      }
      onChange={(id) => {
        const collection = id.startsWith('collection:');
        const key = id.slice(collection ? 11 : 6);
        const field = collection ? 'collectionIds' : 'groupIds';
        onChange({
          ...scope,
          [field]: scope[field].includes(key)
            ? scope[field].filter((value) => value !== key)
            : [...scope[field], key],
        });
      }}
      header={
        <div className="space-scope-picker-heading">
          <strong>Focus on</strong>
          <span>Groups and collections</span>
        </div>
      }
      footer={
        <div className="space-scope-picker-footer">
          <Button
            variant="ghost"
            onClick={() => {
              setOpen(false);
              onChange({ groupIds: [], collectionIds: [] });
            }}
          >
            <X size={14} />
            Show all
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setOpen(false);
              onCreate();
            }}
          >
            <FolderPlus size={14} />
            New group
          </Button>
        </div>
      }
    />
  );
}
