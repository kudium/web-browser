import { AsyncLocalStorage } from 'node:async_hooks';
import { markAIPageClaim } from './aiPageClaims';

/** Execution state belongs to an authenticated controller, never a focused tab. */
export class AIControllerSessions<T> {
  private context = new AsyncLocalStorage<{ id: string; state: T; device?: boolean }>();
  private sessions = new Map<
    string,
    { state: T; controller?: AbortController; device?: AbortController; used: number; pending: number }
  >();
  private claims = new Map<string, string>();
  private stopped = new Set<string>();

  constructor(
    private create: (id: string) => T,
    private dispose: (state: T) => void,
    private limit = 16,
    private retainClaims: (state: T) => boolean = () => false,
    private idle: (state: T, id: string) => void = () => {},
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
  /** Bind cleanup for the legacy primary runner without creating a session. */
  withState<R>(id: string, state: T, action: (state: T) => R): R {
    return this.context.run({ id, state }, () => action(state));
  }
  /** Bind UI work and its async continuations without reserving a tool request. */
  withContext<R>(id: string, action: (state: T) => R): R {
    let entry = this.sessions.get(id);
    if (!entry) {
      if (this.sessions.size >= this.limit) {
        const idle = [...this.sessions]
          .filter(
            ([id, item]) =>
              !this.stopped.has(id) &&
              !item.controller && !item.device &&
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
      (entry) => entry.controller || entry.device || this.retainClaims(entry.state),
    );
  }

  deviceActive(id: string) {
    return !!this.sessions.get(id)?.device;
  }
  stopDevice(id: string) {
    this.sessions.get(id)?.device?.abort();
  }

  async execute<R>(
    id: string,
    signal: AbortSignal,
    action: (state: T, controller: AbortController) => Promise<R>,
    slot: 'controller' | 'device' = 'controller',
  ): Promise<R> {
    // One identity and lifecycle, independent leases. Device completion must
    // never release a page claim or clear browser activity.
    return this.withContext(id, async state => {
      const entry = this.sessions.get(id)!;
      if (entry[slot])
        throw new Error(slot === 'device'
          ? 'This session already has a device action in progress. Browser tools are available independently.'
          : 'This AI session already has an active request. Use a separate MCP session for parallel work.');
      const controller = new AbortController();
      const cancel = () => controller.abort();
      signal.addEventListener('abort', cancel, { once: true });
      if (signal.aborted) cancel();
      entry[slot] = controller;
      try {
        controller.signal.throwIfAborted();
        return await (slot === 'device'
          ? this.context.run({ id, state, device: true }, () => action(state, controller))
          : action(state, controller));
      } finally {
        signal.removeEventListener('abort', cancel);
        if (this.sessions.get(id) === entry) {
          entry[slot] = undefined;
          entry.used = Date.now();
          if (slot === 'controller' && !this.retainClaims(state)) {
            this.release(id);
            this.idle(state, id);
          }
        }
      }
    });
  }

  claim(tabId: string, owner = this.current()?.id || 'builtin') {
    const context = this.current();
    if (
      context?.id === owner &&
      this.sessions.get(owner)?.state !== context.state
    )
      throw new Error('This AI session is no longer active.');
    if (
      this.stopped.has(owner) ||
      this.sessions.get(owner)?.controller?.signal.aborted
    )
      throw new Error(
        'This AI was stopped. Resume browser access before continuing.',
      );
    const previous = this.claims.get(tabId);
    if (previous && previous !== owner) {
      const state = this.sessions.get(previous)?.state as {agentName?: string} | undefined;
      throw Object.assign(new Error(`This tab is being used by ${state?.agentName || (previous === 'builtin' ? 'Kudium AI' : 'another AI')}. Wait for its current operation or choose another tab.`),
        {code:'tab_in_use',tabId,ownerId:previous,ownerName:state?.agentName || (previous === 'builtin' ? 'Kudium AI' : 'External AI'),retryable:true});
    }
    this.claims.set(tabId, owner);
    markAIPageClaim(tabId, this, true);
  }
  owner(tabId: string) {
    return this.claims.get(tabId);
  }
  release(owner: string) {
    for (const [id, current] of this.claims)
      if (current === owner) { this.claims.delete(id); markAIPageClaim(id, this, false); }
  }
  ownersForTab(
    tabId: string,
    candidates: readonly string[],
    used: (state: T) => boolean,
  ) {
    return [...new Set(candidates)].filter((id) => {
      const state = this.state(id);
      return !!state && (this.owner(tabId) === id || used(state));
    });
  }
  stopSession(id: string, pause = true) {
    const entry = this.sessions.get(id);
    if (!entry) return false;
    if (pause) this.stopped.add(id);
    entry.controller?.abort();
    entry.device?.abort();
    return true;
  }
  isStopped(id: string) {
    return this.stopped.has(id);
  }
  hasStopped() {
    return this.stopped.size > 0;
  }
  resumeSession(id: string) {
    this.stopped.delete(id);
  }
  resumeAll() {
    this.stopped.clear();
  }
  stop(except?: string) {
    for (const [id, entry] of this.sessions) {
      // Only the browser request delivering a human handoff may finish.
      if (id !== except) entry.controller?.abort();
      entry.device?.abort();
    }
  }
  remove(id: string) {
    const entry = this.sessions.get(id);
    if (!entry) return;
    entry.controller?.abort();
    entry.device?.abort();
    this.sessions.delete(id);
    this.stopped.delete(id);
    this.release(id);
    this.dispose(entry.state);
  }
  clear() {
    for (const id of [...this.sessions.keys()]) this.remove(id);
  }
}
