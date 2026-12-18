import { Button } from '@radix-ui/themes';
import { FolderInput, Plus } from 'lucide-react';
import {
  forwardRef,
  ComponentPropsWithoutRef,
  ReactNode,
  useMemo,
  useState,
} from 'react';
import { GroupPicker, GroupOption } from './GroupPicker';
import { IApp } from '../../types';

/** Searchable destination list for moving, copying or keeping a tab. */
export function TabGroupPicker({
  label,
  trigger,
  open,
  onOpenChange,
  groups,
  onChoose,
  allowNewGroup = false,
}: {
  label: string;
  trigger: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Read on open so rows do not build the list while they render. */
  groups: () => IApp[];
  /** Called without a group for "New group". */
  onChoose: (group?: IApp) => void;
  allowNewGroup?: boolean;
}) {
  // Snapshot the destinations when the picker opens so the list stays stable.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const destinations = useMemo(() => (open ? groups() : []), [open]);
  const options = useMemo<GroupOption[]>(
    () =>
      destinations.map((group) => ({
        id: group.id,
        name: group.sessionName || group.name,
        detail: group.sessionSlug ? `@${group.sessionSlug}` : undefined,
        group,
      })),
    [destinations],
  );
  return (
    <GroupPicker
      open={open}
      onOpenChange={onOpenChange}
      options={options}
      value=""
      disabled={false}
      label={label}
      unselectedLabel={label}
      contentClassName="tab-group-picker"
      trigger={trigger}
      onChange={(id) => {
        const group = destinations.find((item) => item.id === id);
        if (group) onChoose(group);
      }}
      footer={
        allowNewGroup ? (
          <div className="tab-group-picker-footer">
            <Button
              variant="ghost"
              onClick={() => {
                onOpenChange(false);
                onChoose();
              }}
            >
              <Plus size={14} />
              New group
            </Button>
          </div>
        ) : undefined
      }
    />
  );
}

/** Plain button so Radix can forward the trigger ref, events and ARIA state. */
const KeepTrigger = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<'button'>>(
  (props, ref) => (
    <button ref={ref} type="button" {...props}>
      <FolderInput size={14} />
    </button>
  ),
);
KeepTrigger.displayName = 'KeepTrigger';

/** Moves a quick tab into a searchable group, or into a new one. */
export function KeepInGroupPicker({
  title,
  groups,
  onKeep,
}: {
  title: string;
  groups: () => IApp[];
  onKeep: (group?: IApp) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <TabGroupPicker
      label="Keep in group"
      open={open}
      onOpenChange={setOpen}
      groups={groups}
      onChoose={onKeep}
      allowNewGroup
      trigger={
        <KeepTrigger
          className="quick-tab-keep"
          aria-label={`Keep ${title} in a group`}
          title="Keep in a group"
          onClick={(event) => event.stopPropagation()}
        />
      }
    />
  );
}

/** Invisible fixed point the picker opens from after a native menu choice. */
export const PickerAnchor = forwardRef<
  HTMLSpanElement,
  ComponentPropsWithoutRef<'span'> & { x: number; y: number }
>(({ x, y, style, ...props }, ref) => (
  <span
    ref={ref}
    aria-hidden="true"
    tabIndex={-1}
    {...props}
    style={{ position: 'fixed', left: x, top: y, width: 1, height: 1, pointerEvents: 'none', ...style }}
  />
));
PickerAnchor.displayName = 'PickerAnchor';
