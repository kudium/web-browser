/** @jest-environment node */
/* Unsafe URL fixtures verify rejection. */
/* eslint-disable no-script-url */
import { ActivityStore } from '../main/activityStore';
import { validateActivity } from '../browser/activity';
import type { BrowserActivity } from '../browser/activity';

function fixture() {
  let saved: BrowserActivity[] = [];
  const persistence = {
    load: () => saved,
    save: jest.fn((entries: BrowserActivity[]) => {
      saved = entries;
    }),
  };
  return { persistence, store: new ActivityStore(persistence, () => 1234) };
}
test('persists unread events, links and source metadata and marks only chosen events read', () => {
  const { store, persistence } = fixture();
  const note = store.create(
    { title: 'Research ready', noteId: 'note-1' },
    { source: 'ai', scope: 'group-a' }
  );
  const hook = store.create(
    { title: 'Hooks completed', url: 'https://example.com' },
    { source: 'hook' },
    true
  );
  expect(note.deepLink).toBe(`#kudiumbrowser-activity-${note.id}`);
  expect(new ActivityStore(persistence).list()).toEqual([
    expect.objectContaining({ id: hook.id, asRead: true }),
    expect.objectContaining({
      noteId: 'note-1',
      asRead: false,
      createdAt: 1234,
    }),
  ]);
  store.read(note.id);
  expect(store.list().every((entry) => entry.asRead)).toBe(true);
});
test('failed writes preserve the timeline and returned lists cannot mutate it', () => {
  const { store, persistence } = fixture();
  store.create({ title: 'Saved' }, { source: 'ai' });
  store.list()[0].title = 'Changed outside';
  persistence.save.mockImplementationOnce(() => {
    throw new Error('Disk full');
  });
  expect(() => store.create({ title: 'Lost' }, { source: 'hook' })).toThrow(
    'Disk full'
  );
  expect(store.list()).toHaveLength(1);
  expect(store.list()[0].title).toBe('Saved');
});
test('bounds history and bulk read preserves hidden group events', () => {
  const { store } = fixture();
  for (let index = 0; index < 1002; index += 1)
    store.create({ title: String(index) }, { source: 'hook' });
  expect(store.list()).toHaveLength(1000);
  const first = store.list()[0];
  store.read([first.id]);
  expect(store.list()[0].asRead).toBe(true);
  expect(store.list()[1].asRead).toBe(false);
});
test.each([
  'javascript:alert(1)',
  'file:///tmp/test',
  'https://user:pass@example.com',
])('rejects unsafe action URL %s', (url) => {
  expect(() => validateActivity({ title: 'Action', url })).toThrow();
});
test('rejects unbounded and unsupported activity fields', () => {
  expect(() => validateActivity({ title: 'x'.repeat(121) })).toThrow();
  expect(() =>
    validateActivity({ title: 'Event', message: 'x'.repeat(2001) })
  ).toThrow();
  expect(() => validateActivity({ title: 'Event', source: 'ai' })).toThrow();
});

test('deletion persists only the chosen removal and preserves entries on write failure', () => {
  const { store, persistence } = fixture();
  const first = store.create({ title: 'First' }, { source: 'ai' });
  const second = store.create({ title: 'Second' }, { source: 'hook' });
  persistence.save.mockImplementationOnce(() => {
    throw new Error('Disk full');
  });
  expect(() => store.delete(first.id)).toThrow('Disk full');
  expect(store.list()).toHaveLength(2);
  store.delete(first.id);
  expect(
    new ActivityStore(persistence).list().map((entry) => entry.id)
  ).toEqual([second.id]);
});

test('bulk deletion is atomic and preserves entries outside the visible selection', () => {
  const { store, persistence } = fixture();
  const first = store.create({ title: 'First' }, { source: 'ai' });
  const second = store.create({ title: 'Second' }, { source: 'hook' });
  const locked = store.create(
    { title: 'Locked' },
    { source: 'ai', groupId: 'locked' }
  );
  persistence.save.mockImplementationOnce(() => {
    throw new Error('Disk full');
  });
  expect(() => store.delete([first.id, second.id])).toThrow('Disk full');
  expect(store.list()).toHaveLength(3);
  store.delete([first.id, second.id]);
  expect(new ActivityStore(persistence).list().map((item) => item.id)).toEqual([
    locked.id,
  ]);
});

test('notifies only after a new activity is saved, never on reads or deletions', () => {
  const { persistence } = fixture();
  const created = jest.fn();
  const store = new ActivityStore({ ...persistence, created });
  persistence.save.mockImplementationOnce(() => {
    throw new Error('Disk full');
  });
  expect(() => store.create({ title: 'Failed' }, { source: 'ai' })).toThrow();
  expect(created).not.toHaveBeenCalled();
  const entry = store.create({ title: 'Saved' }, { source: 'ai' });
  expect(created).toHaveBeenCalledTimes(1);
  expect(created).toHaveBeenCalledWith(
    expect.objectContaining({ id: entry.id, asRead: false }),
    {}
  );
  store.read(entry.id);
  store.delete(entry.id);
  expect(created).toHaveBeenCalledTimes(1);
});

test('automatic hook runs cannot crowd out updates, migrate narrowly and follow Activity retention', () => {
  const url = 'https://example.test/prices';
  const legacy: BrowserActivity = {
    id: 'old', title: 'Page hooks completed', message: 'The hooks finished for this page.',
    url, source: 'hook', asRead: true, createdAt: 1,
    trigger: { hookName: 'Page hooks', origin: 'https://example.test', pageURL: url, profile: 'g' },
  };
  const explicit = { ...legacy, id: 'explicit', trigger: { ...legacy.trigger!, hookId: 'monitor' } };
  const { persistence } = fixture();
  persistence.save([legacy, explicit]);
  const store = new ActivityStore(persistence, () => 10);
  expect(store.list().map(item => !!item.hookRun)).toEqual([true, false]);
  expect(store.prune(undefined)).toBe(0);
  store.create({ title: 'Important update' }, { source: 'hook' });
  for (let i = 0; i < 110; i += 1)
    store.create({ title: 'Ran' }, { source: 'hook', hookRun: true });
  const runs = store.list().filter(item => item.hookRun);
  expect(runs).toHaveLength(100);
  expect(runs.every(item => item.asRead)).toBe(true);
  expect(store.list().filter(item => !item.hookRun)).toHaveLength(2);
  expect(store.prune(11)).toBe(102);
  expect(new ActivityStore(persistence).list()).toEqual([]);
  expect(() => validateActivity({title:'Update',hookRun:true})).toThrow();
});
