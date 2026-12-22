import { activityDescription, type TabActivity } from './TabActivityRing';
import type { CSSProperties, DragEventHandler } from 'react';
import { Tooltip } from '@radix-ui/themes';
import { LockKeyhole } from 'lucide-react';
import type { IApp } from '../../types';
import { TabIcon } from './TabIcon';
import { tabGroupLabel } from '../../utils/tabTooltip';
import { FavoriteRemoveButton } from './FavoriteRemoveButton';
import { ShowTabInGroupButton } from './ShowTabInGroupButton';

/** A shortcut to an existing tab, using the shared favorite tile appearance. */
export function FavoriteTab({ tab, activity, aiLabel, selected, shown, marker, locked, hoverPreview, style, onSelect, onContextMenu, onDragStart, onDragEnd, placement, dragging, isDragging, onRemove, onReveal }: {
  tab: IApp;
  activity?: TabActivity;
  aiLabel?: string;
  selected: boolean;
  /** On screen beside the focused page. */
  shown?: boolean;
  /** Tells apart favorites that share an icon. */
  marker?: string;
  locked: boolean;
  hoverPreview: boolean;
  style?: CSSProperties;
  onSelect: () => void;
  onContextMenu: () => void;
  onDragStart?: DragEventHandler<HTMLButtonElement>;
  onDragEnd?: DragEventHandler<HTMLButtonElement>;
  placement?: 'before' | 'after';
  dragging?: boolean;
  isDragging?: boolean;
  onRemove?: () => void;
  onReveal?: () => void;
}) {
  const title = locked ? 'Locked group' : tab.customName || tab.name;
  return (
    <div className="favorite-row" data-reveal={!locked && !!onReveal || undefined}>
    <Tooltip content={locked ? title : <>{title}{aiLabel && <span className="tooltip-secondary">{aiLabel}</span>}{tabGroupLabel(tab) && <span className="tooltip-secondary">{tabGroupLabel(tab)}</span>}</>} open={dragging || (hoverPreview && !locked) ? false : undefined}
      className="sidebar-tooltip favorite-tooltip" disableHoverableContent>
      <button
        type="button"
        className={`sidebar-app${selected ? ' active' : ''}`}
        data-favorite-tab-id={tab.id}
        data-favorite-key={`tab:${tab.id}`}
        data-favorite-placement={placement}
        data-dragging={isDragging || undefined}
        draggable={!locked}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        data-tab-hover-id={hoverPreview && !locked ? tab.id : undefined}
        aria-label={title} aria-describedby={activityDescription(activity)}
        data-shown={shown || undefined}
        aria-current={selected ? 'page' : undefined}
        style={style}
        onClick={onSelect}
        onContextMenu={event => { event.preventDefault(); event.stopPropagation(); onContextMenu(); }}
        onKeyDown={event => {
          if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
            event.preventDefault(); event.stopPropagation(); onContextMenu();
          }
        }}
      >
        {locked ? <LockKeyhole size={18} aria-hidden="true" /> : <TabIcon tab={tab} activity={activity} />}
        {!locked && marker && <span className="favorite-marker" aria-hidden="true">{marker}</span>}
        <span className="favorite-tab-title">{title}</span>
      </button>
    </Tooltip>
    {!locked && onRemove && <FavoriteRemoveButton title={title} onRemove={onRemove} />}
    {!locked && onReveal && <ShowTabInGroupButton title={title} className="favorite-reveal" onReveal={onReveal} />}
    </div>
  );
}
