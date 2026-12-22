import type { TabActivity } from './TabActivityRing';
import { createContext, useContext } from 'react';
import { TabIcon } from './TabIcon';
import { Folder, FolderOpen } from 'lucide-react';
import { IApp } from '../../types';
import { groupTabs } from '../../utils/groups';
import { AppIcon } from './AppIcon/AppIcon';

/** The distinct page icons a group is drawn with. */
export function groupIconTabs(item: IApp, tabs: IApp[], limit: number) {
  const seen = new Set<string>();
  return groupTabs(tabs, item)
    .filter((tab) => {
      const key = tabIconKey(tab);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}
export const tabIconKey = (tab: IApp) =>
  tab.customIconEmoji || tab.customIconImage || tab.icon || tab.url;

export const GroupRailContext = createContext(false);

/** Shared identity for sidebar groups, pickers and group settings. */
export function GroupIcon({
  item,
  tabs,
  activityFor,
  sidebarStack = false,
  compact = false,
  expanded = false,
}: {
  item: IApp;
  tabs: IApp[];
  activityFor?: (tab: IApp) => TabActivity | undefined;
  sidebarStack?: boolean;
  compact?: boolean;
  expanded?: boolean;
}) {
  const inRail = useContext(GroupRailContext);
  const custom = !!(item.sessionIconEmoji || item.sessionIconImage);
  const compactFolder =
    (compact || inRail) && item.groupDisplay === 'folder' && !item.favorite;
  if (
    item.groupDisplay === 'folder' &&
    !compactFolder &&
    !item.favorite &&
    !custom
  ) {
    const Icon = expanded ? FolderOpen : Folder;
    return (
      <span className="group-icon-slot" aria-hidden="true">
        <Icon size={18} />
      </span>
    );
  }
  // Sidebar and Favorites tiles have four cells. Other surfaces use a three-icon fan.
  const tile = sidebarStack && !custom;
  const icons = custom ? [] : groupIconTabs(item, tabs, item.favorite || tile ? 4 : 3);
  const mixed =
    (tile || !compact || item.favorite || compactFolder) &&
    icons.length > 1;
  const classes = [
    'group-icon-slot',
    (mixed || tile) && 'group-icons',
    tile && 'sidebar-stack',
    compactFolder && (!sidebarStack || !custom) && 'compact-group-stack',
  ].filter(Boolean).join(' ');
  return (
    <span className={classes} aria-hidden="true">
      {mixed ? icons.map((tab) => <TabIcon key={tab.id} tab={tab} />) : null}
      {!mixed && item.sessionIconEmoji && (
        <span className="app-icon session-symbol">{item.sessionIconEmoji}</span>
      )}
      {!mixed &&
        !item.sessionIconEmoji &&
        (item.sessionIconImage ? (
          <AppIcon
            icon={item.sessionIconImage}
            title={item.sessionName || item.name}
          />
        ) : (
          <TabIcon tab={tabs.find((tab) => tab.id === item.id) || item} activity={activityFor?.(item)} />
        ))}
    </span>
  );
}
GroupIcon.defaultProps = { sidebarStack: false, compact: false, expanded: false };
