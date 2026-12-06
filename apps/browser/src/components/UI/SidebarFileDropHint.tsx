import { FolderOpen } from 'lucide-react';

export function SidebarFileDropHint() {
  return (
    <div className="sidebar-file-drop-hint">
      <FolderOpen size={22} aria-hidden="true" />
      <span>Open a file, import a group or link a project</span>
    </div>
  );
}
