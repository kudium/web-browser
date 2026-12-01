import { Tooltip } from './Tooltip';
import { DropdownMenu, IconButton, } from '@radix-ui/themes';
import {
  ChevronDown,
  Plus,
  FolderPlus,
  Layers,
  StickyNote,
  ListTodo,
  CalendarDays,
  MessageCircle,
  PanelsTopLeft,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { IApp } from '../../types';
import { spaceCreateMenu } from '../../browser/spaceFooterMenu';
import { PanelDropdownContent } from './PanelDialog';
import { EmptyState } from './EmptyState';
import { TabIcon } from './TabIcon';
import { imageSymbol } from './iconSymbols';

const actionIcons: Record<string, LucideIcon> = {
  'new-tab': Plus,
  'new-group': FolderPlus,
  folder: Layers,
  'new-note': StickyNote,
  'new-todo': ListTodo,
  'today-todos': CalendarDays,
  'new-chat': MessageCircle,
  create: PanelsTopLeft,
};

// Remote favicons must not start network work when opening a menu. Use stored
// image data or built-in symbols; TabIcon supplies its usual fallback otherwise.
function cachedIcon(icon?: string) {
  return icon?.startsWith('data:image/') || imageSymbol(icon) ? icon : '';
}

function QuickAccessContents({
  getRecentTabs,
  selectedId,
  onCreate,
  onSelectTab,
}: {
  getRecentTabs: () => IApp[];
  selectedId?: string;
  onCreate: (action: string) => void;
  onSelectTab: (id: string) => void;
}) {
  const recent = getRecentTabs().slice(0, 10);
  return (
    <>
      <DropdownMenu.Group>
        <DropdownMenu.Label>Create</DropdownMenu.Label>
        {spaceCreateMenu().map((action, index) => {
          if (action.type === 'separator')
            return <DropdownMenu.Separator key={`separator-${index}`} />;
          if (!action.id) return null;
          const id = action.id;
          const Icon = actionIcons[id];
          return (
            <DropdownMenu.Item key={id} onSelect={() => onCreate(id)}>
              {Icon && <Icon size={16} strokeWidth={1.75} aria-hidden="true" />}
              <span>{action.label}</span>
            </DropdownMenu.Item>
          );
        })}
      </DropdownMenu.Group>
      <DropdownMenu.Separator />
      <DropdownMenu.Group>
        <DropdownMenu.Label>Recent tabs</DropdownMenu.Label>
        {recent.length ? (
          recent.map((tab) => (
            <DropdownMenu.Item
              key={tab.id}
              className="space-quick-access-tab"
              aria-current={tab.id === selectedId ? 'page' : undefined}
              onSelect={() => onSelectTab(tab.id)}
            >
              <TabIcon
                tab={{
                  ...tab,
                  icon: cachedIcon(tab.icon) || '',
                  customIconImage: cachedIcon(tab.customIconImage) || undefined,
                }}
              />
              <span className="space-quick-access-tab-copy">
                <span>{tab.customName || tab.name || tab.url}</span>
                {tab.sessionName && <small>{tab.sessionName}</small>}
              </span>
              {tab.id === selectedId && (
                <span
                  className="space-quick-access-current"
                  aria-hidden="true"
                />
              )}
            </DropdownMenu.Item>
          ))
        ) : (
          <EmptyState
            className="space-quick-access-empty"
            title="No recent tabs"
            description="Tabs you use in this space appear here."
          />
        )}
      </DropdownMenu.Group>
    </>
  );
}

export function SpaceQuickAccess({
  open,
  onOpenChange,
  boundary,
  getRecentTabs,
  selectedId,
  onCreate,
  onSelectTab,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  boundary: HTMLElement | null;
  getRecentTabs: () => IApp[];
  selectedId?: string;
  onCreate: (action: string) => void;
  onSelectTab: (id: string) => void;
}) {
  return (
    <DropdownMenu.Root open={open} onOpenChange={onOpenChange}>
      <Tooltip
        content="Quick access"
        className="sidebar-tooltip"
        collisionBoundary={boundary}
        collisionPadding={8}
      >
        <DropdownMenu.Trigger>
          <IconButton
            className="footer-create-space"
            variant="ghost"
            aria-label="Quick access"
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onOpenChange(true);
            }}
          >
            <ChevronDown size={17} />
          </IconButton>
        </DropdownMenu.Trigger>
      </Tooltip>
      <PanelDropdownContent
        className="browser-options-menu space-quick-access"
        aria-label="Quick access"
        side="top"
        align="end"
        sideOffset={8}
        collisionPadding={8}
      >
        {open && (
          <QuickAccessContents
            getRecentTabs={getRecentTabs}
            selectedId={selectedId}
            onCreate={onCreate}
            onSelectTab={onSelectTab}
          />
        )}
      </PanelDropdownContent>
    </DropdownMenu.Root>
  );
}
