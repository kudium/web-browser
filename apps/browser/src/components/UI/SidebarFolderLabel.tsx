import { ChevronDown } from 'lucide-react';

/** Keep disclosure beside the title, independent of the row action overlay. */
export function SidebarFolderLabel({
  title,
  expanded,
  showChevron = true,
}: {
  title: string;
  expanded: boolean;
  showChevron?: boolean;
}) {
  return (
    <span className="sidebar-folder-label">
      <strong>{title}</strong>
      {showChevron && (
        <ChevronDown
          size={14}
          className="sidebar-folder-chevron"
          data-expanded={expanded || undefined}
          aria-hidden="true"
        />
      )}
    </span>
  );
}
