import { act, renderHook } from '@testing-library/react';
import {
  useGroupExpansion,
  GROUP_EXPANSION_SAVE_DELAY,
  groupExpansionKey,
} from '../utils/hooks/useGroupExpansion';
import { AppManager } from '../utils/AppManager';
import type { IApp } from '../types';

jest.mock('../utils/AppManager', () => ({
  AppManager: { getAll: jest.fn(), set: jest.fn() },
}));
const locked = new Set<string>();
jest.mock('../utils/groupAccess', () => ({
  lockedGroup: (tab: IApp) => locked.has(tab.id),
}));
const base = {
  id: 'one',
  sessionId: 'shared',
  name: 'Docs',
  url: 'https://example.test',
  icon: '',
  spaceId: 'work',
  sessionChromeCollapsed: false,
} as IApp;
let tabs: IApp[];
let tasks: Map<number, () => void>;
let taskId = 0;
const originalIdle = window.requestIdleCallback;
const originalCancel = window.cancelIdleCallback;
beforeEach(() => {
  jest.useFakeTimers();
  locked.clear();
  tabs = [
    base,
    { ...base, id: 'two' },
    { ...base, id: 'other-space', spaceId: 'personal' },
  ];
  tasks = new Map();
  window.requestIdleCallback = jest.fn((callback) => {
    const id = ++taskId;
    tasks.set(id, () =>
      callback({ didTimeout: false, timeRemaining: () => 20 }),
    );
    return id;
  });
  window.cancelIdleCallback = jest.fn((id) => {
    tasks.delete(id);
  });
  jest
    .mocked(AppManager.getAll)
    .mockReset()
    .mockImplementation(() => tabs);
  jest
    .mocked(AppManager.set)
    .mockReset()
    .mockImplementation((next) => {
      tabs = next;
    });
});
afterEach(() => jest.useRealTimers());
afterAll(() => {
  window.requestIdleCallback = originalIdle;
  window.cancelIdleCallback = originalCancel;
});
function flush() {
  act(() => {
    jest.advanceTimersByTime(GROUP_EXPANSION_SAVE_DELAY);
    const work = [...tasks.values()];
    tasks.clear();
    work.forEach((task) => task());
  });
}

test('collapses all groups in a space immediately and saves once without removing tabs', () => {
  tabs.push(
    { ...base, id: 'collection', sessionId: 'collection', folderId: 'folder' },
    { ...base, id: 'favorite', sessionId: 'favorite', favorite: true },
    { ...base, id: 'locked', sessionId: 'locked' },
  );
  locked.add('locked');
  const original = tabs.map(tab => ({ ...tab }));
  const { result } = renderHook(() => useGroupExpansion(tabs, jest.fn()));
  act(() => result.current.collapseAll('work'));
  expect(result.current.isExpanded(base)).toBe(false);
  expect(result.current.isExpanded(tabs[3])).toBe(false);
  expect(result.current.isExpanded(tabs[2])).toBe(true);
  expect(result.current.isExpanded(tabs[4])).toBe(true);
  expect(result.current.isExpanded(tabs[5])).toBe(true);
  expect(AppManager.getAll).not.toHaveBeenCalled();
  expect(AppManager.set).not.toHaveBeenCalled();
  flush();
  expect(AppManager.set).toHaveBeenCalledTimes(1);
  expect(tabs).toEqual(original.map(tab =>
    ['one', 'two', 'collection'].includes(tab.id)
      ? { ...tab, sessionChromeCollapsed: true } : tab));
  act(() => result.current.collapseAll('work'));
  flush();
  expect(AppManager.set).toHaveBeenCalledTimes(1);
});

test('updates the visible toggle immediately and coalesces rapid clicks into one space-scoped save', () => {
  const { result, rerender } = renderHook(
    ({ list }) => useGroupExpansion(list, jest.fn()),
    { initialProps: { list: tabs } },
  );
  act(() => result.current.setExpanded(base, false));
  expect(result.current.isExpanded(base)).toBe(false);
  expect(AppManager.getAll).not.toHaveBeenCalled();
  expect(AppManager.set).not.toHaveBeenCalled();
  act(() => result.current.setExpanded(base, true));
  act(() => result.current.setExpanded(base, false));
  expect(tasks.size).toBe(0);
  act(() => jest.advanceTimersByTime(GROUP_EXPANSION_SAVE_DELAY - 1));
  expect(AppManager.getAll).not.toHaveBeenCalled();
  expect(tasks.size).toBe(0);
  act(() => jest.advanceTimersByTime(1));
  expect(tasks.size).toBe(1);
  flush();
  expect(AppManager.set).toHaveBeenCalledTimes(1);
  expect(
    tabs
      .filter((tab) => tab.spaceId === 'work')
      .every((tab) => tab.sessionChromeCollapsed),
  ).toBe(true);
  expect(
    tabs.find((tab) => tab.id === 'other-space')?.sessionChromeCollapsed,
  ).toBe(false);
  rerender({ list: tabs });
  expect(result.current.isExpanded(tabs[0])).toBe(false);
});

test('saves explicit favorite folder toggles without changing placement or another space', () => {
  tabs = tabs.map(tab => ({ ...tab, favorite: true, groupDisplay: 'folder' }));
  const { result } = renderHook(() => useGroupExpansion(tabs, jest.fn()));
  act(() => result.current.setExpanded(tabs[0], false));
  flush();
  expect(tabs.map(tab => tab.sessionChromeCollapsed)).toEqual([true, true, false]);
  expect(tabs.every(tab => tab.favorite && tab.groupDisplay === 'folder')).toBe(true);
  act(() => result.current.setExpanded(tabs[0], true));
  tabs = tabs.map(tab => ({ ...tab, favorite: false }));
  flush();
  expect(AppManager.set).toHaveBeenCalledTimes(1);
});

test('legacy view state does not write workspace data and an external unload takes precedence', () => {
  const legacy: IApp = { ...base, sessionChromeCollapsed: undefined };
  const { result, rerender } = renderHook(
    ({ list }) => useGroupExpansion(list, jest.fn()),
    { initialProps: { list: [legacy] } },
  );
  expect(result.current.isExpanded(legacy)).toBe(false);
  act(() => result.current.setExpanded(legacy, true));
  expect(result.current.isExpanded(legacy)).toBe(true);
  expect(tasks.size).toBe(0);
  const unloaded = { ...legacy, sessionChromeCollapsed: true };
  rerender({ list: [unloaded] as IApp[] });
  expect(result.current.isExpanded(unloaded)).toBe(false);
  expect(AppManager.set).not.toHaveBeenCalled();
});

test('bulk collapse persists legacy groups and respects a newer individual toggle', () => {
  tabs = [
    { ...base, sessionChromeCollapsed: undefined },
    { ...base, id: 'legacy-other', sessionId: 'legacy-other', sessionChromeCollapsed: undefined },
  ];
  const { result } = renderHook(() => useGroupExpansion(tabs, jest.fn()));
  act(() => result.current.setExpanded(tabs[0], true));
  act(() => result.current.collapseAll('work'));
  expect(result.current.isExpanded(tabs[0])).toBe(false);
  act(() => result.current.setExpanded(tabs[0], true));
  flush();
  expect(AppManager.set).toHaveBeenCalledTimes(1);
  expect(tabs.map(tab => tab.sessionChromeCollapsed)).toEqual([false, true]);
});

test('ignores stale work after locking, moving, deleting or externally collapsing the group', () => {
  const { result } = renderHook(() => useGroupExpansion(tabs, jest.fn()));
  act(() => result.current.setExpanded(base, false));
  locked.add('one');
  flush();
  expect(AppManager.set).not.toHaveBeenCalled();
  locked.clear();
  act(() => result.current.setExpanded(base, false));
  tabs = tabs.map((tab) =>
    tab.spaceId === 'work' ? { ...tab, spaceId: 'moved' } : tab,
  );
  flush();
  expect(AppManager.set).not.toHaveBeenCalled();
  tabs = [base];
  act(() => result.current.setExpanded(base, false));
  tabs = [{ ...base, sessionChromeCollapsed: true }];
  flush();
  expect(AppManager.set).not.toHaveBeenCalled();
  act(() => result.current.setExpanded(base, false));
  tabs = [];
  flush();
  expect(AppManager.set).not.toHaveBeenCalled();
});

test('skips a no-op save, cancels pending work on unmount and reports save failures', () => {
  const error = jest.fn();
  const { result, unmount } = renderHook(() => useGroupExpansion(tabs, error));
  act(() => result.current.setExpanded(base, false));
  act(() => result.current.setExpanded(base, true));
  flush();
  expect(AppManager.set).not.toHaveBeenCalled();
  jest.mocked(AppManager.set).mockImplementation(() => {
    throw new Error('Storage unavailable');
  });
  act(() => result.current.setExpanded(base, false));
  flush();
  expect(error).toHaveBeenCalledWith(
    expect.objectContaining({ message: 'Storage unavailable' }),
  );
  expect(result.current.isExpanded(base)).toBe(true);
  act(() => result.current.setExpanded(base, false));
  act(() => jest.advanceTimersByTime(GROUP_EXPANSION_SAVE_DELAY));
  expect(tasks.size).toBe(1);
  unmount();
  expect(tasks.size).toBe(0);
});

test('fallback saves only after the settling delay, animation frame and following task', () => {
  jest.useFakeTimers();
  window.requestIdleCallback =
    undefined as unknown as typeof window.requestIdleCallback;
  let paint!: FrameRequestCallback;
  const request = jest
    .spyOn(window, 'requestAnimationFrame')
    .mockImplementation((callback) => {
      paint = callback;
      return 42;
    });
  const cancel = jest
    .spyOn(window, 'cancelAnimationFrame')
    .mockImplementation(() => {});
  const { result, unmount } = renderHook(() =>
    useGroupExpansion(tabs, jest.fn()),
  );
  act(() => result.current.setExpanded(base, false));
  expect(AppManager.set).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(GROUP_EXPANSION_SAVE_DELAY));
  act(() => paint(0));
  expect(AppManager.set).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(0));
  expect(AppManager.set).toHaveBeenCalledTimes(1);
  unmount();
  request.mockRestore();
  cancel.mockRestore();
  jest.useRealTimers();
});

test('automatic collapse waits without model reads and saves only the inactive group chrome state', () => {
  const active = tabs[2];
  const { result } = renderHook(() => useGroupExpansion(tabs, jest.fn(), { mode: 'after-inactivity', minutes: 1, activeKeys: [groupExpansionKey(active)] }));
  expect(jest.getTimerCount()).toBe(1);
  act(() => jest.advanceTimersByTime(59000));
  expect(AppManager.getAll).not.toHaveBeenCalled();
  expect(AppManager.set).not.toHaveBeenCalled();
  act(() => jest.advanceTimersByTime(1000));
  expect(result.current.isExpanded(base)).toBe(false);
  expect(result.current.isExpanded(active)).toBe(true);
  flush();
  const saved = jest.mocked(AppManager.set).mock.calls.at(-1)![0];
  expect(saved).toEqual(tabs.map(tab => (tab.spaceId === 'work' ? { ...tab, sessionChromeCollapsed: true } : tab)));
});
