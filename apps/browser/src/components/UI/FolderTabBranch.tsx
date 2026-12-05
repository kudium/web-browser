import { useState, type ReactNode, type DragEventHandler } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import type { TabBranch } from '../../browser/tabBranches';
import { websiteThemeStyle } from '../../utils/websiteTheme';

export default function FolderTabBranch({ branch, renderTab, color, parentId, onCollapsedChange, onAddTab, onDragOver, onDrop }: {
  branch: TabBranch;
  renderTab: (branch: TabBranch, parentId?: string) => ReactNode;
  color?: string;
  parentId?: string;
  onCollapsedChange?: (id: string, collapsed: boolean) => void;
  onAddTab?: (id: string) => void;
  onDragOver?: DragEventHandler<HTMLDivElement>;
  onDrop?: DragEventHandler<HTMLDivElement>;
}) {
  const [localCollapsed, setCollapsed] = useState(branch.tab.tabLinksCollapsed === true);
  const collapsed = onCollapsedChange ? branch.tab.tabLinksCollapsed === true : localCollapsed;
  if (!branch.children.length) return <>{renderTab(branch, parentId)}</>;
  return <div className="folder-tab-branch" style={websiteThemeStyle(color)} onDragOver={onDragOver} onDrop={onDrop}>
    <div className="folder-tab-branch-header" data-add-tab={!!onAddTab || undefined}>
      {renderTab(branch, parentId)}
      {onAddTab && <button type="button" className="folder-tab-branch-add"
        aria-label={`Add nested tab to ${branch.tab.customName || branch.tab.name}`}
        title="Add nested tab" onClick={event => {
          event.stopPropagation();
          setCollapsed(false);
          onCollapsedChange?.(branch.tab.id, false);
          onAddTab(branch.tab.id);
        }}><Plus size={13} /></button>}
      <button type="button" className="folder-tab-branch-toggle"
        aria-label={`${collapsed ? 'Expand' : 'Collapse'} links from ${branch.tab.customName || branch.tab.name}`}
        aria-expanded={!collapsed} onClick={() => { setCollapsed(!collapsed); onCollapsedChange?.(branch.tab.id, !collapsed); }}>
        <ChevronDown size={13} style={{ transform: collapsed ? 'rotate(-90deg)' : undefined }} />
      </button>
    </div>
    {!collapsed && <div className="folder-tab-branch-children">
      {branch.children.map(child => <FolderTabBranch key={child.tab.id} branch={child} parentId={parentId || branch.tab.id} renderTab={renderTab} />)}
    </div>}
  </div>;
}
