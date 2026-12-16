import type { HTMLAttributes, ReactNode } from 'react';

/** Space name, its actions, then search. The empty part always drags the window. */
export function SpaceHeading({ search, children, groupDropActive, ...props }: {
  search: ReactNode;
  groupDropActive?: boolean;
} & HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...props} className="space-heading" data-group-drop-active={groupDropActive || undefined}>
      {children}
      <div className="space-heading-drag-handle" aria-hidden="true" />
      {search}
    </div>
  );
}
