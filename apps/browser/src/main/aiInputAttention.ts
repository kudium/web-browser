/* Constructor stores the shared Activity service. */
/* eslint-disable no-useless-constructor, no-empty-function */
import type { ActivityStore } from './activityStore';
import type { BrowserActivity } from '../browser/activity';

/** One alert per pending question, removed once answered; failures never block an answer. */
export class AIInputAttention {
  private pending?: { token: string; activityId?: string };

  constructor(private store: () => Pick<ActivityStore, 'create' | 'delete'>) {}

  begin(token: string, question: string, context: Pick<BrowserActivity, 'scope' | 'groupId'>) {
    if (this.pending?.token === token) return;
    if (this.pending) this.finish(this.pending.token);
    this.pending = { token };
    try {
      const activity = this.store().create(
        {
          title: 'AI is waiting for your answer',
          message: `${question.replace(/\s+/g, ' ').trim().slice(0, 200) || 'The assistant asked a question.'}\nAnswer it in Chat to continue.`,
        },
        { source: 'ai', ...context },
      );
      this.pending.activityId = activity.id;
    } catch {
      // The in-chat question remains usable if Activity storage is unavailable.
    }
  }

  finish(token: string) {
    if (this.pending?.token !== token) return;
    const { activityId } = this.pending;
    this.pending = undefined;
    if (activityId) {
      try {
        // An answered question is no longer news; leave nothing behind.
        this.store().delete(activityId);
      } catch {
        /* Answering must still resume. */
      }
    }
  }
}
