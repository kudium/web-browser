/** @jest-environment node */
import { GroupCollapseScheduler } from '../browser/groupCollapseScheduler';
let scheduler: GroupCollapseScheduler;
let collapse: jest.Mock;
beforeEach(() => { jest.useFakeTimers(); jest.setSystemTime(new Date(2026, 11, 15, 10)); collapse = jest.fn(); scheduler = new GroupCollapseScheduler(collapse); });
afterEach(() => { scheduler.dispose(); jest.useRealTimers(); });
const groups = [{ key: 'active', expanded: true, active: true }, { key: 'idle', expanded: true, active: false }];

it('uses one deadline, protects active groups and owns no timer after collapsing', () => {
  scheduler.update(groups, 'after-inactivity', 60);
  scheduler.update(groups, 'after-inactivity', 60);
  expect(jest.getTimerCount()).toBe(1);
  jest.advanceTimersByTime(59 * 60000);
  expect(collapse).not.toHaveBeenCalled();
  jest.advanceTimersByTime(60000);
  expect(collapse).toHaveBeenCalledWith(['idle']);
  expect(jest.getTimerCount()).toBe(0);
});
it('starts inactivity when an active group is left and resets it on interaction', () => {
  scheduler.update(groups, 'after-inactivity', 5);
  jest.advanceTimersByTime(4 * 60000);
  scheduler.touch('idle');
  scheduler.update(groups.map(group => ({ ...group, active: group.key === 'idle' })), 'after-inactivity', 5);
  jest.advanceTimersByTime(4 * 60000);
  expect(collapse).not.toHaveBeenCalled();
  jest.advanceTimersByTime(60000);
  expect(collapse).toHaveBeenCalledWith(['active']);
});
it('holds hovered/focused groups and respects Never immediately', () => {
  scheduler.update(groups, 'after-inactivity', 1);
  scheduler.hold('idle', true);
  expect(jest.getTimerCount()).toBe(0);
  jest.advanceTimersByTime(10 * 60000);
  scheduler.hold('idle', false);
  expect(jest.getTimerCount()).toBe(1);
  scheduler.update(groups, 'never', 1);
  expect(jest.getTimerCount()).toBe(0);
  expect(collapse).not.toHaveBeenCalled();
});
it('collapses at local midnight and handles waking after a missed deadline', () => {
  jest.setSystemTime(new Date(2026, 11, 15, 23, 59));
  scheduler.update(groups, 'end-of-day', 60);
  jest.advanceTimersByTime(60000);
  expect(collapse).toHaveBeenCalledWith(['idle']);
  collapse.mockClear();
  scheduler.update(groups, 'after-inactivity', 1);
  jest.setSystemTime(new Date(2026, 11, 16, 2));
  jest.advanceTimersByTime(60000);
  expect(collapse).toHaveBeenCalledTimes(1);
});
it('removes moved or deleted groups before a pending deadline', () => {
  scheduler.update(groups, 'after-inactivity', 1);
  scheduler.update([groups[0]], 'after-inactivity', 1);
  expect(jest.getTimerCount()).toBe(0);
  jest.advanceTimersByTime(60000);
  expect(collapse).not.toHaveBeenCalled();
});

it('does not replace the deadline for unchanged updates', () => {
  const timeouts = jest.spyOn(global, 'setTimeout');
  for (let count = 0; count < 100; count++) scheduler.update(groups, 'after-inactivity', 60);
  expect(timeouts).toHaveBeenCalledTimes(1);
  timeouts.mockRestore();
});
