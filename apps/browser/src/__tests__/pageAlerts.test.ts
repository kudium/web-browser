/** @jest-environment node */
import { EventEmitter } from 'events';
import {
  alertLinks,
  calendarStart,
  observePageAlerts,
} from '../main/pageAlerts';
import { showAppToast, dismissAppToast } from '../main/appToast';

jest.mock('../main/appToast', () => ({
  showAppToast: jest.fn(async () => {}),
  dismissAppToast: jest.fn(),
}));

const calendar = 'https://calendar.google.com';
const meeting = 'https://meet.google.com/abc-defg-hij';
const url = calendar + '/calendar/u/0/event?eid=test';
const now = new Date(2026, 0, 3, 13, 20).getTime();
const message = 'Project review is starting at 1:30pm.';

it('resolves near-future local calendar start times and skips stale or ambiguous times', () => {
  expect(calendarStart(message, now)).toBe(now + 600000);
  expect(calendarStart('Project review is starting at 13:30.', now)).toBe(
    now + 600000,
  );
  expect(
    calendarStart(
      'Review is starting at 12:03 AM.',
      new Date(2026, 0, 4, 23, 55).getTime(),
    ),
  ).toBe(new Date(2026, 0, 5, 0, 3).getTime());
  for (const time of [
    '1:20pm',
    '1:18pm',
    '25:00',
    '1:30pm UTC',
    '13pm',
    '5',
    'now',
  ])
    expect(
      calendarStart('Meeting is starting at ' + time, now),
    ).toBeUndefined();
});

it('only offers unambiguous page, event and meeting destinations', () => {
  expect(alertLinks(calendar, message, [meeting, url])).toEqual({
    meeting,
    event: url,
  });
  expect(
    alertLinks(calendar, message, [url, url + '2', meeting + '-wrong']),
  ).toEqual({});
  expect(
    alertLinks(calendar, message, [
      calendar + '.example/calendar/event?eid=test',
      'https://user@meet.google.com/abc-defg-hij',
      'https://example.com',
    ]),
  ).toEqual({});
  expect(
    alertLinks('https://example.com', 'Open https://example.com/task.', [
      meeting,
      url,
    ]),
  ).toEqual({ event: 'https://example.com/task' });
});

it('shows one start reminder, rechecks scope on action and cancels timers on navigation or close', () => {
  jest.useFakeTimers({ now });
  try {
    const mainFrame = {};
    const contents = Object.assign(new EventEmitter(), {
      mainFrame,
      isDestroyed: () => false,
      getURL: () => calendar + '/calendar/r/day',
    });
    const open = jest.fn();
    let locked = false;
    const stop = observePageAlerts(contents as any, () =>
      locked ? undefined : { owner: {} as any, open },
    );
    const alert = (senderFrame = mainFrame) =>
      contents.emit(
        'ipc-message',
        { senderFrame },
        'kudium-page-alert',
        message,
        [meeting, url],
      );
    const show = showAppToast as jest.Mock;
    alert({});
    expect(show).not.toHaveBeenCalled();
    alert();
    expect(open).not.toHaveBeenCalled();
    expect(show.mock.calls[0][1]).toMatchObject({
      title: 'Google Calendar',
      message,
      durationMs: 15000,
    });
    jest.advanceTimersByTime(600000);
    expect(show).toHaveBeenCalledTimes(2);
    const reminder = show.mock.calls[1][1];
    expect(reminder.message).toBe('Project review is starting now.');
    reminder.actions[0].run();
    expect(open).toHaveBeenCalledWith(meeting);
    locked = true;
    reminder.actions[1].run();
    expect(open).toHaveBeenCalledTimes(1);
    locked = false;
    jest.setSystemTime(now + 86400000);
    alert();
    contents.emit('did-navigate');
    expect(dismissAppToast).toHaveBeenCalled();
    reminder.actions[1].run();
    expect(open).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(600000);
    expect(show).toHaveBeenCalledTimes(3);
    jest.setSystemTime(now + 172800000);
    alert();
    stop();
    jest.advanceTimersByTime(600000);
    expect(show).toHaveBeenCalledTimes(4);
  } finally {
    jest.useRealTimers();
  }
});
