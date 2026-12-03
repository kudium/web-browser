import { AsyncLocalStorage } from 'node:async_hooks';

/** Execution state belongs to an authenticated controller, never a focused tab. */
export class AIControllerSessions<T> {
  private context = new AsyncLocalStorage<{ id: string; state: T }>();
  private sessions = new Map<
    string,
    { state: T; controller?: AbortController; used: number; pending: number }
  >();
  private claims = new Map<string, string>();

  constructor(
    private create: (id: string) => T,
    private dispose: (state: T) => void,
    private limit = 16,
    private retainClaims: (state: T) => boolean = () => false,
  ) {}

  current() {
    return this.context.getStore();
  }
  bind<A extends unknown[], R>(callback: (...args: A) => R): (...args: A) => R {
    const owner = this.current();
    return (...args) =>
      owner
        ? this.context.run(owner, () => callback(...args))
        : callback(...args);
  }
  values() {
    return [...this.sessions.values()].map((entry) => entry.state);
  }
  state(id: string) {
    return this.sessions.get(id)?.state;
  }
  /** Bind UI work and its async continuations without reserving a tool request. */
  withContext<R>(id: string, action: (state: T) => R): R {
    let entry = this.sessions.get(id);
    if (!entry) {
      if (this.sessions.size >= this.limit) {
        const idle = [...this.sessions]
          .filter(
            ([, item]) =>
              !item.controller &&
              !item.pending &&
              !this.retainClaims(item.state),
          )
          .sort((a, b) => a[1].used - b[1].used)[0];
        if (!idle)
          throw new Error(
            'Too many active AI conversations. Finish one before starting another.',
          );
        this.remove(idle[0]);
      }
      entry = { state: this.create(id), used: Date.now(), pending: 0 };
      this.sessions.set(id, entry);
    }
    entry.used = Date.now();
    const owned = entry;
    owned.pending += 1;
    try {
      const result = this.context.run({ id, state: owned.state }, () =>
        action(owned.state),
      );
      if (result && typeof (result as { then?: unknown }).then === 'function') {
        return Promise.resolve(result).finally(() => {
          owned.pending -= 1;
        }) as R;
      }
      owned.pending -= 1;
      return result;
    } catch (error) {
      owned.pending -= 1;
      throw error;
    }
  }
  busy() {
    return [...this.sessions.values()].some(
      (entry) => entry.controller || this.retainClaims(entry.state),
    );
  }

  async execute<R>(
    id: string,
    signal: AbortSignal,
    action: (state: T, controller: AbortController) => Promise<R>,
  ): Promise<R> {
    let entry = this.sessions.get(id);
    if (!entry) {
      if (this.sessions.size >= this.limit) {
        const idle = [...this.sessions]
          .filter(
            ([, item]) =>
              !item.controller &&
              !item.pending &&
              !this.retainClaims(item.state),
          )
          .sort((a, b) => a[1].used - b[1].used)[0];
        if (!idle)
          throw new Error(
            'Too many active AI sessions. Finish one before starting another.',
          );
        this.remove(idle[0]);
      }
      entry = { state: this.create(id), used: Date.now(), pending: 0 };
      this.sessions.set(id, entry);
    }
    if (entry.controller)
      throw new Error(
        'This AI session already has an active request. Use a separate MCP session for parallel work.',
      );
    const controller = new AbortController();
    const cancel = () => controller.abort();
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) cancel();
    entry.controller = controller;
    try {
      controller.signal.throwIfAborted();
      return await this.context.run({ id, state: entry.state }, () =>
        action(entry!.state, controller),
      );
    } finally {
      signal.removeEventListener('abort', cancel);
      entry.controller = undefined;
      entry.used = Date.now();
      if (!this.retainClaims(entry.state)) this.release(id);
    }
  }

  claim(tabId: string, owner = this.current()?.id || 'builtin') {
    const previous = this.claims.get(tabId);
    if (previous && previous !== owner)
      throw new Error(
        'This tab is being used by another AI. Choose another tab or wait for its work to finish.',
      );
    this.claims.set(tabId, owner);
  }
  owner(tabId: string) {
    return this.claims.get(tabId);
  }
  release(owner: string) {
    for (const [id, current] of this.claims)
      if (current === owner) this.claims.delete(id);
  }
  stop(except?: string) {
    for (const [id, entry] of this.sessions)
      if (id !== except) entry.controller?.abort();
  }
  remove(id: string) {
    const entry = this.sessions.get(id);
    if (!entry) return;
    entry.controller?.abort();
    this.sessions.delete(id);
    this.release(id);
    this.dispose(entry.state);
  }
  clear() {
    for (const id of [...this.sessions.keys()]) this.remove(id);
  }
}
