import { useEffect, useState } from 'react';
import { browser } from '../../browser/client';
import type { TabThumbnail } from '../../browser/tabThumbnails';

/** One subscription shared by the workspace's tab-preview consumers. */
export function useTabThumbnails() {
  const [frames, setFrames] = useState<Record<string, TabThumbnail>>({});
  useEffect(() => {
    let live = true;
    const stop = browser.onTabThumbnails(update => {
      if (!live) return;
      setFrames(previous => {
        const next: Record<string, TabThumbnail> = update.reset ? {} : { ...previous };
        for (const frame of update.updates) {
          if (frame.image) next[frame.id] = frame;
          else delete next[frame.id];
        }
        return next;
      });
    });
    return () => { live = false; stop(); };
  }, []);
  return frames;
}
