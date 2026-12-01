import { act, renderHook } from '@testing-library/react';
import { useSpaceScope } from '../utils/hooks/useSpaceScope';
import { EMPTY_SPACE_SCOPE } from '../utils/spaceScope';
import type { IApp } from '../types';

const groups = [
  { id: 'a', sessionId: 'work', name: 'Docs' },
  { id: 'b', sessionId: 'life', name: 'Life' },
] as IApp[];
const collections = [{ id: 'collection' }];

test('retains independent scope per space and per window, and handles creation and deletion', () => {
  const first = renderHook(
    ({ space, tabs }) => useSpaceScope(space, tabs, collections),
    { initialProps: { space: 'one', tabs: groups } },
  );
  const otherWindow = renderHook(() =>
    useSpaceScope('one', groups, collections),
  );
  act(() =>
    first.result.current.setScope({ groupIds: ['work'], collectionIds: [] }),
  );
  expect(first.result.current.resolved.groups).toEqual([groups[0]]);
  expect(otherWindow.result.current.resolved.active).toBe(false);
  first.rerender({ space: 'two', tabs: groups });
  expect(first.result.current.resolved.active).toBe(false);
  act(() =>
    first.result.current.setScope({ groupIds: ['life'], collectionIds: [] }),
  );
  first.rerender({ space: 'one', tabs: groups });
  expect(first.result.current.resolved.groups).toEqual([groups[0]]);
  const created = { id: 'new', sessionId: 'new', name: 'New group' } as IApp;
  first.rerender({ space: 'one', tabs: [...groups, created] });
  act(() =>
    first.result.current.setScope({
      groupIds: ['work', 'new'],
      collectionIds: [],
    }),
  );
  expect(first.result.current.resolved.groups).toEqual([groups[0], created]);
  first.rerender({ space: 'one', tabs: [groups[1]] });
  expect(first.result.current.resolved.active).toBe(false);
  expect(first.result.current.resolved.scope).toEqual(EMPTY_SPACE_SCOPE);
  first.rerender({ space: 'one', tabs: groups });
  expect(first.result.current.resolved.active).toBe(false);
});
