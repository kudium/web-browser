import type { BrowserLockState } from '../browser/browserLock';

const minute = 60_000;
type Away = 'screen' | 'sleep';

// One deadline for all windows. Native input only updates a timestamp, so moving
// the pointer never allocates timers or causes renderer traffic.
export class BrowserAutoLock {
  private timer?: NodeJS.Timeout;
  private idleMs = 0;
  private lastInput = 0;
  private delayMs: number | null = null;
  private away = new Set<Away>();
  private due?: number;
  private enabled = false;
  private locked = false;

  constructor(private lock: () => void) {}

  configure(state: BrowserLockState) {
    this.enabled = state.enabled;
    this.locked = state.locked;
    this.lastInput = Date.now();
    this.idleMs = state.idleMinutes * minute;
    this.delayMs =
      state.screenDelayMinutes === null
        ? null
        : state.screenDelayMinutes * minute;
    this.due = undefined;
    if (!state.enabled) this.away.clear();
    else if (!state.locked && this.away.size && this.delayMs !== null)
      this.due = Date.now() + this.delayMs;
    this.schedule();
  }

  get awayFromComputer() {
    return this.away.size > 0;
  }

  get tracking() {
    return this.enabled && !this.locked && !!this.idleMs && !this.away.size;
  }

  activity() {
    if (!this.tracking) return;
    const now = Date.now();
    if (now >= this.lastInput + this.idleMs) this.lock();
    else this.lastInput = now;
  }

  depart(reason: Away) {
    if (!this.enabled) return;
    this.away.add(reason);
    // Revoke an in-flight biometric prompt even when already locked.
    if (this.locked) {
      this.lock();
      return;
    }
    if (this.delayMs !== null) this.due ??= Date.now() + this.delayMs;
    this.schedule();
  }

  returnFrom(reason: Away) {
    if (!this.away.delete(reason) || this.locked) return;
    // Timers can be suspended for hours. Check wall time before cancelling.
    if (this.expired()) {
      this.lock();
      return;
    }
    if (!this.away.size) this.due = undefined;
    this.schedule();
  }

  private deadline() {
    return Math.min(
      this.idleMs ? this.lastInput + this.idleMs : Infinity,
      this.due ?? Infinity,
    );
  }

  private expired() {
    return Date.now() >= this.deadline();
  }

  private schedule() {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.enabled || this.locked) return;
    const remaining = this.deadline() - Date.now();
    if (remaining <= 0) this.lock();
    else if (Number.isFinite(remaining))
      this.timer = setTimeout(() => this.schedule(), remaining);
  }

  dispose() {
    clearTimeout(this.timer);
  }
}
