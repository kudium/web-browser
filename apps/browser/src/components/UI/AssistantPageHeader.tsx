import {
  PANEL_DOCK_POSITIONS,
  isPanelDockPosition,
} from '../../utils/panelDock';
import { usePanelDock } from '../../utils/hooks/usePanelDock';
import { SidebarPageDockContext } from './SidebarPageDockContext';
import type { NativeMenuItem } from '../../browser/nativeUi';
/* eslint-disable react/require-default-props */
import { ReactNode, useContext, useRef } from 'react';
import { useHeaderOverflow } from '../../utils/hooks/useHeaderOverflow';
import { X, Ellipsis, GripVertical } from 'lucide-react';
import { AssistantPanelWindowContext } from './AssistantPanelContext';
import { ChromeIconButton } from './ChromeIconButton';
import {
  SidebarPageLayoutContext,
  PANEL_DRAG_MIME,
} from './SidebarPageLayoutContext';

/** One toolbar for page actions and window placement in either host. */
export function AssistantPageHeader({
  children,
  className = '',
  hidden = false,
  edgeToEdge = false,
  closeAction,
  windowAction,
}: {
  children?: ReactNode;
  className?: string;
  hidden?: boolean;
  /** Use in pages whose content extends beyond the sidebar's normal inset. */
  edgeToEdge?: boolean;
  /** Native feature panels reuse the protected close slot with their own action. */
  closeAction?: { label: string; onClick: () => void };
  /** Native panels keep window operations in their existing registry. */
  windowAction?: {
    floating: boolean;
    disabled?: boolean;
    onToggle: () => void;
  };
}) {
  const header = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const dragBlocked = useRef(false);
  const hostPlacement = useContext(AssistantPanelWindowContext);
  const placement = windowAction
    ? {
        title: undefined,
        close: undefined,
        floating: windowAction.floating,
        toggle: windowAction.onToggle,
      }
    : hostPlacement;
  const layout = useContext(SidebarPageLayoutContext);
  const fallbackDock = usePanelDock();
  const dock = useContext(SidebarPageDockContext) || fallbackDock;
  const { title, floating, toggle, close } = placement || {};
  const showMore = useHeaderOverflow(
    header,
    more,
    placement || layout
      ? () => ({
          items: [
            ...(placement
              ? ([
                  {
                    label: 'Dock position',
                    submenu: PANEL_DOCK_POSITIONS.map((position) => ({
                      id: `dock-${position}`,
                      label: `Dock panel ${position}`,
                      type: 'checkbox',
                      checked: !floating && dock.position === position,
                    })),
                  },
                  {
                    id: 'panel-window',
                    label: floating ? 'Dock panel back' : 'Open in window',
                    enabled: !windowAction?.disabled,
                  },
                  ...(layout ? [{ type: 'separator' }] : []),
                ] as NativeMenuItem[])
              : []),
            ...(layout?.items() || []),
          ],
          select: (choice) => {
            if (windowAction?.disabled && choice === 'panel-window') return;
            const destination = choice.startsWith('dock-')
              ? choice.slice(5)
              : null;
            if (isPanelDockPosition(destination)) {
              dock.change(destination);
              if (floating && !windowAction?.disabled) toggle?.();
            } else if (choice === 'panel-window') toggle?.();
            else layout?.select(choice);
          },
        })
      : undefined,
  );
  const closePanel = closeAction?.onClick || close;
  const closeLabel = closeAction?.label || `Close ${title}`;
  return (
    <div
      ref={header}
      className={`assistant-page-header${edgeToEdge ? ' assistant-page-header-edge' : ''} ${className}`}
      hidden={hidden}
      draggable={!!layout && !floating}
      data-panel-draggable={(!!layout && !floating) || undefined}
      onPointerDownCapture={(event) => {
        const control = (event.target as HTMLElement).closest(
          'button, a, input, textarea, select, [contenteditable], [role="button"]',
        );
        dragBlocked.current =
          !!control && !control.hasAttribute('data-header-more');
      }}
      onDragStart={(event) => {
        if (!layout || floating || dragBlocked.current) {
          event.preventDefault();
          return;
        }
        event.stopPropagation();
        event.dataTransfer.setData(PANEL_DRAG_MIME, layout.page);
        event.dataTransfer.effectAllowed = 'move';
        layout.startDrag?.();
      }}
      onDragEnd={() => {
        dragBlocked.current = false;
        layout?.endDrag?.();
      }}
    >
      {close && <span className="assistant-page-title">{title}</span>}
      {layout && !floating && (
        <span className="assistant-page-drag-grip" aria-hidden="true">
          <GripVertical size={14} />
        </span>
      )}
      <div className="assistant-page-header-actions">{children}</div>
      <div className="assistant-page-header-controls">
        <ChromeIconButton
          ref={more}
          icon={Ellipsis}
          label={placement || layout ? 'Panel options' : 'More panel options'}
          aria-haspopup="menu"
          data-header-more
          data-header-essential
          onKeyDown={(event) => {
            if (
              layout &&
              event.altKey &&
              ['ArrowLeft', 'ArrowRight'].includes(event.key)
            ) {
              event.preventDefault();
              layout.move(event.key === 'ArrowLeft' ? -1 : 1);
            }
          }}
          hidden={!placement && !layout}
          onClick={showMore}
        />
        {closePanel && (
          <ChromeIconButton
            icon={X}
            label={closeLabel}
            data-header-essential
            data-header-close
            onClick={closePanel}
          />
        )}
      </div>
    </div>
  );
}
