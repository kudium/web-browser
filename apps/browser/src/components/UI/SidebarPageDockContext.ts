import { type PanelDockPosition } from '../../utils/panelDock';
import { createContext } from 'react';
export const SidebarPageDockContext = createContext<{
  position: PanelDockPosition;
  change: (position: PanelDockPosition) => void;
} | null>(null);
