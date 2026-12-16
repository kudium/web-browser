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

/** Shared identity for sidebar groups, pickers and group settings. */
export function GroupIcon({
  item,
  tabs,
  compact = false,
  expanded = false,
}: {
  item: IApp;
  tabs: IApp[];
  compact?: boolean;
  expanded?: boolean;
}) {
  const compactFolder =
    compact && item.groupDisplay === 'folder' && !item.favorite;
  if (
    item.groupDisplay === 'folder' &&
    !compactFolder &&
    !item.favorite &&
    !item.sessionIconEmoji &&
    !item.sessionIconImage
  ) {
    const Icon = expanded ? FolderOpen : Folder;
    return (
      <span className="group-icon-slot" aria-hidden="true">
        <Icon size={18} />
      </span>
    );
  }
  // Favorites tiles draw a two-by-two grid; other stacks show three.
  const icons = groupIconTabs(item, tabs, item.favorite ? 4 : 3);
  const mixed =
    (!compact || item.favorite || compactFolder) &&
    !item.sessionIconEmoji &&
    !item.sessionIconImage &&
    icons.length > 1;
  return (
    <span
      className={`group-icon-slot${mixed ? ' group-icons' : ''}${compactFolder ? ' compact-group-stack' : ''}`}
      aria-hidden="true"
    >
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
          <TabIcon tab={tabs.find((tab) => tab.id === item.id) || item} />
        ))}
    </span>
  );
}
GroupIcon.defaultProps = { compact: false, expanded: false };
