import type { NativeMenuItem } from './nativeUi';
import type { BrowserPreferences } from './preferences';

export type SpaceLayout = BrowserPreferences['favoritesLayout'];
export const layoutOptions = [
  { label: 'Automatic', value: 'auto' },
  { label: 'Icons', value: 'icons' },
  { label: 'List', value: 'list' },
  { label: 'Group View', value: 'groups' },
] as const;

export function isSpaceLayout(value: unknown): value is SpaceLayout {
  return layoutOptions.some(option => option.value === value);
}

export function spaceLayoutMenu(layout: SpaceLayout, inherited = false): NativeMenuItem {
  return {
    label: 'Sidebar Layout',
    submenu: [
      { id: 'layout:default', label: 'Use Preferences', type: 'checkbox', checked: inherited },
      { type: 'separator' },
      ...layoutOptions.map(({ label, value }) => ({
        id: 'layout:' + value, label, type: 'checkbox' as const,
        checked: !inherited && value === layout,
      })),
    ],
  };
}
