import type { HTMLAttributes, ReactNode } from 'react';

/** Keep window dragging independent of the search and action hit targets. */
export function SpaceHeading({ search, children, groupDropActive, ...props }: {
  search: ReactNode;
  groupDropActive?: boolean;
} & HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...props} className="space-heading" data-group-drop-active={groupDropActive || undefined}>
      {search}
      <div className="space-heading-drag-handle" aria-hidden="true" />
      {children}
    </div>
  );
}
