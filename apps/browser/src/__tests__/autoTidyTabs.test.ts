import { renderHook, act } from '@testing-library/react';
import { useAutoTidyTabs } from '../utils/hooks/useAutoTidyTabs';
import { AppManager } from '../utils/AppManager';
import { SpaceManager, type Space } from '../utils/SpaceManager';
import type { IApp } from '../types';

jest.mock('../utils/AppManager', () => ({
  AppManager: { getAll: jest.fn(), set: jest.fn() },
}));
jest.mock('../utils/SpaceManager', () => ({
  SpaceManager: { getAll: jest.fn() },
}));
jest.mock('../utils/groupAccess', () => ({ lockedGroup: () => false }));
const space: Space = {
  id: 'work',
  name: 'Work',
  folders: [],
  color: 'iris',
};
const tab = (id: string, url = 'https://example.com'): IApp => ({
  id,
  name: id,
  url,
  icon: '',
  spaceId: 'work',
  sessionId: 'a',
});
const base = [tab('one'), tab('two', 'https://elsewhere.test')];
const added = [tab('new'), ...base];
const report = jest.fn();
const jobs = new Map<number, IdleRequestCallback>();
let serial = 0;
beforeEach(() => {
  jest.clearAllMocks();
  jobs.clear();
  window.requestIdleCallback = jest.fn((fn) => {
    jobs.set(++serial, fn);
    return serial;
  });
  window.cancelIdleCallback = jest.fn((id) => {
    jobs.delete(id);
  });
  jest.mocked(SpaceManager.getAll).mockReturnValue([space]);
  jest.mocked(AppManager.getAll).mockReturnValue(added);
});
const flush = () =>
  act(() => {
    jobs.forEach((fn) => fn({} as IdleDeadline));
    jobs.clear();
  });
const mount = () =>
  renderHook<
    void,
    { tabs: IApp[]; group: string; active?: Space; nesting?: boolean }
  >(
    ({ tabs, group, active = space, nesting = true }) =>
      useAutoTidyTabs(
        active,
        group,
        new Map([['work:a', tabs]]),
        nesting,
        report,
      ),
    { initialProps: { tabs: base, group: 'a', active: space, nesting: true } },
  );

it('stays idle for unchanged membership and only writes on leaving with a mergeable addition', () => {
  const { rerender } = mount();
  rerender({ tabs: base, group: 'b' });
  flush();
  rerender({ tabs: base, group: 'a' });
  jest.mocked(window.requestIdleCallback).mockClear();
  rerender({ tabs: base.map((t) => ({ ...t, name: 'changed' })), group: 'b' });
  expect(window.requestIdleCallback).not.toHaveBeenCalled();
  rerender({ tabs: base, group: 'a' });
  rerender({ tabs: added, group: 'a' });
  expect(window.requestIdleCallback).not.toHaveBeenCalled();
  rerender({ tabs: added, group: 'b' });
  expect(AppManager.getAll).not.toHaveBeenCalled();
  flush();
  expect(AppManager.set).toHaveBeenCalledTimes(1);
  expect(AppManager.set).toHaveBeenCalledWith([
    { ...added[0], parentTabId: 'one' },
    ...base,
  ]);
});
it('ignores unrelated additions without reading or saving the workspace', () => {
  const { rerender } = mount();
  rerender({ tabs: [...base, tab('new', 'https://another.test')], group: 'b' });
  flush();
  expect(AppManager.getAll).not.toHaveBeenCalled();
  expect(AppManager.set).not.toHaveBeenCalled();
});
it('cancels on reentry, retries on exit and cancels on unmount', () => {
  const { rerender, unmount } = mount();
  rerender({ tabs: added, group: 'b' });
  rerender({ tabs: added, group: 'a' });
  expect(jobs.size).toBe(0);
  rerender({ tabs: added, group: 'b' });
  expect(jobs.size).toBe(1);
  unmount();
  expect(jobs.size).toBe(0);
});
it('respects space preference, nesting and a stale tab that was already removed', () => {
  const { rerender } = mount();
  rerender({
    tabs: added,
    group: 'b',
    active: { ...space, autoTidyTabs: false },
  });
  expect(jobs.size).toBe(0);
  rerender({ tabs: base, group: 'a' });
  rerender({ tabs: added, group: 'b', nesting: false });
  expect(jobs.size).toBe(0);
  rerender({ tabs: base, group: 'a' });
  rerender({ tabs: added, group: 'b' });
  jest.mocked(AppManager.getAll).mockReturnValue(base);
  flush();
  expect(AppManager.getAll).toHaveBeenCalledTimes(1);
  expect(AppManager.set).not.toHaveBeenCalled();
});

it('checks existing loose tabs on first exit and respects manually separated tabs', () => {
  const existing = [
    ...base,
    tab('loose'),
    { ...tab('detached'), parentTabId: null },
  ];
  jest.mocked(AppManager.getAll).mockReturnValue(existing);
  const { rerender } = mount();
  rerender({ tabs: existing, group: 'a' });
  rerender({ tabs: existing, group: 'b' });
  flush();
  expect(AppManager.set).toHaveBeenCalledWith([
    ...base,
    { ...tab('loose'), parentTabId: 'one' },
    existing[3],
  ]);
});

it.each(['about:blank', 'https://redirect.example.net'])('rechecks %s when its destination arrives after leaving', (start) => {
  const { rerender } = mount();
  rerender({ tabs: [...base, tab('new', start)], group: 'b' });
  flush();
  expect(AppManager.set).not.toHaveBeenCalled();
  rerender({ tabs: added, group: 'b' });
  flush();
  expect(AppManager.set).toHaveBeenCalledWith([
    { ...added[0], parentTabId: 'one' },
    ...base,
  ]);
});


it('nests a newly added sibling subdomain on group exit without rewriting other tabs', () => {
  const existing = [tab('docs', 'https://docs.example.co.uk'), tab('other', 'https://shop.other.co.uk')];
  const pages = [...existing, tab('support', 'https://support.example.co.uk/tickets')];
  const {rerender} = mount();
  rerender({tabs:existing,group:'a'});
  rerender({tabs:existing,group:'b'});
  flush();
  expect(AppManager.set).not.toHaveBeenCalled();
  rerender({tabs:pages,group:'a'});
  jest.mocked(AppManager.getAll).mockReturnValue(pages);
  rerender({tabs:pages,group:'b'});
  flush();
  expect(AppManager.set).toHaveBeenCalledWith([...existing,{...pages[2],parentTabId:'docs'}]);
});

it('regroups tabs left loose by a closed parent, but not ones moved to the main list', () => {
  const nested = [tab('root'), { ...tab('a1'), parentTabId: 'root' }, { ...tab('a2'), parentTabId: 'root' }, { ...tab('kept'), parentTabId: 'root' }];
  const { rerender } = mount();
  rerender({ tabs: nested, group: 'a' });
  rerender({ tabs: nested, group: 'b' });
  flush();
  expect(AppManager.set).not.toHaveBeenCalled();
  const loose = [nested[1], nested[2], { ...nested[3], parentTabId: null }];
  jest.mocked(AppManager.getAll).mockReturnValue(loose);
  rerender({ tabs: loose, group: 'a' });
  rerender({ tabs: loose, group: 'b' });
  flush();
  expect(AppManager.set).toHaveBeenCalledWith([loose[0], { ...loose[1], parentTabId: 'a1' }, loose[2]]);
});

it('settles after tidying instead of saving again', () => {
  const { rerender } = mount();
  rerender({ tabs: added, group: 'b' });
  flush();
  const tidied = jest.mocked(AppManager.set).mock.calls[0][0] as IApp[];
  rerender({ tabs: tidied, group: 'b' });
  expect(jobs.size).toBe(0);
  expect(AppManager.set).toHaveBeenCalledTimes(1);
});
