import { nextReminderAt, type ReminderSchedule } from '../browser/reminders';
import { DeadlineTimer } from '../browser/deadlineTimer';

/** Reusable single-deadline scheduler. Call update on lifecycle/configuration events. */
export class ReminderScheduler {
  private timer: DeadlineTimer;
  private notBefore = 0;
  private disposed = false;
  constructor(
    private schedule: () => ReminderSchedule,
    private available: () => boolean,
    private deliver: () => void,
    private now = Date.now,
  ) {
    this.timer = new DeadlineTimer(now);
  }
  update() {
    this.timer.cancel();
    if (this.disposed || !this.available()) return;
    const schedule = this.schedule();
    const snoozeDate = new Date(this.notBefore);
    const minute = snoozeDate.getHours() * 60 + snoozeDate.getMinutes();
    const snoozing =
      schedule.enabled &&
      this.notBefore > this.now() &&
      schedule.days.includes(snoozeDate.getDay()) &&
      minute >= schedule.startMinute &&
      minute <= schedule.endMinute;
    const deadline = snoozing
      ? this.notBefore
      : nextReminderAt(schedule, this.now(), this.notBefore);
    if (deadline === undefined) return;
    this.timer.schedule(deadline, () => {
      const now = this.now();
      if (now >= this.notBefore) this.notBefore = 0;
      // Sleep, clock jumps and busy event loops cannot cause a catch-up burst.
      if (
        this.available() &&
        this.schedule().enabled &&
        now >= deadline &&
        now - deadline < 60000
      ) {
        try {
          this.deliver();
        } finally {
          this.update();
        }
      } else this.update();
    });
  }
  snooze(minutes = 15) {
    this.notBefore = this.now() + minutes * 60000;
    this.update();
  }
  dispose() {
    this.disposed = true;
    this.timer.cancel();
  }
}
