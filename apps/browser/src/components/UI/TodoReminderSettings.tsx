import { Switch } from '@radix-ui/themes';
import { useId } from 'react';
import type { ReminderSchedule } from '../../browser/reminders';

const time = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
export function TodoReminderSettings({
  value,
  disabled,
  onChange,
}: {
  value: ReminderSchedule;
  disabled: boolean;
  onChange: (value: ReminderSchedule) => void;
}) {
  const id = useId();
  const change = (patch: Partial<ReminderSchedule>) =>
    onChange({ ...value, ...patch });
  const parse = (text: string) => {
    const [hour, minute] = text.split(':').map(Number);
    return hour * 60 + minute;
  };
  return (
    <section
      className="todo-reminder-settings"
      aria-label="Today task reminders"
    >
      <div className="activity-sound-setting">
        <label htmlFor={id}>Today task reminders</label>
        <Switch
          id={id}
          size="1"
          checked={value.enabled}
          disabled={disabled}
          onCheckedChange={(enabled) => change({ enabled })}
        />
      </div>
      <p>Gentle reminders for incomplete Today tasks.</p>
      {value.enabled && (
        <fieldset disabled={disabled}>
          <label className="reminder-setting-row">
            Every
            <select
              aria-label="Reminder interval"
              value={value.intervalMinutes}
              onChange={(event) =>
                change({ intervalMinutes: Number(event.target.value) })
              }
            >
              {[15, 30, 60, 120, 240, 480].map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes < 60
                    ? `${minutes} minutes`
                    : `${minutes / 60} hour${minutes > 60 ? 's' : ''}`}
                </option>
              ))}
              {![15, 30, 60, 120, 240, 480].includes(value.intervalMinutes) && (
                <option value={value.intervalMinutes}>
                  {value.intervalMinutes} minutes
                </option>
              )}
            </select>
          </label>
          <div className="reminder-time-range">
            <label>
              From
              <input
                type="time"
                aria-label="Reminder start time"
                value={time(value.startMinute)}
                onChange={(event) => {
                  const startMinute = parse(event.target.value);
                  if (
                    Number.isFinite(startMinute) &&
                    startMinute < value.endMinute
                  )
                    change({ startMinute });
                }}
              />
            </label>
            <label>
              Until
              <input
                type="time"
                aria-label="Reminder end time"
                value={time(value.endMinute === 1440 ? 1439 : value.endMinute)}
                onChange={(event) => {
                  const endMinute = parse(event.target.value);
                  if (
                    Number.isFinite(endMinute) &&
                    endMinute > value.startMinute
                  )
                    change({ endMinute });
                }}
              />
            </label>
          </div>
          <div className="reminder-days" aria-label="Reminder days">
            {[
              'Sunday',
              'Monday',
              'Tuesday',
              'Wednesday',
              'Thursday',
              'Friday',
              'Saturday',
            ].map((day, index) => (
              <button
                key={day}
                type="button"
                aria-label={day}
                aria-pressed={value.days.includes(index)}
                onClick={() => {
                  const days = value.days.includes(index)
                    ? value.days.filter((item) => item !== index)
                    : [...value.days, index].sort();
                  if (days.length) change({ days });
                }}
              >
                {day.slice(0, 1)}
              </button>
            ))}
          </div>
          <label className="reminder-setting-row" htmlFor={`${id}-pause`}>
            Pause while away
            <Switch
              id={`${id}-pause`}
              size="1"
              checked={value.pauseWhenInactive}
              onCheckedChange={(pauseWhenInactive) =>
                change({ pauseWhenInactive })
              }
            />
          </label>
          <p>Local time. Missed reminders are skipped.</p>
        </fieldset>
      )}
    </section>
  );
}
