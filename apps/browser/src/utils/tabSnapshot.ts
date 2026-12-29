import type { IApp } from '../types';
import { AppManager } from './AppManager';
import { STORAGE_KEY } from './constant';
import { LocalStorage } from './LocalStorage';
import { quickTabStore } from './quickTabs';
import { windowWorkspace } from './windowWorkspace';

let cached:
  | { raw: string; workspace: unknown; quick: unknown; tabs: IApp[] }
  | undefined;

/**
 * This window's tabs for reading while rendering. `AppManager.getAll()` parses
 * the whole saved list, inline icons included, so every caller may edit its own
 * copy. This returns one shared list until something changes: never edit it.
 */
export function tabSnapshot(): readonly IApp[] {
  const read = () => ({
    raw: LocalStorage.get(STORAGE_KEY.USER_APPS) || '',
    workspace: windowWorkspace.state(),
    quick: quickTabStore.source(),
  });
  const now = read();
  if (
    cached &&
    cached.workspace === now.workspace &&
    cached.quick === now.quick &&
    cached.raw === now.raw
  )
    return cached.tabs;
  const tabs = AppManager.getAll();
  // Reading can migrate the saved list, so key the cache on what is stored now.
  const stored = read();
  cached = stored.raw ? { ...stored, tabs } : undefined;
  return tabs;
}
