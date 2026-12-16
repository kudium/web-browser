import { Ellipsis, Minus, X } from 'lucide-react';
import { browser } from '../../browser/client';
import type { NativeMenuItem } from '../../browser/nativeUi';
import { ChromeIconButton } from './ChromeIconButton';

export type PagePanelAction =
  | 'split-new-tab'
  | 'forward'
  | 'reload-ignore-cache'
  | 'copy-url'
  | 'copy-reference'
  | 'site-settings'
  | 'hooks'
  | 'extensions'
  | 'placement-sidebar'
  | 'placement-header';

/** Trailing controls of a page header. The menu is built only when opened. */
export function PagePanelControls({
  available,
  canGoForward,
  canCopyReference,
  canManageHooks,
  extensionsExpanded,
  canSplit,
  split,
  onAction,
  onError,
}: {
  available: boolean;
  canGoForward: boolean;
  canCopyReference: boolean;
  /** Hooks belong to a website, so browser pages have none. */
  canManageHooks: boolean;
  extensionsExpanded: boolean;
  /** Whether the window has room for another page. */
  canSplit: boolean;
  split?: {
    canMoveLeft: boolean;
    canMoveRight: boolean;
    onMove: (place: 'left' | 'right') => void;
    onMinimize: () => void;
    onClose: () => void;
  };
  onAction: (action: PagePanelAction) => void;
  onError: (error: unknown) => void;
}) {
  const open = () => {
    const items: NativeMenuItem[] = [
      {
        id: 'split-new-tab',
        label: 'Split With New Tab',
        enabled: available && canSplit,
      },
      ...(split
        ? ([
            {
              id: 'move-left',
              label: 'Move Page Left',
              enabled: split.canMoveLeft,
            },
            {
              id: 'move-right',
              label: 'Move Page Right',
              enabled: split.canMoveRight,
            },
          ] as NativeMenuItem[])
        : []),
      { type: 'separator' },
      { id: 'forward', label: 'Forward', enabled: canGoForward },
      {
        id: 'reload-ignore-cache',
        label: 'Reload Without Cache',
        enabled: available,
      },
      { type: 'separator' },
      { id: 'copy-url', label: 'Copy Page URL', enabled: available },
      {
        id: 'copy-reference',
        label: 'Copy for AI',
        enabled: available && canCopyReference,
      },
      { type: 'separator' },
      { id: 'site-settings', label: 'Site Settings…', enabled: available },
      {
        id: 'hooks',
        label: 'Manage Hooks…',
        enabled: available && canManageHooks,
      },
      {
        id: 'extensions',
        label: 'Show Extensions',
        type: 'checkbox',
        checked: extensionsExpanded,
      },
      {
        label: 'Address Bar Position',
        submenu: [
          {
            id: 'placement-page',
            label: 'Page Header',
            type: 'checkbox',
            checked: true,
          },
          { id: 'placement-sidebar', label: 'Sidebar', type: 'checkbox' },
          {
            id: 'placement-header',
            label: 'Above Tabs',
            type: 'checkbox',
          },
        ],
      },
      // Always listed, because a narrow header keeps only Close.
      ...(split
        ? ([
            { type: 'separator' },
            { id: 'minimize', label: 'Minimize' },
            { id: 'close-tab', label: 'Close Tab' },
          ] as NativeMenuItem[])
        : []),
    ];
    browser
      .nativeMenu(items)
      .then((choice) => {
        if (choice === 'move-left') split?.onMove('left');
        else if (choice === 'move-right') split?.onMove('right');
        else if (choice === 'minimize') split?.onMinimize();
        else if (choice === 'close-tab') split?.onClose();
        else if (choice && choice !== 'placement-page')
          onAction(choice as PagePanelAction);
        return null;
      })
      .catch(onError);
  };
  return (
    <div className="page-panel-controls">
      <ChromeIconButton
        icon={Ellipsis}
        label="Page menu"
        aria-haspopup="menu"
        onClick={open}
      />
      {split && (
        <>
          <ChromeIconButton
            icon={Minus}
            className="page-panel-minimize"
            label="Minimize"
            onClick={split.onMinimize}
          />
          <ChromeIconButton icon={X} label="Close tab" onClick={split.onClose} />
        </>
      )}
    </div>
  );
}

PagePanelControls.defaultProps = { split: undefined };
