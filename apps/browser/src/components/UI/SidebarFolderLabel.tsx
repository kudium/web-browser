import { ChevronDown } from 'lucide-react';

/** Keep disclosure beside the title, clear of the row actions on the right edge.
    A quiet chevron waits for hover or focus where the icon already shows open or closed. */
export function SidebarFolderLabel({
  title,
  expanded,
  showChevron = true,
  quiet = false,
}: {
  title: string;
  expanded: boolean;
  showChevron?: boolean;
  quiet?: boolean;
}) {
  return (
    <span className="sidebar-folder-label">
      <strong>{title}</strong>
      {showChevron && (
        <ChevronDown
          size={14}
          className="sidebar-folder-chevron"
          data-expanded={expanded || undefined}
          data-quiet={quiet || undefined}
          aria-hidden="true"
        />
      )}
    </span>
  );
}
