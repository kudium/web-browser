import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { NotesPage as ActualNotesPage } from '../components/UI/NotesPage';
const NotesPage = (props: React.ComponentProps<typeof ActualNotesPage>) => <ActualNotesPage initialView="library" {...props} />;
import { browser } from '../browser/client';
import type { VaultItem } from '../browser/passwordManager';
import { localDay } from '../browser/todos';

jest.mock('../browser/client', () => ({
  browser: { nativeMenu: jest.fn(async () => undefined) },
}));

jest.mock('../components/UI/AIMessage', () => ({
  renderAIMessage: (text: string) => text,
}));
const note: VaultItem = {
  id: 'n',
  title: 'Plan',
  notes: 'Hello',
  kind: 'note',
  fields: [],
  origin: '',
  username: '',
  password: '',
  allowAI: false,
};
let request: jest.Mock;
let lock: () => void;
let changed: () => void;
beforeEach(() => {
  jest.mocked(browser.nativeMenu).mockReset().mockResolvedValue('note');
  Object.assign(Range.prototype, {
    getClientRects: () => [],
    getBoundingClientRect: () => ({
      left: 0,
      right: 0,
      top: 0,
      bottom: 0,
      width: 0,
      height: 0,
    }),
  });
  request = jest.fn(async (input) => {
    if (input.action === 'todos') return [];
    if (input.action === 'notes')
      return [{ ...note, notes: undefined, fieldCount: 0 }];
    if (input.action === 'edit') return note;
    return {};
  });
  Object.assign(window, {
    electron: {
      passwordManager: request,
      onPasswordManagerChanged: (callback: () => void) => {
        changed = callback;
        return () => {};
      },
      onPasswordManagerLock: (callback: () => void) => {
        lock = callback;
        return () => {};
      },
    },
  });
  Object.assign(global, {
    ResizeObserver: jest.fn(() => ({
      observe: jest.fn(),
      unobserve: jest.fn(),
      disconnect: jest.fn(),
    })),
  });
});
test('loads titles without opening contents, then formats and saves the selected note', async () => {
  render(
    <Theme>
      <NotesPage />
    </Theme>,
  );
  expect(screen.getByRole('button', { name: 'Filter notes by group' })).toHaveTextContent('All notes');
  fireEvent.click(await screen.findByRole('button', { name: 'Plan' }));
  const editor = (await screen.findByRole('textbox', {
    name: 'Note content',
  })) as HTMLTextAreaElement;
  // The filter belongs to the list; an open note keeps its header to itself.
  expect(
    screen.queryByRole('button', { name: 'Filter notes by group' })
  ).not.toBeInTheDocument();
  expect(request).toHaveBeenCalledWith({
    action: 'edit',
    id: 'n',
    scope: undefined,
  });
  fireEvent.keyDown(editor, { key: 'a', ctrlKey: true });
  fireEvent.keyDown(editor, { key: 'b', ctrlKey: true });
  expect(editor.querySelector('strong')).toHaveTextContent('Hello');
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 850);
    });
  });
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'save',
        item: expect.objectContaining({ notes: '**Hello**' }),
      }),
    ),
  );
});
test('debounces typing instead of persisting each keystroke', async () => {
  render(
    <Theme>
      <NotesPage />
    </Theme>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Plan' }));
  const editor = await screen.findByRole('textbox', { name: 'Note content' });
  jest.useFakeTimers();
  fireEvent.keyDown(editor, { key: 'a', ctrlKey: true });
  fireEvent.keyDown(editor, { key: 'b', ctrlKey: true });
  fireEvent.keyDown(editor, { key: 'i', ctrlKey: true });
  expect(
    request.mock.calls.filter(([input]) => input.action === 'save'),
  ).toHaveLength(0);
  await act(async () => {
    jest.advanceTimersByTime(800);
  });
  expect(
    request.mock.calls.filter(([input]) => input.action === 'save'),
  ).toHaveLength(1);
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      action: 'save',
      item: expect.objectContaining({
        notes: expect.stringContaining('Hello'),
      }),
    }),
  );
  jest.useRealTimers();
});

test('keeps ordinary notes open on Personal Data lock and puts locking behind options', async () => {
  render(
    <Theme>
      <NotesPage />
    </Theme>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Plan' }));
  const editor = await screen.findByRole('textbox', { name: 'Note content' });
  await act(async () => {
    lock();
  });
  expect(editor).toHaveTextContent('Hello');
  expect(screen.queryByText('Lock note')).not.toBeInTheDocument();
  expect(
    request.mock.calls.some(([input]) => input.action === 'authenticate'),
  ).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: 'Note options' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Lock note' }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'save',
        item: expect.objectContaining({ sensitive: true }),
      }),
    ),
  );
  await waitFor(() =>
    expect(screen.queryByText('Lock note')).not.toBeInTheDocument(),
  );
  await act(async () => {
    lock();
  });
  expect(
    screen.queryByRole('textbox', { name: 'Note content' }),
  ).not.toBeInTheDocument();
});

test('renders Markdown visually and preserves undo after formatting', async () => {
  request.mockImplementation(async (input) => {
    if (input.action === 'notes')
      return [{ ...note, notes: undefined, fieldCount: 0 }];
    if (input.action === 'edit')
      return { ...note, notes: '# Heading\n\n```ts\nconst ready = true;\n```' };
    return {};
  });
  render(
    <Theme>
      <NotesPage />
    </Theme>,
  );
  await screen.findByRole('button', { name: 'Plan' });
  expect(
    screen.queryByRole('button', { name: 'Note history' }),
  ).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Plan' }));
  const editor = await screen.findByRole('textbox', { name: 'Note content' });
  expect(editor.querySelector('h1')).toHaveTextContent('Heading');
  expect(editor.querySelector('pre code')).toHaveTextContent(
    'const ready = true;',
  );
  expect(editor).not.toHaveTextContent('```');
  expect(editor.querySelector('pre .hljs-keyword')).toHaveTextContent('const');
  fireEvent.keyDown(editor, { key: 'a', ctrlKey: true });
  fireEvent.keyDown(editor, { key: 'b', ctrlKey: true });
  expect(editor.querySelector('strong')).toHaveTextContent('Heading');
  fireEvent.keyDown(editor, { key: 'z', ctrlKey: true });
  expect(editor.querySelector('strong')).toBeNull();
  expect(editor.querySelector('pre code')).toHaveTextContent(
    'const ready = true;',
  );
});

test('formats selected note text through the native context menu and preserves undo', async () => {
  render(
    <Theme>
      <NotesPage />
    </Theme>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Plan' }));
  const body = await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.keyDown(body, { key: 'a', ctrlKey: true });
  (browser.nativeMenu as jest.Mock).mockResolvedValueOnce('bold');
  // jsdom has no layout, so the pointer finds no text and the selection stays.
  document.elementFromPoint = () => null;
  fireEvent.contextMenu(body);
  await waitFor(() =>
    expect(body.querySelector('strong')).toHaveTextContent('Hello'),
  );
  expect(browser.nativeMenu).toHaveBeenLastCalledWith(
    expect.arrayContaining([
      expect.objectContaining({ label: 'Copy', role: 'copy', enabled: true }),
      expect.objectContaining({
        label: 'Format',
        submenu: expect.arrayContaining([
          expect.objectContaining({
            id: 'bold',
            checked: false,
            enabled: true,
          }),
          expect.objectContaining({ label: 'Underline' }),
          expect.objectContaining({ label: 'Remove Formatting' }),
        ]),
      }),
    ]),
  );
  (browser.nativeMenu as jest.Mock).mockResolvedValueOnce('undo');
  fireEvent.keyDown(body, { key: 'F10', shiftKey: true });
  await waitFor(() => expect(body.querySelector('strong')).toBeNull());
});

const renderNotes = () =>
  render(
    <Theme>
      <NotesPage />
    </Theme>,
  );
const openPlan = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Plan' }));
  return screen.findByRole('textbox', { name: 'Note content' });
};
const changeView = async (view: 'Visual' | 'Markdown') => {
  fireEvent.click(screen.getByRole('button', { name: 'Note options' }));
  const toggle = await screen.findByRole('switch', { name: 'Edit as Markdown' });
  expect(toggle.getAttribute('aria-checked')).toBe(String(view === 'Visual'));
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole('button', { name: 'Note options', hidden: true }));
};
const twoNotes = () =>
  request.mockImplementation(async (input) => {
    if (input.action === 'notes')
      return [note, { ...note, id: 'second', title: 'Other' }];
    if (input.action === 'edit') return note;
    return {};
  });

test('edits and autosaves Markdown source then returns to visual editing', async () => {
  renderNotes();
  await openPlan();
  await changeView('Markdown');
  const source = screen.getByRole('textbox', { name: 'Note Markdown source' });
  expect(source).toHaveValue('Hello');
  fireEvent.change(source, { target: { value: '# Heading\n\n**Bold**' } });
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'save',
        item: expect.objectContaining({ notes: '# Heading\n\n**Bold**' }),
      }),
    ),
  );
  await changeView('Visual');
  const visual = await screen.findByRole('textbox', { name: 'Note content' });
  expect(visual.querySelector('h1')).toHaveTextContent('Heading');
  expect(visual.querySelector('strong')).toHaveTextContent('Bold');
});

test('opens the landing list without a duplicate history header or reading contents', async () => {
  renderNotes();
  await screen.findByRole('button', { name: 'Plan' });
  expect(request.mock.calls.some(([input]) => input.action === 'edit')).toBe(
    false,
  );
  expect(
    screen.queryByRole('button', { name: 'Close note history' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Plan' })).toBeInTheDocument();
  expect(
    screen.queryByText('Your notes, all in one place'),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
  expect(
    await screen.findByRole('textbox', { name: 'Note title' }),
  ).toHaveValue('Plan');
});

test('shows the selected group on an empty page and lets users change the note filter', async () => {
  render(
    <Theme>
      <NotesPage
        initialScope="group:other"
        tabs={[
          {
            id: 'other-tab',
            sessionId: 'other',
            sessionName: 'Other group',
            name: 'Other',
            url: 'https://other.example',
            icon: '',
          },
          {
            id: 'work-tab',
            sessionId: 'work',
            sessionName: 'Work group',
            name: 'Work',
            url: 'https://work.example',
            icon: '',
          },
        ]}
      />
    </Theme>,
  );
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({ action: 'notes' }),
  );
  expect(
    screen.queryByRole('button', { name: 'Plan' }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'New note' }),
  ).toBeInTheDocument();
  const filter = screen.getByRole('button', { name: 'Filter notes by group' });
  expect(filter).toHaveTextContent('Other group');
  fireEvent.click(filter);
  expect(await screen.findByRole('option', { name: 'Work group' })).toBeVisible();
  fireEvent.click(screen.getByRole('option', { name: 'All notes' }));
  expect(await screen.findByRole('button', { name: 'Plan' })).toBeVisible();
});

test('keeps the explicitly pinned list visible when selecting and editing a note', async () => {
  renderNotes();
  await openPlan();
  fireEvent.click(screen.getByRole('button', { name: 'Note history' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Pin note history' }),
  );
  await openPlan();
  expect(
    screen.getByRole('button', { name: 'Unpin note history' }),
  ).toHaveAttribute('aria-pressed', 'true');
  fireEvent.pointerDown(screen.getByRole('textbox', { name: 'Note title' }));
  expect(screen.getByRole('button', { name: 'Plan' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('renames from the list while preserving contents', async () => {
  renderNotes();
  fireEvent.keyDown(await screen.findByRole('button', { name: 'Plan' }), {
    key: 'F2',
  });
  fireEvent.change(screen.getByRole('textbox', { name: 'Note name' }), {
    target: { value: 'New plan' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save note name' }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'save',
        item: expect.objectContaining({ title: 'New plan', notes: 'Hello' }),
      }),
    ),
  );
});

test('deletes another row without opening it or clearing the active draft', async () => {
  twoNotes();
  renderNotes();
  await openPlan();
  fireEvent.click(screen.getByRole('button', { name: 'Note history' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete Other' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({
      action: 'noteDelete',
      id: 'second',
      scope: undefined,
    }),
  );
  expect(request).not.toHaveBeenCalledWith(
    expect.objectContaining({ action: 'edit', id: 'second' }),
  );
  expect(screen.getByRole('textbox', { name: 'Note title' })).toHaveValue(
    'Plan',
  );
});

test('retains keyboard reorder after reopening', async () => {
  localStorage.removeItem('kudiumbrowser-ai-page-noteOrder');
  twoNotes();
  const view = renderNotes();
  fireEvent.keyDown(await screen.findByRole('button', { name: 'Other' }), {
    key: 'ArrowUp',
    altKey: true,
  });
  expect(
    JSON.parse(
      localStorage.getItem('kudiumbrowser-ai-page-noteOrder') || 'null',
    ),
  ).toEqual(['second', 'n']);
  view.unmount();
  renderNotes();
  await screen.findByRole('button', { name: 'Other' });
  expect(
    document.querySelector('.notes-history-row:not(.notes-today-row) > button'),
  ).toHaveTextContent('Other');
  localStorage.removeItem('kudiumbrowser-ai-page-noteOrder');
});

test('offers native row context actions and starts renaming the correct note', async () => {
  (browser.nativeMenu as jest.Mock).mockImplementationOnce(async (items) => items.find((item: {label:string}) => item.label === 'Rename note')?.id);
  renderNotes();
  fireEvent.contextMenu(await screen.findByRole('button', { name: 'Plan' }));
  await screen.findByRole('textbox', { name: 'Note name' });
  expect(browser.nativeMenu).toHaveBeenCalledWith(
    expect.arrayContaining([
      expect.objectContaining({ label: 'Rename note' }),
      expect.objectContaining({ label: 'Move up', enabled: false }),
      expect.objectContaining({ label: 'Delete note' }),
    ]),
  );
});

test('reorders by drag and disables drag during search', async () => {
  localStorage.removeItem('kudiumbrowser-ai-page-noteOrder');
  twoNotes();
  renderNotes();
  const other = (await screen.findByRole('button', { name: 'Other' })).closest(
    '.notes-history-row',
  )!;
  const plan = screen
    .getByRole('button', { name: 'Plan' })
    .closest('.notes-history-row')!;
  const dataTransfer = {
    setData: jest.fn(),
    effectAllowed: '',
    dropEffect: '',
  };
  fireEvent.dragStart(other, { dataTransfer });
  fireEvent.dragOver(plan, { dataTransfer });
  fireEvent.drop(plan, { dataTransfer, clientY: 0 });
  expect(
    JSON.parse(
      localStorage.getItem('kudiumbrowser-ai-page-noteOrder') || 'null',
    ),
  ).toEqual(['second', 'n']);
  fireEvent.change(
    screen.getByRole('textbox', { name: 'Search note titles' }),
    { target: { value: 'Other' } },
  );
  expect(
    screen.getByRole('button', { name: 'Other' }).closest('.notes-history-row'),
  ).toHaveAttribute('draggable', 'false');
  localStorage.removeItem('kudiumbrowser-ai-page-noteOrder');
});

test('moves between title and visual body without edits or intercepting composition', async () => {
  renderNotes();
  const body = await openPlan();
  const title = screen.getByRole('textbox', {
    name: 'Note title',
  }) as HTMLInputElement;
  title.focus();
  fireEvent.keyDown(title, { key: 'Enter', isComposing: true });
  expect(title).toHaveFocus();
  fireEvent.keyDown(title, { key: 'Enter' });
  await waitFor(() => expect(body).toHaveFocus());
  fireEvent.keyDown(body, { key: 'ArrowUp' });
  expect(title).toHaveFocus();
  expect(title.selectionStart).toBe(title.value.length);
  fireEvent.keyDown(title, { key: 'ArrowDown' });
  await waitFor(() => expect(body).toHaveFocus());
  expect(request.mock.calls.some(([input]) => input.action === 'save')).toBe(
    false,
  );
});

test('moves between title and Markdown source while preserving source Enter', async () => {
  renderNotes();
  await openPlan();
  await changeView('Markdown');
  const title = screen.getByRole('textbox', { name: 'Note title' });
  const source = screen.getByRole('textbox', {
    name: 'Note Markdown source',
  }) as HTMLTextAreaElement;
  title.focus();
  fireEvent.keyDown(title, { key: 'Enter' });
  expect(source).toHaveFocus();
  expect(source.selectionStart).toBe(0);
  fireEvent.keyDown(source, { key: 'ArrowUp' });
  expect(title).toHaveFocus();
  source.focus();
  source.setSelectionRange(3, 3);
  fireEvent.keyDown(source, { key: 'ArrowUp' });
  expect(source).toHaveFocus();
  expect(fireEvent.keyDown(source, { key: 'Enter' })).toBe(true);
});

it('shows unread notes and marks the linked note read when opened', async () => {
  request.mockImplementation(async (input) => {
    if (input.action === 'notes')
      return [{ ...note, asRead: false, fieldCount: 0 }];
    if (input.action === 'edit') return { ...note, asRead: false };
    return {};
  });
  render(
    <Theme>
      <NotesPage />
    </Theme>,
  );
  expect(await screen.findByLabelText('Unread note')).toBeInTheDocument();
  act(() => {
    window.dispatchEvent(
      new CustomEvent('kudiumbrowser-open-note', { detail: note.id }),
    );
  });
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'save',
        item: expect.objectContaining({ id: note.id, asRead: true }),
      }),
    ),
  );
});

test('history starts unpinned, closes on selection and dismisses on outside click', async () => {
  renderNotes();
  await openPlan();
  fireEvent.click(screen.getByRole('button', { name: 'Note history' }));
  expect(
    await screen.findByRole('button', { name: 'Pin note history' }),
  ).toHaveAttribute('aria-pressed', 'false');
  await openPlan();
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Close note history' }),
    ).not.toBeInTheDocument(),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Note history' }));
  fireEvent.pointerDown(screen.getByRole('textbox', { name: 'Note title' }));
  expect(
    screen.queryByRole('button', { name: 'Close note history' }),
  ).not.toBeInTheDocument();
});

test('creates new notes in the currently selected group', async () => {
  const view = render(
    <Theme>
      <NotesPage initialScope="first-group" />
    </Theme>,
  );
  view.rerender(
    <Theme>
      <NotesPage initialScope="selected-group" />
    </Theme>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'New note' }));
  const title = await screen.findByRole('textbox', {name:'Note title'});
  expect(request).not.toHaveBeenCalledWith(expect.objectContaining({action:'save'}));
  fireEvent.change(title,{target:{value:'A real note'}});
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'save',
        scope: 'selected-group',
        item: expect.objectContaining({
          kind: 'note',
          scope: 'selected-group',
        }),
      }),
    ),
  );
});

test('reveals the selected note on a narrow panel without clearing its pin preference', async () => {
  renderNotes();
  await openPlan();
  fireEvent.click(screen.getByRole('button', { name: 'Note history' }));
  fireEvent.click(
    await screen.findByRole('button', { name: 'Pin note history' }),
  );
  const page = screen.getByRole('region', { name: 'Notes' });
  jest
    .spyOn(page, 'getBoundingClientRect')
    .mockReturnValue({ width: 400 } as DOMRect);
  await openPlan();
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Unpin note history' }),
    ).toBeNull(),
  );
  expect(screen.getByRole('textbox', { name: 'Note title' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Note history' }));
  expect(
    await screen.findByRole('button', { name: 'Unpin note history' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('refreshes note titles on changes without recurring idle requests', async () => {
  render(
    <Theme>
      <NotesPage />
    </Theme>,
  );
  await screen.findByRole('button', { name: 'Plan' });
  jest.useFakeTimers();
  try {
    request.mockClear();
    await act(async () => {
      jest.advanceTimersByTime(10000);
    });
    expect(request).not.toHaveBeenCalled();
    request.mockImplementation(async (input) =>
      input.action === 'notes'
        ? [{ ...note, title: 'Updated plan', notes: undefined, fieldCount: 0 }]
        : {},
    );
    await act(async () => {
      changed();
    });
    expect(
      screen.getByRole('button', { name: 'Updated plan' }),
    ).toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
  }
});


/** A small store, so saves are read back as the page would see them. */
const storeNotes = (saved: VaultItem[]) => {
  request.mockImplementation(async (input) => {
    if (input.action === 'todos') return [];
    if (input.action === 'notes')
      return saved.map((item) => ({ ...item, notes: undefined, todo: undefined, fieldCount: 0, noteType: item.todo ? 'todo' : 'note' }));
    if (input.action === 'edit') return saved.find((item) => item.id === input.id);
    if (input.action === 'save') {
      const index = saved.findIndex((item) => item.id === input.item.id);
      saved.splice(index < 0 ? saved.length : index, index < 0 ? 0 : 1, input.item);
    }
    return {};
  });
  return saved;
};
const writeSource = async (value: string) => {
  fireEvent.change(await screen.findByRole('textbox', { name: 'Note Markdown source' }), { target: { value } });
};

test('a to-do list is a note: its checkboxes are stored as tasks for today', async () => {
  const saved = storeNotes([{ ...note }]);
  renderNotes();
  await openPlan();
  await changeView('Markdown');
  await writeSource('Hello\n\n- [ ] Call Sam\n- [ ] Book room');
  await waitFor(() => expect(saved[0].todo?.items).toHaveLength(2), { timeout: 3000 });
  expect(saved[0].todo!.items.map((task) => [task.title, task.today])).toEqual([
    ['Call Sam', localDay()],
    ['Book room', localDay()],
  ]);
  expect(saved[0].notes).toMatch(/^Hello\n\n- \[ \] task:/);
});

test('one switch turns the to-do list into a plain list, which later tasks follow', async () => {
  const saved = storeNotes([
    { ...note, notes: '- [ ] task:a', todo: { items: [{ id: 'a', title: 'Milk', today: localDay(), todayOrder: 1 }] } },
  ]);
  renderNotes();
  await openPlan();
  await changeView('Markdown');
  fireEvent.click(screen.getByRole('button', { name: 'Note options' }));
  const toggle = await screen.findByRole('switch', { name: 'Show tasks in Today' });
  expect(toggle).toBeChecked();
  fireEvent.click(toggle);
  await waitFor(() => expect(saved[0].todo!.items).toEqual([{ id: 'a', title: 'Milk' }]));
  await waitFor(() => expect(toggle).not.toBeChecked());
  await writeSource('- [ ] Milk\n- [ ] Eggs');
  await waitFor(() => expect(saved[0].todo!.items).toHaveLength(2), { timeout: 3000 });
  expect(saved[0].todo!.items[1]).toEqual({ id: expect.any(String), title: 'Eggs' });
});

test('a task completed elsewhere while the note is edited stays completed', async () => {
  const saved = storeNotes([
    { ...note, notes: '- [ ] task:a', todo: { items: [{ id: 'a', title: 'Milk' }] } },
  ]);
  renderNotes();
  await openPlan();
  await changeView('Markdown');
  saved[0] = { ...saved[0], todo: { items: [{ id: 'a', title: 'Milk', completedAt: '2026-12-16T09:00:00.000Z' }] } };
  await writeSource('Shopping\n\n- [ ] Milk');
  await waitFor(() => expect(saved[0].notes).toContain('Shopping'), { timeout: 3000 });
  expect(saved[0].todo!.items[0]).toMatchObject({ id: 'a', completedAt: '2026-12-16T09:00:00.000Z' });
});

test('Today retains access to the notes sidebar and opens saved notes', async () => {
  render(<Theme><NotesPage /></Theme>);
  if (!screen.queryByRole('button', { name: 'Today todo' })) fireEvent.click(screen.getByRole('button', { name: 'Note history' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Today todo' }));
  await screen.findByRole('textbox', { name: 'New task for Today' });
  fireEvent.click(screen.getByRole('button', { name: 'Note history' }));
  expect(await screen.findByRole('button', { name: 'Pin note history' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Note title' })).toHaveValue('Plan'));
  expect(screen.queryByRole('button', { name: 'Today' })).not.toBeInTheDocument();
});

test('Today is pinned first in the note list and opens the shared daily checklist', async () => {
  render(<Theme><NotesPage /></Theme>);
  const today = await screen.findByRole('button', { name: 'Today todo' });
  expect(today.closest('.ai-chat-history-list')?.firstElementChild?.contains(today)).toBe(true);
  fireEvent.click(today);
  await screen.findByRole('textbox', { name: 'New task for Today' });
  expect(request).not.toHaveBeenCalledWith(expect.objectContaining({ action:'save' }));
  fireEvent.click(screen.getByRole('button', {name:'Note history'}));
  expect(await screen.findByRole('button', {name:'Today todo'})).toHaveAttribute('aria-pressed','true');
  expect(screen.getByRole('textbox',{name:'New task for Today'}).closest('.notes-editor')).not.toHaveAttribute('hidden');
});

test('Today remains available in an empty note library', async () => {
  request.mockImplementation(async (input) => input.action === 'notes' || input.action === 'todos' ? [] : {});
  render(<Theme><NotesPage /></Theme>);
  fireEvent.click(await screen.findByRole('button',{name:'Today todo'}));
  expect(await screen.findByRole('textbox',{name:'New task for Today'})).toBeInTheDocument();
});

test('pins and unpins notes persistently and lets Today be unpinned', async () => {
  localStorage.removeItem('kudiumbrowser-ai-page-notePins');
  localStorage.removeItem('kudiumbrowser-ai-page-todayPinned');
  twoNotes();
  const view = renderNotes();
  const choose = (label: string) => jest.mocked(browser.nativeMenu).mockImplementationOnce(async (items) => items.find((item) => item.label === label)?.id ?? null);
  choose('Pin note');
  fireEvent.contextMenu(await screen.findByRole('button', { name: 'Other' }));
  await waitFor(() => expect(JSON.parse(localStorage.getItem('kudiumbrowser-ai-page-notePins')!)).toEqual(['second']));
  expect(document.querySelector('.notes-history-row:not(.notes-today-row) > button')).toHaveTextContent('Other');
  view.unmount();
  const reopened = renderNotes();
  await screen.findByText('Other');
  choose('Unpin note');
  fireEvent.contextMenu(screen.getByText('Other').closest('button')!);
  await waitFor(() => expect(JSON.parse(localStorage.getItem('kudiumbrowser-ai-page-notePins')!)).toEqual([]));
  choose('Unpin note');
  fireEvent.contextMenu(screen.getByRole('button', {name:'Today todo'}));
  await waitFor(() => expect(localStorage.getItem('kudiumbrowser-ai-page-todayPinned')).toBe('false'));
  choose('Pin note');
  fireEvent.contextMenu(screen.getByRole('button', {name:'Today todo'}));
  await waitFor(() => expect(localStorage.getItem('kudiumbrowser-ai-page-todayPinned')).toBe('true'));
  reopened.unmount();
  localStorage.removeItem('kudiumbrowser-ai-page-notePins');
  localStorage.removeItem('kudiumbrowser-ai-page-todayPinned');
});

test('normal Notes opening defaults to Today and restores the last viewed note',async()=>{
  localStorage.removeItem('kudiumbrowser-notes-last-view:all');
  const view=render(<Theme><ActualNotesPage /></Theme>);
  expect(await screen.findByRole('textbox',{name:'New task for Today'})).toBeInTheDocument();
  view.unmount();
  localStorage.setItem('kudiumbrowser-notes-last-view:all','n');
  const restored=render(<Theme><ActualNotesPage /></Theme>);
  expect(await screen.findByRole('textbox',{name:'Note title'})).toHaveValue('Plan');
  restored.unmount();
  localStorage.removeItem('kudiumbrowser-notes-last-view:all');
});

test('has one New note action, with checklists inside every note', async () => {
  render(<Theme><ActualNotesPage /></Theme>);
  expect(screen.queryByRole('button', { name: 'New to-do' })).not.toBeInTheDocument();
  jest.mocked(browser.nativeMenu).mockClear();
  fireEvent.click(screen.getByRole('button', { name: 'New note' }));
  expect(await screen.findByRole('textbox', { name: 'Note title' })).toHaveFocus();
  const body = await screen.findByRole('textbox', { name: 'Note content' });
  fireEvent.click(screen.getByRole('button', { name: 'Checklist' }));
  await waitFor(() => expect(body.querySelector('li[data-checked]')).not.toBeNull());
  expect(browser.nativeMenu).not.toHaveBeenCalled();
});

test('an external note append refreshes the visible editor through one change listener', async () => {
  let current={...note};
  const setActive=jest.fn();
  window.electron.setActiveNote=setActive;
  request.mockImplementation(async input=>input.action==='notes' ? [{...current,notes:undefined,fieldCount:0}] : input.action==='edit' ? current : input.action==='todos' ? [] : {});
  render(<Theme><NotesPage initialView="library" /></Theme>);
  fireEvent.click(await screen.findByRole('button',{name:'Plan'}));
  await screen.findByRole('textbox',{name:'Note content'});
  await waitFor(()=>expect(setActive).toHaveBeenCalledWith({id:'n',scope:undefined,kind:'note'}));
  const originalEditor=screen.getByRole('textbox',{name:'Note content'});
  current={...current,notes:'Hello\n\nAppended immediately'};
  await act(async()=>{changed();});
  await waitFor(()=>expect(screen.getByRole('textbox',{name:'Note content'})).toHaveTextContent('Appended immediately'));
  expect(screen.getByRole('textbox',{name:'Note content'})).toBe(originalEditor);
});

test('footer creation requests use the existing editor, save the current draft and consume each token once', async () => {
  const tabs = [
    {
      id: 'work-tab',
      sessionId: 'work',
      name: 'Work',
      url: 'https://work.test',
      icon: '',
    },
  ];
  const view = render(
    <Theme>
      <NotesPage
        tabs={tabs}
        scopeRequest={{ scope: 'group:work', token: 1, action: 'note' }}
      />
    </Theme>,
  );
  const title = await screen.findByRole('textbox', { name: 'Note title' });
  fireEvent.change(title, { target: { value: 'Keep this draft' } });
  view.rerender(
    <Theme>
      <NotesPage
        tabs={tabs}
        scopeRequest={{ scope: 'group:work', token: 1, action: 'note' }}
      />
    </Theme>,
  );
  expect(screen.getByRole('textbox', { name: 'Note title' })).toHaveValue(
    'Keep this draft',
  );
  view.rerender(
    <Theme>
      <NotesPage
        tabs={tabs}
        scopeRequest={{ scope: 'group:work', token: 2, action: 'todo' }}
      />
    </Theme>,
  );
  // New To-do opens a note that already starts with a checkbox.
  await waitFor(() =>
    expect(document.querySelector('.notes-rich-editor li[data-checked]')).not.toBeNull(),
  );
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      action: 'save',
      scope: 'group:work',
      item: expect.objectContaining({
        title: 'Keep this draft',
        kind: 'note',
        scope: 'group:work',
      }),
    }),
  );
  view.rerender(
    <Theme>
      <NotesPage
        tabs={tabs}
        scopeRequest={{ scope: 'group:work', token: 3, action: 'today' }}
      />
    </Theme>,
  );
  await screen.findByRole('textbox', { name: 'New task for Today' });
});
