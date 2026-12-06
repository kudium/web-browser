import { useEffect, useState } from 'react';

/** Preserve the existing bottom height and save each horizontal dock independently. */
export function usePanelDockHeight(position: 'top' | 'bottom') {
  const key =
    position === 'bottom' ? 'kudium-panel-height' : 'kudium-panel-top-height';
  const [height, change] = useState(() => {
    try {
      const value = Number(localStorage.getItem(key));
      return Number.isFinite(value) && value >= 180
        ? Math.min(value, 600)
        : 320;
    } catch {
      return 320;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, String(height));
    } catch {
      /* Optional preference. */
    }
  }, [key, height]);
  return { height, change };
}
