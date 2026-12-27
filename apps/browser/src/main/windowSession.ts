import fs from 'fs';
import type { BrowserWindow, Rectangle } from 'electron';
import { writePrivateFile } from './privateFile';

export type WindowSessionEntry = {
  bounds: Rectangle;
  maximized: boolean;
  fullscreen: boolean;
  minimized: boolean;
  focused: boolean;
  groups: string[];
  selectedId?: string;
};

type SessionHost = {
  window: BrowserWindow;
  groups: string[];
  selectedId?: string;
};

export function saveWindowSession(file: string, hosts: SessionHost[]) {
  try {
    const entries = hosts.flatMap(({ window, groups, selectedId }) => {
      if (
        window.isDestroyed() ||
        (!window.isVisible() && !window.isMinimized())
      )
        return [];
      return [
        {
          bounds: window.getNormalBounds(),
          maximized: window.isMaximized(),
          fullscreen: window.isFullScreen(),
          minimized: window.isMinimized(),
          focused: window.isFocused(),
          groups,
          selectedId,
        },
      ];
    });
    writePrivateFile(file, JSON.stringify(entries));
  } catch {
    // Session recovery must never prevent a quit.
  }
}

export function restoreWindowSession(
  file: string,
  areas: Rectangle[],
): WindowSessionEntry[] {
  try {
    if (!areas.length || fs.statSync(file).size > 1024 * 1024) return [];
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(saved) || saved.length > 100) return [];
    const entries: WindowSessionEntry[] = [];
    for (const item of saved) {
      if (
        !item?.bounds ||
        !Array.isArray(item.groups) ||
        !item.groups.every(
          (id: unknown) => typeof id === 'string' && id.length <= 512,
        )
      )
        continue;
      const { x, y, width, height } = item.bounds;
      if (
        ![x, y, width, height].every(Number.isSafeInteger) ||
        width < 320 ||
        height < 240
      )
        continue;
      const overlap = (area: Rectangle) =>
        Math.max(
          0,
          Math.min(x + width, area.x + area.width) - Math.max(x, area.x),
        ) *
        Math.max(
          0,
          Math.min(y + height, area.y + area.height) - Math.max(y, area.y),
        );
      const area = areas.reduce((a, b) => (overlap(b) > overlap(a) ? b : a));
      const w = Math.min(width, area.width);
      const h = Math.min(height, area.height);
      entries.push({
        bounds: {
          width: w,
          height: h,
          x: Math.max(area.x, Math.min(x, area.x + area.width - w)),
          y: Math.max(area.y, Math.min(y, area.y + area.height - h)),
        },
        maximized: item.maximized === true,
        minimized: item.minimized === true,
        fullscreen: item.fullscreen === true,
        focused: item.focused === true,
        groups: item.groups,
        selectedId:
          typeof item.selectedId === 'string' ? item.selectedId : undefined,
      });
    }
    // The first window owns the workspace, even if the old owner was hidden.
    if (entries.length) {
      entries[0].groups = [];
      if (entries.every((entry) => entry.minimized))
        entries[0].minimized = false;
      if (!entries.some((entry) => entry.focused && !entry.minimized))
        entries.find((entry) => !entry.minimized)!.focused = true;
    }
    return entries;
  } catch {
    return [];
  }
}
