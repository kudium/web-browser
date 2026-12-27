/** @jest-environment node */
import { AIControllerSessions } from '../main/aiControllerSessions';

function deferred() {
  let finish!: () => void;
  return {
    promise: new Promise<void>((resolve) => {
      finish = resolve;
    }),
    finish: () => finish(),
  };
}

it('binds primary-runner cleanup across awaits without creating or changing chat sessions', async () => {
  const primary = { stopped: false };
  const sessions = new AIControllerSessions(() => ({ stopped: false }), () => {});
  sessions.withContext('chat:one', () => {});
  sessions.claim('primary-page', 'builtin');
  await sessions.withState('builtin', primary, async state => {
    await Promise.resolve();
    expect(sessions.current()?.state).toBe(primary);
    state.stopped = true;
    sessions.release('builtin');
  });
  expect(primary.stopped).toBe(true);
  expect(sessions.state('builtin')).toBeUndefined();
  expect(sessions.state('chat:one')?.stopped).toBe(false);
  expect(sessions.owner('primary-page')).toBeUndefined();
  expect(sessions.current()).toBeUndefined();
});

it('isolates concurrent scopes and ceilings across awaits and bound UI callbacks', async () => {
  const sessions = new AIControllerSessions(
    () => ({ scope: 'initial', ceiling: 'ask' }),
    () => {},
  );
  const gate = deferred();
  let callback!: () => string;
  const first = sessions.execute(
    'one',
    new AbortController().signal,
    async (state) => {
      state.scope = 'one';
      state.ceiling = 'standard';
      callback = sessions.bind(() => sessions.current()!.state.scope);
      await gate.promise;
      expect(sessions.current()!.state).toEqual({
        scope: 'one',
        ceiling: 'standard',
      });
    },
  );
  await sessions.execute('two', new AbortController().signal, async (state) => {
    state.scope = 'two';
    state.ceiling = 'full';
    expect(callback()).toBe('one');
    expect(sessions.current()!.state.scope).toBe('two');
  });
  gate.finish();
  await first;
  expect(sessions.current()).toBeUndefined();
  await sessions.execute('one', new AbortController().signal, async (state) =>
    expect(state.scope).toBe('one'),
  );
});

it('allows different tabs, rejects conflicting ownership and releases only the completed controller', async () => {
  const sessions = new AIControllerSessions(
    () => ({}),
    () => {},
  );
  const gate = deferred();
  sessions.claim('builtin-tab', 'builtin');
  const first = sessions.execute(
    'one',
    new AbortController().signal,
    async () => {
      sessions.claim('one-tab');
      await gate.promise;
    },
  );
  await sessions.execute('two', new AbortController().signal, async () => {
    sessions.claim('two-tab');
    expect(() => sessions.claim('one-tab')).toThrow('being used');
    expect(() => sessions.claim('builtin-tab')).toThrow('being used');
  });
  expect(sessions.owner('one-tab')).toBe('one');
  expect(sessions.owner('two-tab')).toBeUndefined();
  gate.finish();
  await first;
  expect(sessions.owner('one-tab')).toBeUndefined();
  expect(sessions.owner('builtin-tab')).toBe('builtin');
});

it('retains pending-dialog claims and disposes only the closing session', async () => {
  const dispose = jest.fn();
  const sessions = new AIControllerSessions(
    () => ({ pending: false }),
    dispose,
    2,
    (state) => state.pending,
  );
  await sessions.execute('one', new AbortController().signal, async (state) => {
    sessions.claim('page');
    state.pending = true;
  });
  expect(sessions.busy()).toBe(true);
  await expect(
    sessions.execute('two', new AbortController().signal, async () =>
      sessions.claim('page'),
    ),
  ).rejects.toThrow('being used');
  sessions.remove('one');
  expect(sessions.owner('page')).toBeUndefined();
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(sessions.state('two')).toBeDefined();
});

it('Stop aborts every active request and caps active session count', async () => {
  const sessions = new AIControllerSessions(
    () => ({}),
    () => {},
    2,
  );
  const action = async (_state: {}, controller: AbortController) => {
    await new Promise<void>((resolve) =>
      controller.signal.addEventListener('abort', () => resolve(), {
        once: true,
      }),
    );
    expect(controller.signal.aborted).toBe(true);
  };
  const first = sessions.execute('one', new AbortController().signal, action);
  const second = sessions.execute('two', new AbortController().signal, action);
  await expect(
    sessions.execute('three', new AbortController().signal, async () => {}),
  ).rejects.toThrow('Too many');
  await expect(
    sessions.execute('one', new AbortController().signal, async () => {}),
  ).rejects.toThrow('already has an active request');
  sessions.stop();
  await Promise.all([first, second]);
  expect(sessions.busy()).toBe(false);
});

it('binds UI continuations and retains a running internal chat while another is selected', async () => {
  const sessions = new AIControllerSessions(
    (id) => ({ id, running: false }),
    () => {},
    2,
    (state) => state.running,
  );
  let finish!: () => void;
  const work = sessions.withContext('chat:one', async (state) => {
    state.running = true;
    sessions.claim('tab-one');
    await new Promise<void>((resolve) => {
      finish = resolve;
    });
    expect(sessions.current()?.id).toBe('chat:one');
    state.running = false;
  });
  sessions.withContext('chat:two', () => {
    expect(sessions.current()?.id).toBe('chat:two');
    expect(() => sessions.claim('tab-one')).toThrow('being used');
    sessions.claim('tab-two');
  });
  expect(sessions.busy()).toBe(true);
  finish();
  await work;
  expect(sessions.busy()).toBe(false);
});

it('does not evict a context with a pending UI operation', async () => {
  const sessions = new AIControllerSessions(
    () => ({}),
    () => {},
    1,
  );
  let finish!: () => void;
  const pending = sessions.withContext(
    'chat:one',
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  expect(() => sessions.withContext('chat:two', () => {})).toThrow('Too many');
  finish();
  await pending;
  sessions.withContext('chat:two', () => {});
  expect(sessions.state('chat:one')).toBeUndefined();
});

it('stops one controller without aborting another and blocks late claims until resumed', async () => {
  const idle = jest.fn();
  const sessions = new AIControllerSessions(
    () => ({}),
    () => {},
    4,
    () => false,
    idle,
  );
  const gate = deferred();
  let firstSignal!: AbortSignal;
  let secondSignal!: AbortSignal;
  const first = sessions.execute(
    'one',
    new AbortController().signal,
    async (_, controller) => {
      firstSignal = controller.signal;
      sessions.claim('page-one');
      await gate.promise;
      expect(() => sessions.claim('page-one')).toThrow('stopped');
    },
  );
  const second = sessions.execute(
    'two',
    new AbortController().signal,
    async (_, controller) => {
      secondSignal = controller.signal;
      sessions.claim('page-two');
      await gate.promise;
    },
  );
  expect(sessions.stopSession('one')).toBe(true);
  expect(firstSignal.aborted).toBe(true);
  expect(secondSignal.aborted).toBe(false);
  expect(sessions.isStopped('one')).toBe(true);
  gate.finish();
  await Promise.all([first, second]);
  expect(sessions.owner('page-one')).toBeUndefined();
  expect(idle.mock.calls.map((call) => call[1])).toEqual(['one', 'two']);
  sessions.resumeSession('one');
  expect(sessions.isStopped('one')).toBe(false);
  await sessions.execute('one', new AbortController().signal, async () =>
    sessions.claim('page-one'),
  );
});

it('cleans failed requests but retains pending dialogs until explicitly stopped', async () => {
  const idle = jest.fn();
  const sessions = new AIControllerSessions(
    () => ({ pending: false }),
    () => {},
    4,
    (state) => state.pending,
    idle,
  );
  await expect(
    sessions.execute('one', new AbortController().signal, async () => {
      sessions.claim('page');
      throw new Error('Setup failed');
    }),
  ).rejects.toThrow('Setup failed');
  expect(sessions.owner('page')).toBeUndefined();
  expect(idle).toHaveBeenCalledTimes(1);
  await sessions.execute('one', new AbortController().signal, async (state) => {
    sessions.claim('page');
    state.pending = true;
  });
  expect(sessions.owner('page')).toBe('one');
  expect(idle).toHaveBeenCalledTimes(1);
  sessions.stopSession('one');
  sessions.state('one')!.pending = false;
  sessions.release('one');
  expect(sessions.owner('page')).toBeUndefined();
});

it('an old disconnected request cannot release a replacement controller claims', async () => {
  const idle = jest.fn();
  const sessions = new AIControllerSessions(
    () => ({}),
    () => {},
    4,
    () => false,
    idle,
  );
  const gate = deferred();
  const replacementGate = deferred();
  const old = sessions.execute(
    'one',
    new AbortController().signal,
    async () => {
      sessions.claim('page');
      await gate.promise;
      expect(() => sessions.claim('another-page')).toThrow('no longer active');
    },
  );
  sessions.remove('one');
  const replacement = sessions.execute(
    'one',
    new AbortController().signal,
    async () => {
      sessions.claim('page');
      await replacementGate.promise;
    },
  );
  gate.finish();
  await old;
  expect(sessions.owner('page')).toBe('one');
  expect(idle).not.toHaveBeenCalled();
  replacementGate.finish();
  await replacement;
  expect(sessions.owner('page')).toBeUndefined();
  expect(idle).toHaveBeenCalledTimes(1);
});

it('ignores stale row identities and does not evict paused external access', () => {
  const sessions = new AIControllerSessions(
    () => ({ tabs: new Set<string>() }),
    () => {},
    2,
  );
  sessions.withContext('one', (state) => {
    state.tabs.add('old-page');
  });
  sessions.withContext('two', () => sessions.claim('page'));
  expect(
    sessions.ownersForTab('page', ['one'], (state) => state.tabs.has('page')),
  ).toEqual([]);
  expect(sessions.ownersForTab('page', ['two', 'two'], () => false)).toEqual([
    'two',
  ]);
  sessions.stopSession('one');
  sessions.stopSession('two');
  expect(() => sessions.withContext('three', () => {})).toThrow('Too many');
  sessions.resumeAll();
  expect(sessions.hasStopped()).toBe(false);
});

it('reports the actual lock owner without changing parallel-session isolation',()=> {
  const sessions=new AIControllerSessions(()=>({agentName:'Muse'}),()=>{});
  sessions.withContext('one',()=>sessions.claim('page'));
  try { sessions.withContext('two',()=>sessions.claim('page')); throw new Error('Expected conflict'); }
  catch(error) {expect(error).toMatchObject({code:'tab_in_use',ownerId:'one',ownerName:'Muse',tabId:'page',retryable:true});}
  sessions.clear();
});

it('finishing device work leaves the same session’s tab claimed and its activity intact', async () => {
  const idle = jest.fn();
  const sessions = new AIControllerSessions(() => ({}), () => {}, 1, () => false, idle);
  const gate = deferred();
  const signal = new AbortController().signal;
  const page = sessions.execute('shared', signal, async () => {
    sessions.claim('page');
    await gate.promise;
  });
  await sessions.execute('shared', signal, async () => {
    expect(sessions.current()?.id).toBe('shared');
    await expect(sessions.execute('shared', signal, async () => {}, 'device'))
      .rejects.toThrow('device action');
  }, 'device');
  expect(sessions.owner('page')).toBe('shared');
  expect(idle).not.toHaveBeenCalled();
  gate.finish();
  await page;
  expect(sessions.owner('page')).toBeUndefined();
  expect(idle).toHaveBeenCalledTimes(1);
});

it('cancels a device request independently and stops both on disconnect', async () => {
  const sessions = new AIControllerSessions(() => ({}), () => {});
  const wait = async (_: object, controller: AbortController) =>
    new Promise<void>(resolve => controller.signal.addEventListener('abort', () => resolve()));
  const pageSignal = new AbortController().signal;
  const page = sessions.execute('shared', pageSignal, wait);
  const cancel = new AbortController();
  const device = sessions.execute('shared', cancel.signal, wait, 'device');
  cancel.abort();
  await device;
  expect(sessions.busy()).toBe(true);
  const next = sessions.execute('shared', pageSignal, wait, 'device');
  sessions.remove('shared');
  await Promise.all([page, next]);
  expect(sessions.busy()).toBe(false);
});
