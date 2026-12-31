/** @jest-environment node */
import { BrowserAutoLock } from '../main/browserAutoLock';

const minute = 60_000;
const enabled = {
  enabled: true,
  locked: false,
  touchID: false,
  touchAvailable: false,
  allowAI: false,
  idleMinutes: 0,
  screenDelayMinutes: 0,
};
const lock = jest.fn();
let timer: BrowserAutoLock;
beforeEach(() => {
  jest.useFakeTimers();
  lock.mockClear();
  timer = new BrowserAutoLock(lock);
});
afterEach(() => {
  timer.dispose();
  jest.useRealTimers();
});

it('counts inactivity across windows without creating a timer for each input', () => {
  timer.configure({ ...enabled, idleMinutes: 5 });
  jest.advanceTimersByTime(4 * minute);
  for (let i = 0; i < 100; i++) timer.activity();
  expect(jest.getTimerCount()).toBe(1);
  jest.advanceTimersByTime(5 * minute - 1);
  expect(lock).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(lock).toHaveBeenCalledTimes(1);
});
it('checks elapsed wall time before accepting late input or waking from suspended timers', () => {
  timer.configure({ ...enabled, idleMinutes: 1 });
  jest.setSystemTime(Date.now() + minute);
  timer.activity();
  expect(lock).toHaveBeenCalledTimes(1);
  timer.configure({ ...enabled, screenDelayMinutes: 120 });
  timer.depart('sleep');
  jest.setSystemTime(Date.now() + 120 * minute);
  timer.returnFrom('sleep');
  expect(lock).toHaveBeenCalledTimes(2);
});
it('shares a single grace period between sleep and screen lock and cancels only on full return', () => {
  timer.configure({ ...enabled, screenDelayMinutes: 10 });
  timer.depart('screen');
  jest.advanceTimersByTime(4 * minute);
  timer.depart('sleep');
  timer.returnFrom('screen');
  jest.advanceTimersByTime(6 * minute);
  expect(lock).toHaveBeenCalledTimes(1);
  timer.returnFrom('sleep');
  timer.configure({ ...enabled, screenDelayMinutes: 10 });
  lock.mockClear();
  timer.depart('screen');
  jest.advanceTimersByTime(9 * minute);
  timer.returnFrom('screen');
  jest.advanceTimersByTime(30 * minute);
  expect(lock).not.toHaveBeenCalled();
});
it('uses the earlier deadline and ignores input while away', () => {
  timer.configure({ ...enabled, idleMinutes: 10, screenDelayMinutes: 5 });
  jest.advanceTimersByTime(8 * minute);
  timer.depart('screen');
  timer.activity();
  jest.advanceTimersByTime(2 * minute);
  expect(lock).toHaveBeenCalledTimes(1);
});
it('honors immediate and never, clears timers when disabled or locked and restarts after unlock', () => {
  timer.configure(enabled);
  timer.depart('screen');
  expect(lock).toHaveBeenCalledTimes(1);
  timer.configure({ ...enabled, locked: true, idleMinutes: 10 });
  expect(jest.getTimerCount()).toBe(0);
  timer.returnFrom('screen');
  timer.configure({ ...enabled, screenDelayMinutes: null });
  timer.depart('sleep');
  jest.advanceTimersByTime(24 * 60 * minute);
  timer.returnFrom('sleep');
  timer.configure({ ...enabled, idleMinutes: 1 });
  timer.configure({ ...enabled, enabled: false });
  timer.depart('screen');
  jest.advanceTimersByTime(minute);
  expect(lock).toHaveBeenCalledTimes(1);
  timer.configure({ ...enabled, idleMinutes: 1 });
  jest.advanceTimersByTime(minute);
  expect(lock).toHaveBeenCalledTimes(2);
});

it('keeps track of overlapping system locks while locked until the computer is available', () => {
  timer.configure(enabled);
  timer.depart('screen');
  timer.configure({ ...enabled, locked: true });
  timer.depart('sleep');
  timer.configure({ ...enabled, locked: true });
  timer.returnFrom('sleep');
  expect(timer.awayFromComputer).toBe(true);
  timer.returnFrom('screen');
  expect(timer.awayFromComputer).toBe(false);
  expect(jest.getTimerCount()).toBe(0);
});
