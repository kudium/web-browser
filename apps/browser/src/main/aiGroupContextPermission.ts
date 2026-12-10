import type { AIGroupContextPolicy } from '../browser/aiGroupContextPolicy';

/** Runtime-only permission for one chat/controller, never saved in history. */
export class AIGroupContextPermission {
  private granted = false;
  private declined = false;
  private generation = 0;
  private pending?: Promise<boolean>;
  /** Cancel an in-flight review without forgetting the session's decision. */
  invalidate() {
    this.pending = undefined;
    this.generation++;
  }
  reset() {
    this.granted = false;
    this.declined = false;
    this.invalidate();
  }
  async authorize(options: {
    policy: AIGroupContextPolicy;
    current: string | null;
    next: string | null;
    signal: AbortSignal;
    check: () => void;
    review: (session: boolean) => Promise<boolean>;
  }) {
    const { policy, current, next, signal, check, review } = options;
    signal.throwIfAborted();
    check();
    if (current === next) return;
    if (policy === 'disallow')
      throw new Error(
        'AI group context changes are disabled. Stay in the current context. Ask the user in chat to select another group or change Group context in AI settings; do not retry or change permissions yourself.',
      );
    if (policy === 'always-allow') return;
    const session = policy === 'ask-per-session';
    if (session && this.granted) return;
    if (session && this.declined)
      throw new Error(
        'The user declined group changes for this AI session. Stay in the current context and ask them to select a group or change Group context in AI settings. Do not request approval again.',
      );
    const generation = this.generation;
    const pending = session ? (this.pending ??= review(true)) : review(false);
    let approved: boolean;
    try {
      approved = await pending;
    } finally {
      if (this.pending === pending) this.pending = undefined;
    }
    signal.throwIfAborted();
    check();
    if (this.generation !== generation)
      throw new Error(
        'Group context permission changed while awaiting approval.',
      );
    if (!approved) {
      if (session) this.declined = true;
      throw new Error(
        'User declined changing AI group context. Stay in the current context. Do not retry this request.',
      );
    }
    if (session) this.granted = true;
  }
}
