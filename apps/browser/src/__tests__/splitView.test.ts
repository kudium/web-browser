import {
  MAX_SPLIT_PAGES,
  createSplit,
  filterSplit,
  focusedPageId,
  placeSplitTab,
  repairSplitView,
  restoreSplit,
  resizeSplit,
  selectSplitTab,
  splitCapacity,
  splitIds,
  type SplitView,
} from '../utils/splitView';
import type { IApp } from '../types';

const three: SplitView = {
  panes: ['a', 'b', 'c'].map((id) => ({ key: `p-${id}`, id, weight: 1 })),
  focused: 'p-b',
};
const place = (id: string, at: 'left' | 'right' | number, capacity = 4) => {
  const { split, replaced } = placeSplitTab(three, id, at, capacity);
  return {
    ids: splitIds(split).join(''),
    focused: focusedPageId(split),
    replaced,
  };
};

it('opens the second page on the chosen side of the first', () => {
  expect(splitIds(createSplit('a', 'b', 'right'))).toEqual(['a', 'b']);
  expect(splitIds(createSplit('a', 'b', 'left'))).toEqual(['b', 'a']);
  expect(splitIds(createSplit('a', 'b', 0))).toEqual(['b', 'a']);
  expect(focusedPageId(createSplit('a', 'b', 'left'))).toBe('b');
});

it('focuses pages on screen, changes only the focused pane and never shows one twice', () => {
  expect(selectSplitTab(three, 'c')).toEqual({ ...three, focused: 'p-c' });
  expect(selectSplitTab(three, 'b')).toBe(three);
  expect(splitIds(selectSplitTab(three, 'x'))).toEqual(['a', 'x', 'c']);
  expect(splitIds(selectSplitTab(three, 'c', 'p-a'))).toEqual(['c', 'b', 'a']);
});

it('adds a page at any place while there is room', () => {
  expect(place('x', 'left')).toEqual({ ids: 'axbc', focused: 'x' });
  expect(place('x', 'right')).toEqual({ ids: 'abxc', focused: 'x' });
  expect(place('x', 0).ids).toBe('xabc');
  expect(place('x', 3).ids).toBe('abcx');
});

it('takes over a neighbouring page when full and reports it', () => {
  expect(place('x', 'right', 3)).toEqual({
    ids: 'abx',
    focused: 'x',
    replaced: 'c',
  });
  expect(place('x', 'left', 3)).toEqual({
    ids: 'xbc',
    focused: 'x',
    replaced: 'a',
  });
  expect(place('x', 1, 3).replaced).toBe('b');
});

it('reorders a page already on screen without replacing anything', () => {
  expect(place('a', 3, 3)).toEqual({ ids: 'bca', focused: 'a' });
  expect(place('c', 0, 3).ids).toBe('cab');
  expect(place('a', 'right', 3).ids).toBe('bac');
  expect(place('c', 'left', 3).ids).toBe('acb');
  expect(place('a', 'left', 3).ids).toBe('abc');
  expect(place('c', 'right', 3).ids).toBe('abc');
});

it('closes the panel of a closed tab and keeps focus beside it', () => {
  const apps = (ids: string) =>
    [...ids].map((id) => ({ id, sessionId: 'work' })) as IApp[];
  expect(repairSplitView(three, apps('abcd'))).toBe(three);
  const rest = repairSplitView(three, apps('acd'))!;
  expect(splitIds(rest)).toEqual(['a', 'c']);
  expect(focusedPageId(rest)).toBe('c');
  expect(repairSplitView(three, apps('ad'))).toBeNull();
  expect(filterSplit(three, (pane) => pane.id !== 'c')!.focused).toBe('p-b');
});

it('fits pages to the width, with two always possible', () => {
  expect(splitCapacity(300)).toBe(2);
  expect(splitCapacity(735)).toBe(2);
  expect(splitCapacity(736)).toBe(3);
  expect(splitCapacity(5000)).toBe(MAX_SPLIT_PAGES);
});

it('moves one divider without disturbing the other pages', () => {
  expect(resizeSplit([1, 1, 2], 0, 0.75)).toEqual([1.5, 0.5, 2]);
});

it('restores window-local weights and focus only for valid available panes', () => {
  const tabs = ['a', 'b'].map(id => ({ id } as IApp));
  const pair = [{ id: 'a', weight: 0.7 }, { id: 'b', weight: 1.3 }];
  const raw = JSON.stringify(pair);
  const restored = restoreSplit(raw, tabs, 'b')!;
  expect(focusedPageId(restored)).toBe('b');
  expect(restored.panes.map(({ id, weight }) => ({ id, weight }))).toEqual(pair);
  expect(restoreSplit(raw, tabs, 'c')).toBeNull();
  expect(restoreSplit(raw, tabs.slice(1), 'b')).toBeNull();
  expect(restoreSplit(JSON.stringify([pair[1], pair[1]]), tabs, 'b')).toBeNull();
  expect(restoreSplit('invalid', tabs, 'b')).toBeNull();
});
