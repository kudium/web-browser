import type { SpaceIconName } from '../components/UI/iconSymbols';
import { ambientDefaults, validAmbient, type AmbientSettings } from '../browser/ambient';
import { useEffect, useLayoutEffect, useState } from 'react';
import { AppManager } from './AppManager';
import { eventBus } from './EventBus';
import { EVENT_KEY } from './constant';
import { LocalStorage } from './LocalStorage';
import { readSavedList, writeSavedList } from './storageRecovery';

import { resolveAppTheme } from './appTheme';
import { normalizeFocusColor } from './focusColor';
import { emptyWorkspaceAppearance, gradientPreset, safeWorkspaceAppearance, type WorkspaceAppearance } from '../browser/workspaceAppearance';
export { spaceColorValues, primaryContrast } from './appTheme';

export const DEFAULT_SPACE = 'default';
export const SPACE_KEY = 'kudiumbrowser-spaces';
export const ACTIVE_SPACE_KEY = 'kudiumbrowser-active-space';
export const spaceColors = [
  'iris',
  'red',
  'blue',
  'green',
  'amber',
  'pink',
] as const;
export const spaceColorNames = {
  iris: 'Kudium teal',
  red: 'Red',
  blue: 'Blue',
  green: 'Green',
  amber: 'Yellow',
  pink: 'Pink',
};
export type SpaceColor = (typeof spaceColors)[number];
export type { SpaceIconName } from '../components/UI/iconSymbols';
export interface Collection {
  id: string;
  name: string;
  iconImage?: string;
  iconEmoji?: string;
  focusColor?: string;
}
export interface Space {
  appearance?: WorkspaceAppearance;
  icon?: SpaceIconName;
  iconImage?: string;
  iconEmoji?: string;
  customColor?: string;
  defaultGradient?: string;
  frameColor?: string;
  ambient?: AmbientSettings;
  useWebsiteColors?: boolean;
  autoTidyTabs?: boolean;
  id: string;
  name: string;
  color: SpaceColor;
  folders: Collection[];
  selectedAppId?: string;
}
export type SpaceDraft = Omit<Space, 'id' | 'folders' | 'selectedAppId'>;
export function spacePrimaryColor(
  space: Pick<Space, 'color' | 'customColor' | 'defaultGradient' | 'appearance' | 'useWebsiteColors'>,
  themeColor?: string
) {
  return resolveAppTheme(space, themeColor).primary;
}
export function spaceFrameColor(
  space: Pick<
    Space,
    'color' | 'customColor' | 'defaultGradient' | 'appearance' | 'frameColor' | 'useWebsiteColors'
  >,
  themeColor?: string
) {
  return resolveAppTheme(space, themeColor).frame;
}
// Selection belongs to this window. Notify mounted consumers synchronously,
// without broadcasting to other windows or rebuilding shared space metadata.
type SelectionChange = { id: string; selectedAppId?: string } | { activeId: string };
const selectionListeners = new Set<(change: SelectionChange) => void>();
const notifySelection = (change: SelectionChange) =>
  selectionListeners.forEach((listener) => listener(change));

// Seed new Spaces only. Missing ambient settings on a saved Space mean off.
export function newSpaceDefaults(appearance = emptyWorkspaceAppearance()) {
  return {
    autoTidyTabs: true,
    useWebsiteColors: true,
    ambient: { ...ambientDefaults },
    appearance: { ...appearance, panelMode: 'match' as const },
  };
}

export const SpaceManager = {
  getAll(): Space[] {
    const seen = new Set<string>();
    const spaces: Space[] = readSavedList(SPACE_KEY, (value) => {
      const space = value as Space | null;
      return (
        !!space &&
        typeof space.id === 'string' &&
        typeof space.name === 'string'
      );
    })
      .map((value) => {
        const space = value as Space;
        const defaultIcon =
          space.name.toLowerCase() === 'personal' ? 'home' : 'layers';
        const next: Space = {
          ...space,
          appearance: safeWorkspaceAppearance(space.appearance),
          color: spaceColors.includes(space.color) ? space.color : 'iris',
          icon: typeof space.icon === 'string' ? space.icon : defaultIcon,
          folders: Array.isArray(space.folders)
            ? space.folders
                .filter(
                  (folder) =>
                    folder &&
                    typeof folder.id === 'string' &&
                    typeof folder.name === 'string'
                )
                .map((folder) => {
                  const collection = { ...folder };
                  if (typeof collection.iconEmoji !== 'string')
                    delete collection.iconEmoji;
                  if (typeof collection.iconImage !== 'string')
                    delete collection.iconImage;
                  if (collection.focusColor !== undefined) {
                    const color = normalizeFocusColor(collection.focusColor);
                    if (color) collection.focusColor = color;
                    else delete collection.focusColor;
                  }
                  return collection;
                })
            : [],
        };
        (
          [
            'iconEmoji',
            'iconImage',
            'customColor',
            'frameColor',
            'selectedAppId',
          ] as const
        ).forEach((key) => {
          if (typeof next[key] !== 'string') delete next[key];
        });
        if (!gradientPreset(next.defaultGradient)) delete next.defaultGradient;
        if (!validAmbient(next.ambient)) delete next.ambient;
        if (typeof next.autoTidyTabs !== 'boolean') delete next.autoTidyTabs;
        if (typeof next.useWebsiteColors !== 'boolean')
          delete next.useWebsiteColors;
        return next;
      })
      .filter((space) => {
        if (seen.has(space.id)) return false;
        seen.add(space.id);
        return true;
      });
    if (!spaces.length)
      spaces.push({
        ...newSpaceDefaults(),
        id: DEFAULT_SPACE,
        name: 'Personal',
        color: 'iris',
        icon: 'home',
        folders: [],
      });
    // Keep saved sessions reachable when their space/folder metadata is missing.
    AppManager.getAll().forEach((app) => {
      const id = app.spaceId || DEFAULT_SPACE;
      let space = spaces.find((entry) => entry.id === id);
      if (!space) {
        space = {
          id,
          name: 'Recovered space',
          color: 'iris',
          icon: 'layers',
          folders: [],
        };
        spaces.push(space);
      }
      if (
        app.folderId &&
        !space.folders.some((folder) => folder.id === app.folderId)
      )
        space.folders.push({ id: app.folderId, name: 'Recovered folder' });
    });
    let selection: Record<string, string | undefined> = {};
    try {
      selection = JSON.parse(
        LocalStorage.get('kudium-window-selected-tabs') || '{}'
      );
    } catch {
      /* First window selection. */
    }
    return spaces.map((space) => ({
      ...space,
      selectedAppId: selection[space.id] ?? space.selectedAppId,
    }));
  },
  activeId(): string {
    return LocalStorage.get(ACTIVE_SPACE_KEY) || DEFAULT_SPACE;
  },
  select(id: string) {
    if (SpaceManager.activeId() === id) return;
    LocalStorage.set(ACTIVE_SPACE_KEY, id);
    notifySelection({ activeId: id });
  },
  set(spaces: Space[]) {
    writeSavedList(SPACE_KEY, spaces);
    eventBus.dispatch(EVENT_KEY.SPACE_UPDATE);
  },
  reorder(id: string, targetId: string) {
    const spaces = SpaceManager.getAll();
    const from = spaces.findIndex(space => space.id === id);
    const to = spaces.findIndex(space => space.id === targetId);
    if (from < 0 || to < 0 || from === to) return;
    const [moved] = spaces.splice(from, 1);
    spaces.splice(to, 0, moved);
    SpaceManager.set(spaces);
  },
  add(
    name: string,
    color: SpaceColor,
    icon: SpaceIconName = 'layers',
    style: Omit<Space, 'id' | 'name' | 'color' | 'icon' | 'folders' | 'selectedAppId'> = {}
  ) {
    const space = {
      ...newSpaceDefaults(),
      ...style,
      id: crypto.randomUUID(),
      name: name.trim(),
      color,
      icon,
      folders: [],
    };
    SpaceManager.set([...SpaceManager.getAll(), space]);
    SpaceManager.select(space.id);
    window.electron?.telemetry?.feature('space_created');
    return space;
  },
  saveDraft(id: string | undefined, draft: SpaceDraft): string {
    const style = {
      iconImage: draft.iconImage || undefined,
      iconEmoji: draft.iconEmoji || undefined,
      customColor: draft.customColor || undefined,
      defaultGradient: gradientPreset(draft.defaultGradient)?.id,
      frameColor: draft.frameColor || undefined,
      ambient: draft.ambient,
      appearance: draft.appearance,
      useWebsiteColors: draft.useWebsiteColors,
      autoTidyTabs: draft.autoTidyTabs,
    };
    if (!id) return SpaceManager.add(draft.name, draft.color, draft.icon, style).id;
    SpaceManager.update(id, {
      ...style,
      name: draft.name.trim(),
      color: draft.color,
      icon: draft.icon,
    });
    return id;
  },
  update(id: string, changes: Partial<Space>) {
    if (Object.keys(changes).length === 1 && 'selectedAppId' in changes) {
      let selection: Record<string, string | undefined> = {};
      try {
        selection = JSON.parse(
          LocalStorage.get('kudium-window-selected-tabs') || '{}'
        );
      } catch {
        /* First selection. */
      }
      if (selection[id] === changes.selectedAppId) return;
      selection[id] = changes.selectedAppId;
      LocalStorage.set(
        'kudium-window-selected-tabs',
        JSON.stringify(selection)
      );
      notifySelection({ id, selectedAppId: changes.selectedAppId });
      return;
    }
    SpaceManager.set(
      SpaceManager.getAll().map((space) =>
        space.id === id ? { ...space, ...changes } : space
      )
    );
  },
  remove(id: string) {
    const spaces = SpaceManager.getAll();
    if (spaces.length === 1) return;
    const remaining = spaces.filter((space) => space.id !== id);
    const destination = remaining[0].id;
    // Preserve instance IDs and sessions when removing an organizational space.
    AppManager.set(
      AppManager.getAll().map((item) =>
        (item.spaceId || DEFAULT_SPACE) === id
          ? { ...item, spaceId: destination, folderId: undefined }
          : item
      )
    );
    SpaceManager.set(remaining);
    if (SpaceManager.activeId() === id) SpaceManager.select(destination);
  },
};
export function useSpaces() {
  const [spaces, setSpaces] = useState(SpaceManager.getAll);
  const [activeId, setActiveId] = useState(SpaceManager.activeId);
  useEffect(() => {
    const update = () => {
      setSpaces(SpaceManager.getAll());
      setActiveId(SpaceManager.activeId());
    };
    const selection = (change: SelectionChange) => {
      if ('activeId' in change) setActiveId(change.activeId);
      else setSpaces((previous) => {
        const space = previous.find((entry) => entry.id === change.id);
        if (!space || space.selectedAppId === change.selectedAppId) return previous;
        return previous.map((entry) => entry === space
          ? { ...entry, selectedAppId: change.selectedAppId } : entry);
      });
    };
    selectionListeners.add(selection);
    const unsubscribe = eventBus.on(EVENT_KEY.SPACE_UPDATE, update);
    const onStorage = (event: StorageEvent) => {
      if (event.key === SPACE_KEY || event.key === null) update();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      unsubscribe();
      selectionListeners.delete(selection);
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  const active = spaces.find(space => space.id === activeId) || spaces[0];
  useLayoutEffect(() => {
    // The shared preference seeds a new window only. Pin the displayed space
    // locally, including a fallback after removal, so event handlers and the
    // sidebar agree even when another window switches spaces.
    const current = SpaceManager.activeId();
    if (current !== activeId && current !== active.id) return;
    try {
      if (window.sessionStorage.getItem(ACTIVE_SPACE_KEY) !== active.id)
        window.sessionStorage.setItem(ACTIVE_SPACE_KEY, active.id);
    } catch {
      // The workspace can still render when browser storage is unavailable.
    }
    if (active.id !== activeId) setActiveId(active.id);
  }, [active.id, activeId]);
  return { spaces, activeId: active.id, active };
}
