import { createContext, useEffect, useState } from 'react';
import { resolveAppTheme, type AppTheme } from './appTheme';
import type { Space } from './SpaceManager';
import { safeWorkspaceAppearance, type WorkspaceAppearance } from '../browser/workspaceAppearance';

export interface ActiveSpaceTheme {
  spaceId: string;
  color?: string;
}

/** Window-local page color; never replaces the saved space configuration. */
export const SpaceThemeContext = createContext<
  (theme: ActiveSpaceTheme | undefined) => void
>(() => {});

/** All app windows consume the browser owner's resolved theme through one bridge. */
export function useAppTheme(space: Space, pageTheme?: ActiveSpaceTheme) {
  const producer =
    new URL(window.location.href).searchParams.get('view') === 'main';
  const [browserAppearance, setBrowserAppearance] = useState<WorkspaceAppearance | undefined>(() => window.electron?.appTheme?.initialAppearance);
  const [ready, setReady] = useState(!window.electron?.browser?.preferences);
  useEffect(() => {
    if (!producer) return;
    let live = true, changed = false;
    const off = window.electron?.browser?.onPreferences?.((preferences) => { changed = true; setBrowserAppearance(safeWorkspaceAppearance(preferences.workspaceAppearance)); setReady(true); });
    window.electron?.browser?.preferences?.('get').then(preferences => { if (live && !changed) { setBrowserAppearance(safeWorkspaceAppearance(preferences.workspaceAppearance)); setReady(true); } }).catch(() => { if (live) setReady(true); });
    return () => { live = false; off?.(); };
  }, [producer]);
  const local = resolveAppTheme(
    space,
    pageTheme?.spaceId === space.id ? pageTheme.color : undefined,
    browserAppearance
  );
  const [inherited, setInherited] = useState<AppTheme>();
  useEffect(() => {
    const bridge = window.electron?.appTheme;
    if (!bridge || producer) return undefined;
    let live = true;
    const update = (theme: AppTheme | undefined) => {
      if (live) setInherited(theme);
    };
    let receivedUpdate = false;
    const off = bridge.onChanged((theme) => {
      receivedUpdate = true;
      update(theme);
    });
    bridge
      .get()
      .then((theme) => {
        if (!receivedUpdate) update(theme);
      })
      .catch(() => {});
    return () => {
      live = false;
      off();
    };
  }, [producer]);
  useEffect(() => {
    if (producer && ready) window.electron?.appTheme?.publish(local).catch(() => {});
  }, [producer, ready, local.spaceId, local.primary, local.frame, local.contrast, JSON.stringify(local.appearance)]);
  return producer ? local : inherited || local;
}
