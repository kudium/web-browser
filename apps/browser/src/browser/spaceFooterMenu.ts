import type { NativeMenuItem } from './nativeUi';

/** Local metadata only. This menu performs no reads or creation until selection. */
export function spaceCreateMenu(): NativeMenuItem[] {
  return [
    { id: 'new-tab', label: 'New Tab…' },
    { id: 'new-group', label: 'New Group…' },
    { id: 'folder', label: 'New Collection…' },
    { id: 'create', label: 'New Space…' },
    { type: 'separator' },
    { id: 'new-note', label: 'New Note' },
    { id: 'new-todo', label: 'New To-do' },
    { id: 'today-todos', label: 'Today’s To-dos' },
    { id: 'new-chat', label: 'Start New AI Chat' },
  ];
}

export function spaceFooterMenu(
  spaces: { id: string; name: string }[],
  currentPage: string,
  compact: boolean,
  showSuggestions = true,
): NativeMenuItem[] {
  return [
    ...spaceCreateMenu(),
    { id: 'import-group', label: 'Import Group…' },
    { type: 'separator' },
    {
      label: 'Spaces',
      submenu: spaces.map((space) => ({
        id: `space:${space.id}`,
        label:
          space.id === currentPage ? `${space.name} (Current)` : space.name,
      })),
    },
    {
      label: 'System Spaces',
      submenu: [
        { id: 'system:downloads', label: 'Downloads' },
        { id: 'system:history', label: 'History' },
        { id: 'system:archive', label: 'Archive' },
      ],
    },
    { id: 'manage', label: 'Manage Space…' },
    { id: 'delete', label: 'Delete Space…', enabled: spaces.length > 1 },
    { type: 'separator' },
    {
      id: 'sidebar-mode',
      label: compact ? 'Expand Sidebar' : 'Compact Sidebar',
    },
    {
      id: 'suggestions-toggle',
      label: showSuggestions ? 'Hide Suggestions' : 'Show Suggestions',
    },
    { id: 'sidebar-hide', label: 'Hide Sidebar' },
    { id: 'settings', label: 'Settings…' },
  ];
}
