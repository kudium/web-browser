import { randomUUID } from 'crypto';
import { validateActivity, activityLink } from '../browser/activity';
import { expiredRecord } from '../browser/systemSpaceRetention';
import type { BrowserActivity, ActivityInput } from '../browser/activity';
const updateLimit = 1000;
const runLimit = 100;
export const activityLimit = updateLimit + runLimit;

// Old automatic receipts had no type. Match the complete host-generated
// signature, including the aggregate trigger, rather than a title alone.
function classify(entry: BrowserActivity): BrowserActivity {
  if (
    entry.source === 'hook' &&
    entry.asRead &&
    !entry.noteId &&
    entry.trigger?.hookName === 'Page hooks' &&
    !entry.trigger.hookId &&
    entry.url &&
    entry.url === entry.trigger.pageURL &&
    entry.title === 'Page hooks completed' &&
    entry.message === 'The hooks finished for this page.'
  )
    return { ...entry, hookRun: true, message: undefined };
  return entry;
}

function bounded(entries: BrowserActivity[]) {
  let updates = 0;
  let runs = 0;
  return entries.filter((entry) =>
    entry.hookRun ? ++runs <= runLimit : ++updates <= updateLimit,
  );
}

/** Bounded, transactional timeline; source and scope are assigned by the host. */
export class ActivityStore {
  private entries: BrowserActivity[] | undefined;

  constructor(
    private persistence: {
      created?: (
        entry: BrowserActivity,
        delivery: { silent?: boolean },
      ) => void;
      load: () => BrowserActivity[];
      save: (entries: BrowserActivity[], runsOnly?: boolean) => void;
    },
    private now = Date.now,
  ) {}

  private all() {
    if (!this.entries)
      this.entries = bounded(this.persistence.load().map(classify));
    return this.entries;
  }

  list() {
    return this.all().map((entry) => ({ ...entry }));
  }

  create(
    input: ActivityInput,
    context: Pick<
      BrowserActivity,
      'source' | 'scope' | 'groupId' | 'trigger' | 'hookRun'
    >,
    asRead = false,
    delivery: { silent?: boolean } = {},
  ) {
    const activity: BrowserActivity = {
      ...validateActivity(input),
      ...context,
      id: randomUUID(),
      createdAt: this.now(),
      asRead: context.hookRun || asRead,
    };
    const next = bounded([activity, ...this.all()]);
    this.persistence.save(next, activity.hookRun);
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
      (entry) => !expiredRecord(entry.createdAt, cutoff),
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
        : entry,
    );
    this.persistence.save(next);
    this.entries = next;
  }
}
