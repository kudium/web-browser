import { act, renderHook } from '@testing-library/react';
import { SpaceManager, useSpaces, type Space } from '../utils/SpaceManager';
import { AppManager } from '../utils/AppManager';
import { eventBus } from '../utils/EventBus';
import { EVENT_KEY } from '../utils/constant';

jest.mock('../utils/EventBus', () => ({
  eventBus: { dispatch: jest.fn(), on: jest.fn(() => () => {}) },
}));

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  jest.clearAllMocks();
});

it('switches synchronously without rebuilding metadata, scanning tabs or broadcasting selection', () => {
  SpaceManager.set([
    { id: 'default', name: 'Personal', color: 'iris', folders: [] },
    { id: 'work', name: 'Work', color: 'blue', folders: [], selectedAppId: 'saved' },
  ]);
  const { result, unmount } = renderHook(useSpaces);
  const original = result.current.spaces;
  const getAll = jest.spyOn(AppManager, 'getAll');
  (eventBus.dispatch as jest.Mock).mockClear();
  for (let index = 0; index < 100; index += 1) {
    act(() => SpaceManager.select(index % 2 ? 'default' : 'work'));
    expect(result.current.activeId).toBe(index % 2 ? 'default' : 'work');
    expect(result.current.spaces).toBe(original);
  }
  act(() => SpaceManager.update('work', { selectedAppId: 'another-tab' }));
  expect(result.current.spaces[0]).toBe(original[0]);
  expect(result.current.spaces[1].selectedAppId).toBe('another-tab');
  const updated = result.current.spaces;
  act(() => SpaceManager.update('work', { selectedAppId: 'another-tab' }));
  expect(result.current.spaces).toBe(updated);
  expect(getAll).not.toHaveBeenCalled();
  expect(eventBus.dispatch).not.toHaveBeenCalled();
  getAll.mockRestore();
  unmount();
});

it('still refreshes shared metadata from another window without replacing local selection', () => {
  SpaceManager.set([{ id: 'work', name: 'Work', color: 'blue', folders: [] }]);
  SpaceManager.select('work');
  SpaceManager.update('work', { selectedAppId: 'local-tab' });
  const { result, unmount } = renderHook(useSpaces);
  const refresh = (eventBus.on as jest.Mock).mock.calls.find(([key]) => key === EVENT_KEY.SPACE_UPDATE)[1];
  localStorage.setItem('kudium-window-selected-tabs', JSON.stringify({ work: 'other-window-tab' }));
  act(() => refresh());
  expect(result.current.active.selectedAppId).toBe('local-tab');
  unmount();
  act(() => SpaceManager.select('default'));
});

it('keeps the displayed space and group click checks aligned after restore and removal', () => {
  const key = 'kudiumbrowser-active-space';
  const personal: Space = { id: 'default', name: 'Personal', color: 'iris', folders: [] };
  const work: Space = { id: 'work', name: 'Work', color: 'blue', folders: [] };
  SpaceManager.set([personal, work]);
  sessionStorage.setItem(key, 'removed');
  localStorage.setItem(key, 'work');
  const { result, unmount } = renderHook(useSpaces);
  expect(result.current.active.id).toBe('default');
  expect(SpaceManager.activeId()).toBe(result.current.active.id);
  expect(localStorage.getItem(key)).toBe('work');
  act(() => SpaceManager.select('work'));
  SpaceManager.set([personal]);
  act(() => window.dispatchEvent(new StorageEvent('storage', { key: 'kudiumbrowser-spaces' })));
  expect(result.current.activeId).toBe('default');
  expect(SpaceManager.activeId()).toBe('default');
  unmount();
});

it('keeps the initial space when another window switches during a tab search', () => {
  const key = 'kudiumbrowser-active-space';
  localStorage.setItem(key, 'work');
  SpaceManager.set([
    { id: 'default', name: 'Personal', color: 'iris', folders: [] },
    { id: 'work', name: 'Work', color: 'blue', folders: [] },
  ]);
  const { result, unmount } = renderHook(useSpaces);
  localStorage.setItem(key, 'default');
  expect(result.current.active.id).toBe('work');
  expect(SpaceManager.activeId()).toBe('work');
  unmount();
});
