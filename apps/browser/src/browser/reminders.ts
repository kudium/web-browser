export interface ReminderSchedule {
  enabled: boolean;
  intervalMinutes: number;
  startMinute: number;
  endMinute: number;
  days: number[];
  pauseWhenInactive: boolean;
}
export const defaultTodoReminders: ReminderSchedule = {
  enabled: false,
  intervalMinutes: 60,
  startMinute: 9 * 60,
  endMinute: 17 * 60,
  days: [1, 2, 3, 4, 5],
  pauseWhenInactive: true,
};
export function validateReminderSchedule(value: unknown): ReminderSchedule {
  const input = value as ReminderSchedule;
  if (
    !input ||
    typeof input !== 'object' ||
    Array.isArray(input) ||
    Object.keys(input).some(
      (key) => !Object.keys(defaultTodoReminders).includes(key),
    ) ||
    typeof input.enabled !== 'boolean' ||
    typeof input.pauseWhenInactive !== 'boolean' ||
    !Number.isInteger(input.intervalMinutes) ||
    input.intervalMinutes < 15 ||
    input.intervalMinutes > 480 ||
    !Number.isInteger(input.startMinute) ||
    input.startMinute < 0 ||
    !Number.isInteger(input.endMinute) ||
    input.endMinute > 1440 ||
    input.endMinute <= input.startMinute ||
    !Array.isArray(input.days) ||
    !input.days.length ||
    input.days.length > 7 ||
    new Set(input.days).size !== input.days.length ||
    input.days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)
  )
    throw new Error('Invalid reminder schedule.');
  return { ...input, days: [...input.days] };
}
/** Local calendar slots, strictly after now: missed slots are never replayed. */
export function nextReminderAt(
  schedule: ReminderSchedule,
  now: number,
  notBefore = now,
): number | undefined {
  if (!schedule.enabled) return undefined;
  const threshold = Math.max(now, notBefore);
  for (let offset = 0; offset <= 7; offset++) {
    const day = new Date(threshold);
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() + offset);
    if (!schedule.days.includes(day.getDay())) continue;
    for (
      let minute = schedule.startMinute;
      minute <= schedule.endMinute;
      minute += schedule.intervalMinutes
    ) {
      const slot = new Date(day);
      slot.setMinutes(minute);
      if (slot.getTime() > threshold) return slot.getTime();
    }
  }
  return undefined;
}
export interface TodoReminderSignal {
  noteId: string;
  taskId: string;
}
