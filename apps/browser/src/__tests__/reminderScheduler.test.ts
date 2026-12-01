/** @jest-environment node */
import {
  defaultTodoReminders,
  nextReminderAt,
  validateReminderSchedule,
} from '../browser/reminders';
import { ReminderScheduler } from '../main/reminderScheduler';
const monday = (time: string) => new Date(`2026-11-30T${time}:00`).getTime();
let schedule = { ...defaultTodoReminders, enabled: true };
let available = true;
let scheduler: ReminderScheduler;
let delivered: jest.Mock;
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(monday('08:50'));
  schedule = { ...defaultTodoReminders, enabled: true };
  available = true;
  delivered = jest.fn();
  scheduler = new ReminderScheduler(
    () => schedule,
    () => available,
    delivered,
  );
});
afterEach(() => {
  scheduler.dispose();
  jest.useRealTimers();
});
test('one deadline, no polling or reads before delivery; updates replace the timer', () => {
  scheduler.update();
  scheduler.update();
  scheduler.update();
  expect(jest.getTimerCount()).toBe(1);
  jest.advanceTimersByTime(9 * 60000);
  expect(delivered).not.toHaveBeenCalled();
  jest.advanceTimersByTime(60000);
  expect(delivered).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(1);
  jest.advanceTimersByTime(60 * 60000);
  expect(delivered).toHaveBeenCalledTimes(2);
});
test('disabled or inactive owns no timer; returning skips missed slots', () => {
  available = false;
  scheduler.update();
  expect(jest.getTimerCount()).toBe(0);
  jest.setSystemTime(monday('11:10'));
  available = true;
  scheduler.update();
  jest.advanceTimersByTime(49 * 60000);
  expect(delivered).not.toHaveBeenCalled();
  jest.advanceTimersByTime(60000);
  expect(delivered).toHaveBeenCalledTimes(1);
  schedule.enabled = false;
  scheduler.update();
  expect(jest.getTimerCount()).toBe(0);
});
test('snooze delivers after fifteen minutes then rejoins regular slots', () => {
  jest.setSystemTime(monday('10:00'));
  scheduler.snooze();
  jest.advanceTimersByTime(15 * 60000);
  expect(delivered).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(45 * 60000);
  expect(delivered).toHaveBeenCalledTimes(2);
});
test('snooze does not cross quiet hours', () => {
  jest.setSystemTime(monday('16:55'));
  scheduler.snooze();
  jest.advanceTimersByTime(15 * 60000);
  expect(delivered).not.toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(1);
});
test('late callbacks skip a sleeping or busy app instead of replaying alerts', () => {
  scheduler.update();
  jest.setSystemTime(monday('12:00'));
  jest.advanceTimersByTime(10 * 60000);
  expect(delivered).not.toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(1);
});
test('local schedule includes 5pm and skips weekends', () => {
  expect(nextReminderAt(schedule, monday('16:59'))).toBe(monday('17:00'));
  const friday = new Date('2026-12-04T17:00:00').getTime();
  expect(nextReminderAt(schedule, friday)).toBe(
    new Date('2026-12-07T09:00:00').getTime(),
  );
});
test.each([
  { intervalMinutes: 0 },
  { intervalMinutes: 60.5 },
  { days: [] },
  { days: [1, 1] },
  { startMinute: 1000, endMinute: 900 },
  { enabled: 'yes' },
  { endMinute: 1441 },
])('rejects invalid configuration %j', (patch) => {
  expect(() => validateReminderSchedule({ ...schedule, ...patch })).toThrow(
    'Invalid reminder',
  );
});
test('disposal removes the timer and forbids new work', () => {
  scheduler.update();
  scheduler.dispose();
  scheduler.update();
  expect(jest.getTimerCount()).toBe(0);
});
