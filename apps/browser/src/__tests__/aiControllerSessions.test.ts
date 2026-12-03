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
    expect(() => sessions.claim('one-tab')).toThrow('another AI');
    expect(() => sessions.claim('builtin-tab')).toThrow('another AI');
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
  ).rejects.toThrow('another AI');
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
  const sessions = new AIControllerSessions(id=>({id,running:false}),()=>{},2,state=>state.running);
  let finish!:()=>void;
  const work=sessions.withContext('chat:one',async state=>{
    state.running=true;sessions.claim('tab-one');
    await new Promise<void>(resolve=>{finish=resolve;});
    expect(sessions.current()?.id).toBe('chat:one');
    state.running=false;
  });
  sessions.withContext('chat:two',()=>{
    expect(sessions.current()?.id).toBe('chat:two');
    expect(()=>sessions.claim('tab-one')).toThrow('another AI');
    sessions.claim('tab-two');
  });
  expect(sessions.busy()).toBe(true);
  finish();await work;
  expect(sessions.busy()).toBe(false);
});

it('does not evict a context with a pending UI operation', async () => {
  const sessions=new AIControllerSessions(()=>({}),()=>{},1);
  let finish!:()=>void;
  const pending=sessions.withContext('chat:one',()=>new Promise<void>(resolve=>{finish=resolve;}));
  expect(()=>sessions.withContext('chat:two',()=>{})).toThrow('Too many');
  finish();await pending;
  sessions.withContext('chat:two',()=>{});
  expect(sessions.state('chat:one')).toBeUndefined();
});
