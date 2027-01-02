import { createContext } from 'react';
import type { NativeMenuItem } from '../../browser/nativeUi';
import type { SidebarPage } from '../../utils/hooks/useSidebarPages';
import type { PanelDropPoint } from '../../browser/sidebarPanels';

export interface PanelDrag {
  header: HTMLElement;
  pointerId: number;
  startX: number;
  startY: number;
  dockBack?: () => void;
  float?: (point: PanelDropPoint) => void;
}

export const SidebarPageLayoutContext = createContext<{
  page: SidebarPage;
  items: () => NativeMenuItem[];
  select: (choice: string) => void;
  move: (direction: -1 | 1) => void;
  startDrag?: (drag: PanelDrag) => void;
} | null>(null);
