import { act, renderHook } from '@testing-library/react';
import {
  useTabSwitcher,
  TAB_SWITCHER_DELAY,
} from '../utils/hooks/useTabSwitcher';
import { switcherColumns } from '../components/UI/TabSwitcher';
import type { IApp } from '../types';

const tabs = ['one', 'two', 'three'].map((id) => ({
  id,
  name: id,
  url: 'https://example.com',
  icon: '',
  sessionId: id,
})) as IApp[];
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
function setup() {
  const select = jest.fn();
  const hook = renderHook(
    ({ id, items, scope }) => useTabSwitcher(items, id, select, scope),
    {
      initialProps: { id: 'three', items: tabs, scope: 'default' },
    },
  );
  hook.rerender({ id: 'two', items: tabs, scope: 'default' });
  hook.rerender({ id: 'one', items: tabs, scope: 'default' });
  return { ...hook, select };
}
test('quick presses toggle the two most recently active tabs without a dialog', () => {
  const { result, rerender, select } = setup();
  act(() => {
    result.current.handle('tab-switcher-next');
    result.current.handle('tab-switcher-commit');
  });
  expect(select).toHaveBeenLastCalledWith(tabs[1]);
  rerender({ id: 'two', items: tabs, scope: 'default' });
  act(() => {
    result.current.handle('tab-switcher-next');
    result.current.handle('tab-switcher-commit');
  });
  expect(select).toHaveBeenLastCalledWith(tabs[0]);
  act(() => jest.advanceTimersByTime(TAB_SWITCHER_DELAY));
  expect(result.current.shown).toBeUndefined();
});
test('chooser appears after a short hold and supports reverse navigation', () => {
  const { result, select } = setup();
  act(() => result.current.handle('tab-switcher-next'));
  act(() => jest.advanceTimersByTime(TAB_SWITCHER_DELAY - 1));
  expect(result.current.shown).toBeUndefined();
  act(() => jest.advanceTimersByTime(1));
  expect(result.current.shown?.tabs.map((tab) => tab.id)).toEqual([
    'one',
    'two',
    'three',
  ]);
  expect(result.current.shown?.index).toBe(1);
  act(() => result.current.handle('tab-switcher-previous'));
  act(() => result.current.handle('tab-switcher-commit'));
  expect(select).toHaveBeenCalledWith(tabs[0]);
});
test('rapid native chords toggle MRU even before selection props rerender', () => {
  const { result, select } = setup();
  act(() => {
    for (let index = 0; index < 10; index++) {
      result.current.handle('tab-switcher-next');
      result.current.handle('tab-switcher-commit');
    }
    jest.advanceTimersByTime(TAB_SWITCHER_DELAY);
  });
  expect(select.mock.calls.map(([tab]) => tab.id)).toEqual([
    'two',
    'one',
    'two',
    'one',
    'two',
    'one',
    'two',
    'one',
    'two',
    'one',
  ]);
  expect(result.current.shown).toBeUndefined();
});
test('Tab presses while Control is held browse a stable history until release', () => {
  const { result, select } = setup();
  act(() => {
    result.current.handle('tab-switcher-next');
    jest.advanceTimersByTime(TAB_SWITCHER_DELAY);
    result.current.handle('tab-switcher-next');
  });
  expect(result.current.shown?.index).toBe(2);
  expect(select).not.toHaveBeenCalled();
  act(() => result.current.handle('tab-switcher-commit'));
  expect(select).toHaveBeenLastCalledWith(tabs[2]);
  expect(result.current.shown).toBeUndefined();
});
test('unloading removes entries and returns to the previous active tab', () => {
  const { result, rerender, select } = setup();
  act(() => result.current.remove(['one']));
  expect(select).toHaveBeenLastCalledWith(tabs[1]);
  rerender({ id: 'two', items: tabs.slice(1), scope: 'default' });
  act(() => result.current.handle('tab-switcher-next'));
  act(() => jest.advanceTimersByTime(TAB_SWITCHER_DELAY));
  expect(result.current.shown?.tabs.map((tab) => tab.id)).toEqual([
    'two',
    'three',
  ]);
});

test('removal can prune shared history without choosing a tab ahead of the workspace fallback', () => {
  const { result, select } = setup();
  act(() => result.current.remove(['one'], false));
  expect(select).not.toHaveBeenCalled();
  expect(result.current.getRecentTabs().map(tab => tab.id)).toEqual(['two', 'three']);
});

test('removing a background tab keeps the current selection and recent ordering', () => {
  const { result, select } = setup();
  act(() => result.current.remove(['three'], false));
  expect(select).not.toHaveBeenCalled();
  expect(result.current.getRecentTabs().map(tab => tab.id)).toEqual(['one', 'two']);
});
test('removed or locked tabs cannot be committed', () => {
  const { result, rerender, select } = setup();
  act(() => result.current.handle('tab-switcher-next'));
  rerender({ id: 'one', items: [tabs[0], tabs[2]], scope: 'default' });
  act(() => result.current.handle('tab-switcher-commit'));
  expect(select).not.toHaveBeenCalled();
});
test('Escape and space changes cancel pending navigation', () => {
  const { result, rerender, select } = setup();
  act(() => result.current.handle('tab-switcher-next'));
  act(() => result.current.handle('tab-switcher-cancel'));
  expect(select).not.toHaveBeenCalled();
  act(() => result.current.handle('tab-switcher-next'));
  rerender({ id: 'one', items: tabs, scope: 'other' });
  act(() => jest.advanceTimersByTime(TAB_SWITCHER_DELAY));
  expect(result.current.shown).toBeUndefined();
  expect(select).not.toHaveBeenCalled();
});

test('footer recent tabs share shortcut MRU ordering and filter before applying the ten-tab limit', () => {
  const items = Array.from({length:15}, (_,index) => ({ ...tabs[0], id:`tab-${index}` }));
  const { result, rerender } = renderHook(
    ({id, available}) => useTabSwitcher(available, id, jest.fn(), 'default'),
    { initialProps: { id:items[0].id, available:items } },
  );
  for (const item of items) rerender({id:item.id, available:items});
  expect(result.current.getRecentTabs().map(tab => tab.id)).toEqual(
    items.slice(5).reverse().map(tab => tab.id),
  );
  expect(result.current.getRecentTabs(10, tab => Number(tab.id.slice(4)) % 2 === 0).map(tab => tab.id))
    .toEqual(items.filter((_,i) => i % 2 === 0).reverse().map(tab => tab.id));
  act(() => {
    result.current.handle('tab-switcher-next');
    result.current.handle('tab-switcher-commit');
  });
  expect(result.current.getRecentTabs()[0].id).toBe('tab-13');
  rerender({id:'tab-13', available:items.filter(tab => tab.id !== 'tab-14')});
  expect(result.current.getRecentTabs().some(tab => tab.id === 'tab-14')).toBe(false);
  act(() => result.current.remove(['tab-13']));
  expect(result.current.getRecentTabs().some(tab => tab.id === 'tab-13')).toBe(false);
});

const held = (result: { current: ReturnType<typeof useTabSwitcher> }, action = 'tab-switcher-next') => {
  act(() => { result.current.handle(action); });
  act(() => { jest.advanceTimersByTime(TAB_SWITCHER_DELAY); });
  return result.current.shown;
};
test('works before any other tab was opened: this group first, or every tab when alone', () => {
  const items = [tabs[0], { ...tabs[1], sessionId: 'one' }, tabs[2]];
  const select = jest.fn();
  const { result, rerender } = renderHook(({ list }) => useTabSwitcher(list, 'one', select, 'default'), { initialProps: { list: items } });
  expect(held(result)?.tabs.map(tab => tab.id)).toEqual(['one', 'two']);
  act(() => { result.current.handle('tab-switcher-commit'); });
  expect(select).toHaveBeenCalledWith(items[1]);
  const alone = renderHook(() => useTabSwitcher(tabs, 'one', select, 'default'));
  expect(held(alone.result)?.tabs.map(tab => tab.id)).toEqual(['one', 'two', 'three']);
  rerender({ list: [tabs[0]] });
});
test('keeps each space’s order after switching away, and across restarts', () => {
  localStorage.clear();
  const work = tabs.map(tab => ({ ...tab, id: `work-${tab.id}`, sessionId: `work-${tab.id}` }));
  const start = (id: string, items: IApp[], scope: string) => renderHook(props => useTabSwitcher(props.items, props.id, jest.fn(), props.scope, 'recent'), { initialProps: { id, items, scope } });
  const first = start('three', tabs, 'default');
  first.rerender({ id: 'one', items: tabs, scope: 'default' });
  first.rerender({ id: 'work-one', items: work, scope: 'work' });
  expect(first.result.current.getRecentTabs().map(tab => tab.id)).toEqual(['work-one']);
  first.rerender({ id: 'one', items: tabs, scope: 'default' });
  expect(first.result.current.getRecentTabs().map(tab => tab.id)).toEqual(['one', 'three']);
  first.unmount();
  expect(start('one', tabs, 'default').result.current.getRecentTabs().map(tab => tab.id)).toEqual(['one', 'three']);
  localStorage.setItem('recent', '{broken');
  expect(start('one', tabs, 'default').result.current.getRecentTabs().map(tab => tab.id)).toEqual(['one']);
});
test('starts on the latest tab when no page is open, and follows the pointer choice', () => {
  const { result, rerender, select } = setup();
  rerender({ id: undefined as unknown as string, items: tabs, scope: 'default' });
  expect(held(result)?.index).toBe(0);
  act(() => { result.current.highlight('three'); });
  expect(result.current.shown?.index).toBe(2);
  act(() => { result.current.highlight('missing'); result.current.handle('tab-switcher-commit'); });
  expect(select).toHaveBeenLastCalledWith(tabs[2]);
});
test('lays cards out in even rows that fit the window', () => {
  expect([1, 5, 6, 7, 10].map(count => switcherColumns(count, 1440))).toEqual([1, 5, 3, 4, 5]);
  expect(switcherColumns(10, 800)).toBe(3);
  expect(switcherColumns(10, 480)).toBe(2);
});
