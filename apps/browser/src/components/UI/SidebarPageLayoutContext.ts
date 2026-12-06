import { createContext } from 'react';
import type { NativeMenuItem } from '../../browser/nativeUi';
import type { SidebarPage } from '../../utils/hooks/useSidebarPages';
export const PANEL_DRAG_MIME = 'application/x-kudium-sidebar-page';
export const SidebarPageLayoutContext = createContext<{
  page: SidebarPage;
  items: () => NativeMenuItem[];
  select: (choice: string) => void;
  move: (direction: -1 | 1) => void;
  startDrag?: () => void;
  endDrag?: () => void;
} | null>(null);
