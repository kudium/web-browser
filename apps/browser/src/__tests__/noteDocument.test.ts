import {
  expandNote,
  describeDocument,
  documentTasks,
  plainTaskText,
  splitNote,
  TASK_LIMIT,
} from '../browser/noteDocument';
import { validateTodo, type TodoItem } from '../browser/todos';

const ids = () => {
  let next = 0;
  return () => `t${(next += 1)}`;
};
const split = (markdown: string, known: TodoItem[] = [], more = {}) =>
  splitNote(markdown, known, { newId: ids(), now: () => '2026-12-16T09:00:00.000Z', ...more });

const launch = [
  '# Launch',
  '',
  'Things to settle.',
  '',
  '- [ ] Write the **brief**',
  '- [x] Book the room',
  '  - [ ] Ask for a projector',
  '',
  '```',
  '- [ ] not a task',
  '```',
  '',
  '- plain bullet',
].join('\n');

test('a mixed note splits into places and records, then reads back unchanged', () => {
  const parts = split(launch);
  expect(parts.items).toEqual([
    { id: 't1', title: 'Write the brief', markdown: 'Write the **brief**' },
    { id: 't2', title: 'Book the room', completedAt: '2026-12-16T09:00:00.000Z' },
    { id: 't3', title: 'Ask for a projector' },
  ]);
  expect(parts.notes).toContain('- [ ] task:t2\n  - [ ] task:t3');
  expect(parts.notes).toContain('- [ ] not a task');
  expect(expandNote(parts.notes, parts.items)).toBe(launch);
  expect(() => validateTodo({ items: parts.items })).not.toThrow();
  expect(split(launch, parts.shown).items).toEqual(parts.items);
});

test('notes without tasks are stored exactly as before', () => {
  const text = 'Plain\n\n- one\n- task:abc\n';
  expect(split(text)).toEqual({ notes: text, items: [], shown: [] });
  expect(expandNote('- [ ] task:abc', undefined)).toBe('- [ ] task:abc');
});

test('existing to-do notes open with every task, active first', () => {
  const items: TodoItem[] = [
    { id: 'a', title: 'Done', completedAt: '2026-01-01T00:00:00.000Z' },
    { id: 'b', title: 'Call *Sam*', today: '2026-12-16', todayOrder: 4 },
    { id: 'c', title: 'Read', details: 'First line\n\n- [ ] quoted box\n\nLast' },
  ];
  const text = expandNote('', items);
  expect(text.split('\n')[0]).toBe('- [ ] Call \\*Sam\\*');
  expect(text).toMatch(/- \[x\] Done$/);
  expect(describeDocument(expandNote('', items.slice(0, 2))).checklist).toBe(true);
  expect(documentTasks('', items).map((item) => item.id)).toEqual(['b', 'c', 'a']);
  const saved = split(text, items);
  // Opening and saving must not lose dates, order or captured details.
  expect(saved.items.find((item) => item.id === 'b')).toEqual(items[1]);
  expect(saved.items.find((item) => item.id === 'a')).toEqual(items[0]);
});

test('editing words, ticking, moving and splitting keep the right identity', () => {
  const known: TodoItem[] = [
    { id: 'a', title: 'Buy milk', today: '2026-12-16' },
    { id: 'b', title: 'Post letter' },
    { id: 'c', title: 'Call home' },
  ];
  const by = (markdown: string) => split(markdown, known).items;
  expect(by('- [ ] Buy oat milk\n- [ ] Post letter\n- [ ] Call home')[0]).toEqual({ id: 'a', title: 'Buy oat milk', today: '2026-12-16' });
  expect(by('- [ ] Call home\n- [x] Buy milk\n- [ ] Post letter').map((item) => [item.id, !!item.completedAt])).toEqual([['c', false], ['a', true], ['b', false]]);
  expect(by('- [ ] Buy\n- [ ] milk\n- [ ] Post letter\n- [ ] Call home').map((item) => item.id)).toEqual(['a', 't1', 'b', 'c']);
  expect(by('- [ ] Buy milk\n- [ ] Call home').map((item) => item.id)).toEqual(['a', 'c']);
  expect(by('- [ ] New\n- [ ] Buy milk\n- [ ] Post letter\n- [ ] Call home').map((item) => item.id)).toEqual(['t1', 'a', 'b', 'c']);
});

test('changes made elsewhere while a note is open are kept', () => {
  const known: TodoItem[] = [
    { id: 'a', title: 'One' },
    { id: 'b', title: 'Two' },
    { id: 'c', title: 'Three' },
  ];
  const latest: TodoItem[] = [
    { id: 'a', title: 'One', completedAt: '2026-12-15T00:00:00.000Z', today: '2026-12-15' },
    { id: 'c', title: 'Three' },
    { id: 'z', title: 'From Today' },
  ];
  const saved = split('- [ ] One\n- [ ] Two\n- [ ] Three changed', known, { latest });
  expect(saved.items).toEqual([
    latest[0],
    { id: 'c', title: 'Three changed' },
    { id: 'z', title: 'From Today' },
  ]);
  expect(saved.shown.map((item) => item.id)).toEqual(['a', 'c']);
  // The added task is still safe if the next save comes from the same text.
  const next = split('- [ ] One\n- [ ] Three changed\n', saved.shown, { latest: saved.items });
  expect(next.items.map((item) => item.id)).toEqual(['a', 'c', 'z']);
  expect(expandNote(next.notes, next.items)).toContain('- [ ] From Today');
});

test('a task edited here survives being deleted elsewhere', () => {
  const known = [{ id: 'a', title: 'Draft' }];
  expect(split('- [ ] Draft two', known, { latest: [] }).items).toEqual([{ id: 'a', title: 'Draft two' }]);
});

test('undoing a deletion restores the task with its date', () => {
  const retired = [{ id: 'a', title: 'Pay rent', today: '2026-12-31' }];
  expect(split('- [ ] Pay rent', [], { retired }).items).toEqual(retired);
});

test('a place whose record is gone disappears; duplicates never share a record', () => {
  expect(expandNote('- [ ] task:a\n- [ ] task:b\n- [ ] task:b', [{ id: 'b', title: 'Kept' }])).toBe('- [ ] Kept');
  const parts = split('- [ ] Same\n- [ ] Same');
  expect(new Set(parts.items.map((item) => item.id)).size).toBe(2);
});

test('empty and over-limit checkboxes stay in the text without a record', () => {
  const lines = Array.from({ length: TASK_LIMIT + 2 }, (_, index) => `- [ ] Task ${index}`);
  const text = ['- [ ] ', ...lines].join('\n');
  const parts = split(text);
  expect(parts.items).toHaveLength(TASK_LIMIT);
  expect(expandNote(parts.notes, parts.items)).toBe(text);
});

test('long captured text keeps a short title and its own details', () => {
  const parts = split('- [ ] Quote\n\n  First\n\n  Second\n\nAfter');
  expect(parts.items).toEqual([{ id: 't1', title: 'Quote', details: 'First\n\nSecond' }]);
  expect(parts.notes).toBe('- [ ] task:t1\n\nAfter');
  expect(describeDocument('- [ ] One\n\nAfter')).toEqual({ checklist: false, completed: 0, empty: false });
  expect(describeDocument('- [ ] ').empty).toBe(true);
});

test('titles read as words', () => {
  expect(plainTaskText('Read [the *guide*](https://a.example/x_(y)) and `npm_run`')).toBe('Read the guide and npm_run');
  expect(plainTaskText('a\\*b snake_case_name **bold** _it_')).toBe('a*b snake_case_name bold it');
});

test('stored Markdown can be split again without changing any task', () => {
  const parts = split(launch);
  expect(split(parts.notes, parts.items)).toEqual({ ...parts, shown: parts.items });
});

describe('a new task has one date', () => {
  const day = '2026-12-16';
  const dates = (markdown: string, known: TodoItem[] = [], more = {}) =>
    split(markdown, known, { day, ...more }).items.map((item) => item.today);

  test('today by default, and none when no writer is present', () => {
    expect(dates('- [ ] One\n- [ ] Two\n- [x] Already done')).toEqual([day, day, undefined]);
    expect(split('- [ ] One').items[0].today).toBeUndefined();
  });
  test('it takes after the task it is written beside', () => {
    const plain: TodoItem[] = [{ id: 'a', title: 'Milk' }];
    const later: TodoItem[] = [{ id: 'a', title: 'Pack', today: '2026-12-20' }];
    const earlier: TodoItem[] = [{ id: 'a', title: 'Post', today: '2026-12-01' }];
    expect(dates('- [ ] Milk\n- [ ] Eggs', plain)).toEqual([undefined, undefined]);
    expect(dates('- [ ] Eggs\n- [ ] Milk', plain)).toEqual([undefined, undefined]);
    expect(dates('- [ ] Pack\n- [ ] Passport', later)).toEqual(['2026-12-20', '2026-12-20']);
    expect(dates('- [ ] Post\n- [ ] Print', earlier)).toEqual(['2026-12-01', day]);
  });
  test('editing or old checkboxes never gain a date', () => {
    expect(dates('- [ ] Oat milk', [{ id: 'a', title: 'Milk' }])).toEqual([undefined]);
    expect(dates('- [ ] Old line\n\nMore', [], { written: '- [ ] Old line' })).toEqual([undefined]);
  });
});
