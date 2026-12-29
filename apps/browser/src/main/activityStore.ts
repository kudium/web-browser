/* The constructor stores injected persistence and clock services. */
/* eslint-disable no-useless-constructor, no-empty-function */
import { randomUUID } from 'crypto';
import { validateActivity, activityLink } from '../browser/activity';
import { expiredRecord } from '../browser/systemSpaceRetention';
import type { BrowserActivity, ActivityInput } from '../browser/activity';
/** Bounded, transactional timeline; source and scope are assigned by the host. */
export class ActivityStore {
  private entries: BrowserActivity[] | undefined;

  constructor(
    private persistence: {
      created?: (entry: BrowserActivity, delivery: { silent?: boolean }) => void;
      load: () => BrowserActivity[];
      save: (entries: BrowserActivity[]) => void;
    },
    private now = Date.now
  ) {}

  private all() {
    if (!this.entries) this.entries = this.persistence.load();
    return this.entries;
  }

  list() {
    return this.all().map((entry) => ({ ...entry }));
  }

  create(
    input: ActivityInput,
    context: Pick<BrowserActivity, 'source' | 'scope' | 'groupId' | 'trigger'>,
    asRead = false,
    delivery: { silent?: boolean } = {}
  ) {
    const activity: BrowserActivity = {
      ...validateActivity(input),
      ...context,
      id: randomUUID(),
      createdAt: this.now(),
      asRead,
    };
    const next = [activity, ...this.all()].slice(0, 1000);
    this.persistence.save(next);
    this.entries = next;
    try {
      this.persistence.created?.(activity, delivery);
    } catch {
      /* Notification failures must not undo a saved activity. */
    }
    return { ...activity, deepLink: activityLink(activity.id) };
  }

  /** Drop entries created before `cutoff`; returns how many were removed. */
  prune(cutoff: number | undefined) {
    const current = this.all();
    const next = current.filter(
      (entry) => !expiredRecord(entry.createdAt, cutoff)
    );
    if (next.length === current.length) return 0;
    this.persistence.save(next);
    this.entries = next;
    return current.length - next.length;
  }

  delete(id: string | string[]) {
    const ids = new Set(Array.isArray(id) ? id : [id]);
    const next = this.all().filter((entry) => !ids.has(entry.id));
    this.persistence.save(next);
    this.entries = next;
  }

  read(id?: string | string[]) {
    const next = this.all().map((entry) =>
      !id || (Array.isArray(id) ? id.includes(entry.id) : entry.id === id)
        ? { ...entry, asRead: true }
        : entry
    );
    this.persistence.save(next);
    this.entries = next;
  }
}
