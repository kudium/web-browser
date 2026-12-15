import { DeadlineTimer } from './deadlineTimer';
import type { BrowserPreferences } from './preferences';

export interface CollapseGroup {
  key: string;
  expanded: boolean;
  active: boolean;
}
type Entry = CollapseGroup & { lastActive: number };
export class GroupCollapseScheduler {
  private entries = new Map<string, Entry>();
  private held = new Set<string>();
  private timer: DeadlineTimer;
  private mode: BrowserPreferences['autoCollapseGroups'] = 'never';
  private minutes = 60;
  constructor(
    private collapse: (keys: string[]) => void,
    private now = Date.now,
  ) {
    this.timer = new DeadlineTimer(now);
  }
  update(
    groups: CollapseGroup[],
    mode: BrowserPreferences['autoCollapseGroups'],
    minutes: number,
  ) {
    const now = this.now();
    const keys = new Set(groups.map((group) => group.key));
    for (const key of this.entries.keys())
      if (!keys.has(key)) {
        this.entries.delete(key);
        this.held.delete(key);
      }
    for (const group of groups) {
      const previous = this.entries.get(group.key);
      const lastActive =
        (this.mode !== mode && mode === 'end-of-day') ||
        !previous ||
        (previous.active && !group.active) ||
        (!previous.expanded && group.expanded)
          ? now
          : previous.lastActive;
      this.entries.set(group.key, { ...group, lastActive });
    }
    this.mode = mode;
    this.minutes = minutes;
    this.schedule();
  }
  touch(key: string) {
    const entry = this.entries.get(key);
    if (entry) {
      entry.lastActive = this.now();
      this.schedule();
    }
  }
  hold(key: string, held: boolean) {
    if (held) this.held.add(key);
    else this.held.delete(key);
    this.touch(key);
  }
  releaseInteractions() {
    const held = [...this.held];
    this.held.clear();
    for (const key of held) {
      const entry = this.entries.get(key);
      if (entry) entry.lastActive = this.now();
    }
    this.schedule();
  }
  private deadline(entry: Entry) {
    if (this.mode === 'end-of-day') {
      const day = new Date(entry.lastActive);
      day.setHours(24, 0, 0, 0);
      return day.getTime();
    }
    return entry.lastActive + this.minutes * 60000;
  }
  private eligible(entry: Entry) {
    return entry.expanded && !entry.active && !this.held.has(entry.key);
  }
  private schedule() {
    if (this.mode === 'never') {
      this.timer.cancel();
      return;
    }
    let next: number | undefined;
    for (const entry of this.entries.values())
      if (this.eligible(entry)) {
        const deadline = this.deadline(entry);
        next = next === undefined ? deadline : Math.min(next, deadline);
      }
    this.timer.schedule(next, () => {
      const due: string[] = [];
      for (const entry of this.entries.values())
        if (this.eligible(entry) && this.deadline(entry) <= this.now()) {
          entry.expanded = false;
          due.push(entry.key);
        }
      if (due.length) this.collapse(due);
      this.schedule();
    });
  }
  dispose() {
    this.timer.cancel();
    this.entries.clear();
    this.held.clear();
  }
}
