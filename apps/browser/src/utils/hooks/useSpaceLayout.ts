import { useEffect, useState } from 'react';
import { isSpaceLayout, spaceLayoutMenu, type SpaceLayout } from '../../browser/spaceLayout';

const key = 'kudium-space-layouts';

function readLayouts(): Record<string, SpaceLayout> {
  try {
    return Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(key) || '{}'))
      .filter((entry): entry is [string, SpaceLayout] => isSpaceLayout(entry[1])));
  } catch { return {}; }
}

export function useSpaceLayout(space: string, fallback: SpaceLayout) {
  const [layouts, setLayouts] = useState(readLayouts);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === key || event.key === null) setLayouts(readLayouts());
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  const override = (id: string) => Object.hasOwn(layouts, id) ? layouts[id] : undefined;
  const menu = (id: string) => spaceLayoutMenu(override(id) ?? fallback, !override(id));
  const change = (id: string, choice: string) => {
    const next = readLayouts();
    if (choice === 'default') delete next[id];
    else if (isSpaceLayout(choice)) next[id] = choice;
    else return;
    localStorage.setItem(key, JSON.stringify(next));
    setLayouts(next);
  };
  return { layout: override(space) ?? fallback, inherited: !override(space), menu, change };
}
