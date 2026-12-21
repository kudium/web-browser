import { act, renderHook } from '@testing-library/react';
import { useSpaceLayout } from '../utils/hooks/useSpaceLayout';
import type { SpaceLayout } from '../browser/spaceLayout';

beforeEach(() => localStorage.clear());

test('space overrides survive a restart and can rejoin the current default', () => {
  const useLayout = ({ id, fallback }: { id: string; fallback: SpaceLayout }) =>
    useSpaceLayout(id, fallback);
  const first = renderHook(useLayout, { initialProps: { id: 'work', fallback: 'auto' as SpaceLayout } });
  act(() => first.result.current.change('work', 'groups'));
  expect(first.result.current.layout).toBe('groups');
  first.rerender({ id: 'home', fallback: 'list' });
  expect(first.result.current.layout).toBe('list');
  expect(first.result.current.menu('work').submenu?.filter(option => option.checked).map(option => option.id)).toEqual(['layout:groups']);
  first.unmount();
  const second = renderHook(() => useSpaceLayout('work', 'icons'));
  expect(second.result.current.layout).toBe('groups');
  act(() => second.result.current.change('work', 'default'));
  expect(second.result.current.layout).toBe('icons');
  expect(second.result.current.menu('work').submenu?.[0].checked).toBe(true);
});

test('invalid saved layouts fall back and opening the menu performs no reads', () => {
  localStorage.setItem('kudium-space-layouts', '{"work":"bogus"}');
  const view = renderHook(() => useSpaceLayout('work', 'groups'));
  const read = jest.spyOn(Storage.prototype, 'getItem');
  try {
    expect(view.result.current.layout).toBe('groups');
    expect(view.result.current.menu('work').submenu?.at(-1)?.label).toBe('Group View');
    expect(read).not.toHaveBeenCalled();
  } finally { read.mockRestore(); }
});
