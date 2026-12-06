import {
  PANEL_DOCK_POSITIONS,
  type PanelDockPosition,
} from '../../utils/panelDock';
import { PanelBottom, PanelRight, PanelLeft, PanelTop } from 'lucide-react';
import { usePanelDock } from '../../utils/hooks/usePanelDock';
import { useContext } from 'react';
import { SidebarPageDockContext } from './SidebarPageDockContext';
/** A native select does not suspend the page or stretch its snapshot. */
export function PanelDockButton() {
  const fallback = usePanelDock();
  const placement = useContext(SidebarPageDockContext);
  const { position, change } = placement || fallback;
  const Icon = {
    left: PanelLeft,
    right: PanelRight,
    top: PanelTop,
    bottom: PanelBottom,
  }[position];
  return (
    <span className="panel-dock-button">
      <Icon size={15} aria-hidden="true" />
      <select
        aria-label="Panel dock position"
        value={position}
        onChange={(event) => change(event.target.value as PanelDockPosition)}
      >
        {PANEL_DOCK_POSITIONS.map((dock) => (
          <option
            key={dock}
            value={dock}
          >{`Dock ${placement ? 'panel' : 'panels'} ${dock}`}</option>
        ))}
      </select>
    </span>
  );
}
