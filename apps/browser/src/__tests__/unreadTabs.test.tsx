import { act, renderHook } from '@testing-library/react';
import { useUnreadTabs } from '../utils/hooks/useUnreadTabs';
import { windowWorkspace } from '../utils/windowWorkspace';

beforeEach(() => localStorage.clear());
afterEach(() => jest.restoreAllMocks());

it('remembers manual and automatic marks after a restart and clears only the selected tabs', () => {
  const first = renderHook(useUnreadTabs);
  act(() => {
    first.result.current.update(['manual'], -100);
    first.result.current.update(['ai'], 101);
    first.result.current.update(['ai'], 103);
  });
  first.unmount();
  const restored = renderHook(useUnreadTabs);
  expect([...restored.result.current.marks]).toEqual(expect.arrayContaining([['manual', -100], ['ai', 103]]));
  act(() => restored.result.current.update(['ai']));
  expect([...restored.result.current.marks.keys()]).toEqual(['manual']);
  act(() => restored.result.current.update(['manual']));
  expect(localStorage.length).toBe(0);
});

it('keeps concurrent marks independent and ignores stale storage event values', () => {
  const { result } = renderHook(useUnreadTabs);
  act(() => result.current.update(['first'], 1));
  const key = 'kudium-unread-tab:second';
  localStorage.setItem(key, '4');
  const notify = () => window.dispatchEvent(new StorageEvent('storage', { key, newValue: '3' }));
  act(() => { notify(); });
  expect(result.current.marks.get('second')).toBe(4);
  localStorage.removeItem(key);
  act(() => { notify(); });
  expect([...result.current.marks.keys()]).toEqual(['first']);
});

it('keeps private reminders in memory without reading or changing regular marks', () => {
  localStorage.setItem('kudium-unread-tab:regular', '1');
  jest.spyOn(windowWorkspace, 'state').mockReturnValue({ private: true } as ReturnType<typeof windowWorkspace.state>);
  const { result } = renderHook(useUnreadTabs);
  expect(result.current.marks.size).toBe(0);
  act(() => result.current.update(['private'], -10));
  expect(result.current.marks.has('private')).toBe(true);
  expect(localStorage.length).toBe(1);
  expect(localStorage.getItem('kudium-unread-tab:private')).toBeNull();
});
