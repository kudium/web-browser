/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { BrowserWindow } from 'electron';
import { saveWindowSession, restoreWindowSession } from '../main/windowSession';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-session-'));
const file = path.join(dir, 'windows.json');
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
const main = { x: 0, y: 25, width: 1440, height: 875 };
const left = { ...main, x: -1440 };
function windowAt(x: number, minimized = false, hidden = false) {
  return {
    isDestroyed: () => false,
    isVisible: () => !hidden && !minimized,
    isMinimized: () => minimized,
    isFocused: () => x < 0,
    isMaximized: () => x === 0,
    isFullScreen: () => x < 0,
    getNormalBounds: () => ({ x, y: 50, width: 950, height: 700 }),
  } as BrowserWindow;
}

it('round trips regular windows, including a minimized window and secondary display', () => {
  saveWindowSession(file, [
    { window: windowAt(0), groups: [], selectedId: 'one' },
    { window: windowAt(-1300), groups: ['work'], selectedId: 'two' },
    { window: windowAt(100, true), groups: [] },
    { window: windowAt(200, false, true), groups: [] },
  ]);
  const restored = restoreWindowSession(file, [main, left]);
  expect(restored).toHaveLength(3);
  expect(restored[0]).toMatchObject({ maximized: true, selectedId: 'one' });
  expect(restored[1]).toMatchObject({
    bounds: { x: -1300 },
    fullscreen: true,
    focused: true,
    groups: ['work'],
    selectedId: 'two',
  });
  expect(restored[2].minimized).toBe(true);
  expect(restoreWindowSession(file, [main])[1].bounds.x).toBe(0);
  expect(fs.statSync(file).mode & 0o077).toBe(0);
});

it('keeps one accessible workspace after closing the original owner', () => {
  saveWindowSession(file, [
    { window: windowAt(100, true), groups: ['work'], selectedId: 'two' },
  ]);
  expect(restoreWindowSession(file, [main])[0]).toMatchObject({
    groups: [],
    minimized: false,
    focused: true,
    selectedId: 'two',
  });
  saveWindowSession(file, []);
  expect(restoreWindowSession(file, [main])).toEqual([]);
});

it('ignores corrupt snapshots and invalid geometry', () => {
  for (const data of ['{', '{}', '[{"groups":[],"bounds":{"x":"bad"}}]']) {
    fs.writeFileSync(file, data);
    expect(restoreWindowSession(file, [main])).toEqual([]);
  }
});
