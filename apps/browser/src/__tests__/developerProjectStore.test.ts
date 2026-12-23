import { windowWorkspace } from '../utils/windowWorkspace';
import { createDeveloperProjectStore, developerProjectStore } from '../browser/developerProjectStore';

const linked = { name: 'Example', path: '/example', available: true };
it('shares project changes, watches once and ignores requests overtaken by linking', async () => {
  let changed = () => {};
  let finish: (value: typeof linked | null) => void = () => {};
  const load = jest
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    )
    .mockResolvedValue(linked);
  const stop = jest.fn();
  const watch = jest.fn((refresh) => {
    changed = refresh;
    return stop;
  });
  const store = createDeveloperProjectStore(load, watch);
  const first = jest.fn();
  const second = jest.fn();
  const offFirst = store.subscribe('one', first);
  const offSecond = store.subscribe('one', second);
  expect(load).toHaveBeenCalledTimes(1);
  expect(watch).toHaveBeenCalledTimes(1);
  store.set('one', linked);
  finish(null);
  await Promise.resolve();
  expect(store.getSnapshot('one').project).toEqual(linked);
  load.mockResolvedValue(null);
  changed();
  await Promise.resolve();
  expect(store.getSnapshot('one').project).toBeNull();
  expect(first).toHaveBeenCalledTimes(2);
  expect(second).toHaveBeenCalledTimes(2);
  offFirst();
  offSecond();
  expect(stop).toHaveBeenCalledTimes(1);
});

it('refreshes only the active source whose Git catalog changed', async () => {
  let changed: (id?: string) => void = () => {};
  const load = jest.fn().mockResolvedValue(linked);
  const store = createDeveloperProjectStore(load, refresh => { changed = refresh; return () => {}; });
  const offOne = store.subscribe('one', () => {});
  const offTwo = store.subscribe('two', () => {});
  await Promise.resolve();
  load.mockClear();
  changed('one');
  await Promise.resolve();
  expect(load.mock.calls).toEqual([['one']]);
  offOne(); offTwo();
});

it('does not request linked workspace projects from private chat', async () => {
  const state = jest.spyOn(windowWorkspace, 'state').mockReturnValue({
    private: true, id: 1, kind: 'temporary', groupIds: [], tabs: [],
    reservedIds: [], pendingTabs: [], parentGroups: {},
  });
  try {
    await developerProjectStore.refresh('private');
    expect(developerProjectStore.getSnapshot('private')).toEqual({
      project: null, loading: false, error: undefined,
    });
  } finally {
    state.mockRestore();
  }
});
