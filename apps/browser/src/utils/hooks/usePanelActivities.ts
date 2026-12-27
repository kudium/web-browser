import { useEffect, useState } from 'react';
import { browser } from '../../browser/client';
import {
  devicePanelActivity,
  samePanelActivity,
  type PanelActivity,
} from '../../browser/panelActivities';

/** Panels where AI is working, in any window. Updates arrive as events. */
export function usePanelActivities(): PanelActivity[] {
  const [device, setDevice] = useState<PanelActivity>();
  useEffect(() => {
    let live = true;
    let revision = 0;
    const read = () => {
      const current = ++revision;
      browser
        .devices({ action: 'state' })
        .then((state) => {
          if (!live || current !== revision) return undefined;
          const next = devicePanelActivity(state?.activity);
          setDevice((previous) =>
            samePanelActivity(previous, next) ? previous : next,
          );
          return undefined;
        })
        .catch(() => {
          // Private windows have no Devices panel.
        });
    };
    const off = browser.onDevices(read);
    read();
    return () => {
      live = false;
      off();
    };
  }, []);
  return device ? [device] : [];
}
