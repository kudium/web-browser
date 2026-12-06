import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { DeveloperFiles } from '../components/UI/DeveloperFiles';

jest.mock('../components/UI/DeveloperFileEditor', () => ({
  DeveloperFileEditor: ({ name, value, onChange, disabled }: any) => (
    <textarea
      aria-label={`Editor for ${name}`}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));
const files = jest.fn();
const fileOptions = jest.fn().mockResolvedValue(null);
async function chooseFileOption(label: string) {
  fileOptions.mockImplementationOnce(async (items: any[]) => items.find(item => item.label === label)?.id ?? null);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'File options' })));
}

beforeEach(() => {
  localStorage.clear();
  files.mockReset();
  fileOptions.mockReset().mockResolvedValue(null);
  Object.assign(global, {
    ResizeObserver: class {
      observe = jest.fn();

      disconnect = jest.fn();

      unobserve = jest.fn();
    },
  });
  HTMLElement.prototype.scrollIntoView = jest.fn();
  Object.assign(window, { electron: { siteDeveloper: { files }, browser: { nativeMenu: fileOptions } } });
});
it('navigates folders, previews escaped text and returns to its folder', async () => {
  files.mockResolvedValueOnce({
    path: '',
    entries: [{ name: 'src', path: 'src', kind: 'folder' }],
  });
  render(
    <Theme>
      <DeveloperFiles sourceId="one" projectName="Project" />
    </Theme>,
  );
  const folder = await screen.findByRole('button', { name: 'src' });
  files.mockResolvedValueOnce({
    path: 'src',
    entries: [{ name: 'app.ts', path: 'src/app.ts', kind: 'file' }],
  });
  fireEvent.click(folder);
  const file = await screen.findByRole('button', { name: 'app.ts' });
  files.mockResolvedValueOnce({
    path: 'src/app.ts',
    file: {
      name: 'app.ts',
      path: 'src/app.ts',
      size: 10,
      text: '<script>hello</script>',
    },
  });
  fireEvent.click(file);
  expect(
    ((await screen.findByLabelText('Editor for app.ts')) as HTMLTextAreaElement)
      .value,
  ).toBe('<script>hello</script>');
  expect(localStorage.getItem('kudium-developer-file-wrap')).not.toBe('true');
  await chooseFileOption('Wrap long lines');
  expect(localStorage.getItem('kudium-developer-file-wrap')).toBe('true');
  expect(document.querySelector('.developer-file-preview script')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Back to folder' }));
  expect(screen.getByRole('button', { name: 'app.ts' })).toBeTruthy();
  expect(files).toHaveBeenCalledWith('one', {
    action: 'list',
    path: 'src',
    hidden: false,
  });
});
it('ignores a result after closing and displays actionable failures', async () => {
  files.mockRejectedValueOnce(new Error('Folder unavailable.'));
  const rendered = render(
    <Theme>
      <DeveloperFiles sourceId="one" projectName="Project" />
    </Theme>,
  );
  expect((await screen.findByRole('alert')).textContent).toContain(
    'Folder unavailable',
  );
  let finish!: (value: any) => void;
  files.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Refresh files' }));
  rendered.unmount();
  await act(async () => finish({ path: '', entries: [] }));
});

it('loads an expanded folder once and retries a failed branch without replacing the root', async () => {
  files.mockResolvedValueOnce({
    path: '',
    entries: [{ name: 'src', path: 'src', kind: 'folder' }],
  });
  render(
    <Theme>
      <DeveloperFiles sourceId="one" projectName="Project" />
    </Theme>,
  );
  files.mockRejectedValueOnce(new Error('Folder unavailable.'));
  fireEvent.click(await screen.findByRole('button', { name: 'src' }));
  const retry = await screen.findByRole('button', {
    name: 'Could not load. Retry',
  });
  files.mockResolvedValueOnce({
    path: 'src',
    entries: [{ name: 'app.ts', path: 'src/app.ts', kind: 'file' }],
  });
  fireEvent.click(retry);
  await screen.findByRole('button', { name: 'app.ts' });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(document.querySelector('.tree-status.selected')).toBeNull();
  expect(screen.getByRole('button', { name: 'Project' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'src' }));
  expect(screen.queryByRole('button', { name: 'app.ts' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'src' }));
  await screen.findByRole('button', { name: 'app.ts' });
  expect(files).toHaveBeenCalledTimes(3);
});

it('supports multiple selection and filters loaded descendants without previewing selected files', async () => {
  files.mockResolvedValueOnce({
    path: '',
    entries: [
      { name: 'src', path: 'src', kind: 'folder' },
      ...Array.from({ length: 9 }, (_, index) => ({
        name: `file-${index}.ts`,
        path: `file-${index}.ts`,
        kind: 'file',
      })),
    ],
  });
  render(
    <Theme>
      <DeveloperFiles sourceId="one" projectName="Project" />
    </Theme>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'file-0.ts' }), {
    ctrlKey: true,
  });
  fireEvent.click(screen.getByRole('button', { name: 'file-1.ts' }), {
    ctrlKey: true,
  });
  expect(
    document.querySelectorAll('[role="treeitem"][aria-selected="true"]').length,
  ).toBe(2);
  expect(files).toHaveBeenCalledTimes(1);
  files.mockResolvedValueOnce({
    path: 'src',
    entries: [{ name: 'app.ts', path: 'src/app.ts', kind: 'file' }],
  });
  fireEvent.click(screen.getByRole('button', { name: 'src' }));
  await screen.findByRole('button', { name: 'app.ts' });
  fireEvent.change(screen.getByRole('textbox', { name: 'Filter files' }), {
    target: { value: 'app.ts' },
  });
  expect(screen.getByRole('button', { name: 'app.ts' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'file-0.ts' })).toBeNull();
  fireEvent.change(screen.getByRole('textbox', { name: 'Filter files' }), {
    target: { value: 'absent' },
  });
  expect(screen.getByText('No matching files.')).toBeTruthy();
});

it('discards an unfinished folder load after refresh and fetches fresh children', async () => {
  const rootListing = {
    path: '',
    entries: [{ name: 'src', path: 'src', kind: 'folder' }],
  };
  files.mockResolvedValueOnce(rootListing);
  render(
    <Theme>
      <DeveloperFiles sourceId="one" projectName="Project" />
    </Theme>,
  );
  let finish!: (value: any) => void;
  files.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  fireEvent.click(await screen.findByRole('button', { name: 'src' }));
  await screen.findByRole('button', { name: 'Loading…' });
  files.mockResolvedValueOnce(rootListing);
  files.mockResolvedValueOnce({
    path: 'src',
    entries: [{ name: 'fresh.ts', path: 'src/fresh.ts', kind: 'file' }],
  });
  fireEvent.click(screen.getByRole('button', { name: 'Refresh files' }));
  await act(async () => {});
  await act(async () =>
    finish({
      path: 'src',
      entries: [{ name: 'stale.ts', path: 'src/stale.ts', kind: 'file' }],
    }),
  );
  await screen.findByRole('button', { name: 'fresh.ts' });
  expect(screen.queryByRole('button', { name: 'stale.ts' })).toBeNull();
  expect(files).toHaveBeenCalledTimes(4);
});

it('keeps unsaved edits on save failure, confirms closing and saves the expected version', async () => {
  files.mockResolvedValueOnce({
    path: '',
    entries: [{ name: 'edit.ts', path: 'edit.ts', kind: 'file' }],
  });
  render(
    <Theme>
      <DeveloperFiles sourceId="editable" projectName="Editing" />
    </Theme>,
  );
  const original = {
    name: 'edit.ts',
    path: 'edit.ts',
    size: 8,
    text: 'original',
    version: 'a'.repeat(64),
  };
  files.mockResolvedValueOnce({ path: 'edit.ts', file: original });
  fireEvent.click(await screen.findByRole('button', { name: 'edit.ts' }));
  const editor = (await screen.findByLabelText(
    'Editor for edit.ts',
  )) as HTMLTextAreaElement;
  expect(
    screen
      .getByRole('button', { name: 'Save' })
      .closest('.developer-files-toolbar'),
  ).toBe(
    screen
      .getByRole('button', { name: 'Back to folder' })
      .closest('.developer-files-toolbar'),
  );
  fireEvent.change(editor, { target: { value: 'my edits' } });
  files.mockRejectedValueOnce(Error('This file changed on disk.'));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  expect((await screen.findByRole('alert')).textContent).toContain(
    'changed on disk',
  );
  expect(editor.value).toBe('my edits');
  fireEvent.click(screen.getByRole('button', { name: 'Back to folder' }));
  expect(screen.queryByRole('button', { name: 'Close files' })).toBeNull();
  expect(screen.getByText('Save changes to edit.ts?')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  const updated = { ...original, text: 'my edits', version: 'b'.repeat(64) };
  files.mockResolvedValueOnce({ path: 'edit.ts', file: updated });
  editor.focus();
  act(() => {
    window.dispatchEvent(new Event('developer-save-file'));
  });
  await screen.findByText('Saved');
  expect(files).toHaveBeenLastCalledWith('editable', {
    action: 'save',
    path: 'edit.ts',
    text: 'my edits',
    version: original.version,
  });
  fireEvent.click(screen.getByRole('button', { name: 'Back to folder' }));
  expect(screen.queryByLabelText('Editor for edit.ts')).toBeNull();
});

it('recovers an unsaved draft after changing views and permits explicit discard', async () => {
  const original = {
    name: 'draft.ts',
    path: 'draft.ts',
    size: 8,
    text: 'original',
    version: 'c'.repeat(64),
  };
  files.mockImplementation(async (_source, request) =>
    request.action === 'list'
      ? {
          path: '',
          entries: [{ name: 'draft.ts', path: 'draft.ts', kind: 'file' }],
        }
      : { path: 'draft.ts', file: original },
  );
  const show = () =>
    render(
      <Theme>
        <DeveloperFiles sourceId="draft-recovery" projectName="Drafts" />
      </Theme>,
    );
  const first = show();
  fireEvent.click(await screen.findByRole('button', { name: 'draft.ts' }));
  fireEvent.change(await screen.findByLabelText('Editor for draft.ts'), {
    target: { value: 'draft edits' },
  });
  first.unmount();
  show();
  const editor = (await screen.findByLabelText(
    'Editor for draft.ts',
  )) as HTMLTextAreaElement;
  expect(editor.value).toBe('draft edits');
  await chooseFileOption('Discard unsaved edits');
  expect(editor.value).toBe('original');
});

it('restores expanded folders, selected file and open editor after reopening Files', async () => {
  const original = {
    name: 'app.ts',
    path: 'src/app.ts',
    size: 5,
    text: 'hello',
    version: 'd'.repeat(64),
  };
  files.mockImplementation(async (_source, request) => {
    if (request.action === 'preview')
      return { path: original.path, file: original };
    if (request.path === 'src')
      return {
        path: 'src',
        entries: [{ name: 'app.ts', path: 'src/app.ts', kind: 'file' }],
      };
    return {
      path: '',
      entries: [{ name: 'src', path: 'src', kind: 'folder' }],
    };
  });
  const show = () =>
    render(
      <Theme>
        <DeveloperFiles
          sourceId="remember"
          projectName="Remember"
          projectPath="/remember"
        />
      </Theme>,
    );
  const first = show();
  fireEvent.click(await screen.findByRole('button', { name: 'src' }));
  const file = await screen.findByRole('button', { name: 'app.ts' });
  await act(async () => new Promise((resolve) => setTimeout(resolve, 30)));
  fireEvent.click(file);
  await screen.findByLabelText('Editor for app.ts');
  first.unmount();
  show();
  expect(
    ((await screen.findByLabelText('Editor for app.ts')) as HTMLTextAreaElement)
      .value,
  ).toBe('hello');
  const restoredFile = await screen.findByRole('button', { name: 'app.ts' });
  await waitFor(() => expect(restoredFile.className).toContain('selected'));
  expect(
    screen
      .getByRole('button', { name: 'src' })
      .querySelector('.tree-chevron')
      ?.getAttribute('class'),
  ).toContain('open');
});

it('falls back to the project root when the remembered folder was removed', async () => {
  localStorage.setItem(
    'kudiumbrowser-file-position:removed:/removed',
    JSON.stringify({
      folder: 'deleted',
      expanded: [],
      selected: [],
      scroll: 0,
    }),
  );
  files.mockRejectedValueOnce(Error('Folder was removed.'));
  files.mockResolvedValueOnce({
    path: '',
    entries: [{ name: 'current.ts', path: 'current.ts', kind: 'file' }],
  });
  render(
    <Theme>
      <DeveloperFiles
        sourceId="removed"
        projectName="Removed"
        projectPath="/removed"
      />
    </Theme>,
  );
  await screen.findByRole('button', { name: 'current.ts' });
  expect(files).toHaveBeenNthCalledWith(1, 'removed', {
    action: 'list',
    path: 'deleted',
    hidden: false,
  });
  expect(files).toHaveBeenNthCalledWith(2, 'removed', {
    action: 'list',
    path: '',
    hidden: false,
  });
});

it('offers contextual file actions, copies the clicked path and creates files from the background menu', async () => {
  const nativeMenu = jest.fn();
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.assign(window.electron, { browser: { nativeMenu } });
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  files.mockImplementation(async (_source, request) =>
    request.action === 'list'
      ? {
          path: '',
          entries: [{ name: 'app.ts', path: 'app.ts', kind: 'file' }],
        }
      : request.action === 'create-file'
        ? { path: 'new.ts' }
        : {
            path: 'new.ts',
            file: {
              name: 'new.ts',
              path: 'new.ts',
              text: '',
              size: 0,
              version: 'e'.repeat(64),
            },
          },
  );
  render(
    <Theme>
      <DeveloperFiles
        sourceId="context"
        projectName="Context"
        projectPath="/project"
      />
    </Theme>,
  );
  const file = await screen.findByRole('button', { name: 'app.ts' });
  nativeMenu.mockImplementationOnce(
    async (items) =>
      items.find((item: any) => item.label === 'Copy absolute path').id,
  );
  fireEvent.contextMenu(file);
  await waitFor(() =>
    expect(writeText).toHaveBeenCalledWith('/project/app.ts'),
  );
  const labels = nativeMenu.mock.calls[0][0].map((item: any) => item.label);
  expect(labels).toEqual(
    expect.arrayContaining([
      'Reference in AI',
      'Open in sidebar',
      'Rename…',
      'Duplicate file…',
      'Move to Trash',
      'Open system terminal here',
    ]),
  );
  const referenced = jest.fn();
  window.addEventListener('kudiumbrowser-reference-project-file', referenced);
  nativeMenu.mockImplementationOnce(
    async (items) =>
      items.find((item: any) => item.label === 'Reference in AI').id,
  );
  fireEvent.contextMenu(file);
  await waitFor(() => expect(referenced).toHaveBeenCalledTimes(1));
  expect(referenced.mock.calls[0][0].detail).toEqual({
    sourceId: 'context',
    path: 'app.ts',
  });
  window.removeEventListener(
    'kudiumbrowser-reference-project-file',
    referenced,
  );
  expect(labels).not.toContain('Cut');
  expect(screen.queryByRole('button', { name: 'Close files' })).toBeNull();
  nativeMenu.mockImplementationOnce(
    async (items) => items.find((item: any) => item.label === 'New file…').id,
  );
  fireEvent.contextMenu(screen.getByLabelText('Files and folders'));
  fireEvent.change(await screen.findByRole('textbox', { name: 'Item name' }), {
    target: { value: 'new.ts' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'New file' }));
  await screen.findByLabelText('Editor for new.ts');
  expect(files).toHaveBeenCalledWith('context', {
    action: 'create-file',
    path: '',
    name: 'new.ts',
  });
});

it('opens a folder in a new inbuilt terminal tab and reveals the terminal', async () => {
  const onOpenTerminal = jest.fn();
  const nativeMenu = jest.fn(
    async (items) =>
      items.find((item: any) => item.label === 'Open in new terminal tab').id,
  );
  Object.assign(window.electron, { browser: { nativeMenu } });
  files.mockImplementation(async (_source, request) =>
    request.action === 'list'
      ? { path: '', entries: [{ name: 'src', path: 'src', kind: 'folder' }] }
      : { path: 'src', terminal: { open: true } },
  );
  render(
    <Theme>
      <DeveloperFiles
        sourceId="folder-terminal"
        projectName="Project"
        onOpenTerminal={onOpenTerminal}
      />
    </Theme>,
  );
  fireEvent.contextMenu(await screen.findByRole('button', { name: 'src' }));
  await waitFor(() => expect(onOpenTerminal).toHaveBeenCalledTimes(1));
  expect(files).toHaveBeenCalledWith('folder-terminal', {
    action: 'terminal-tab',
    path: 'src',
  });
});

it('cancels HTML dragging and hands the file to the native drag bridge', async () => {
  files.mockResolvedValueOnce({
    path: '',
    entries: [{ name: 'buy.png', path: 'buy.png', kind: 'file' }],
  });
  render(
    <Theme>
      <DeveloperFiles sourceId="one" projectName="Project" />
    </Theme>,
  );
  const row = await screen.findByRole('button', { name: 'buy.png' });
  const cancelUnknownSource = jest.fn((event: Event) => event.preventDefault());
  window.addEventListener('dragstart', cancelUnknownSource);
  const setData = jest.fn();
  files.mockResolvedValue({ path: 'buy.png' });
  fireEvent.pointerEnter(row);
  await waitFor(() =>
    expect(files).toHaveBeenCalledWith('one', {
      action: 'prepare-drag',
      path: 'buy.png',
    }),
  );
  try {
    expect(
      fireEvent.dragStart(row, {
        dataTransfer: { setData, effectAllowed: '' },
      }),
    ).toBe(false);
    expect(setData).not.toHaveBeenCalled();
    expect(files).toHaveBeenCalledWith('one', {
      action: 'drag',
      path: 'buy.png',
    });
    expect(cancelUnknownSource).not.toHaveBeenCalled();
    fireEvent.dragEnd(row);
  } finally {
    window.removeEventListener('dragstart', cancelUnknownSource);
  }
});

it('keeps the tree enabled and cached while loading a file preview', async () => {
  files.mockResolvedValueOnce({
    path: '',
    entries: [{ name: 'image.png', path: 'image.png', kind: 'file' }],
  });
  render(
    <Theme>
      <DeveloperFiles sourceId="one" projectName="Project" />
    </Theme>,
  );
  const file = await screen.findByRole('button', { name: 'image.png' });
  let finish!: (value: any) => void;
  files.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  fireEvent.click(file);
  expect((file as HTMLButtonElement).disabled).toBe(false);
  expect(screen.queryByText('Loading files…')).toBeNull();
  await act(async () =>
    finish({
      path: 'image.png',
      file: {
        name: 'image.png',
        path: 'image.png',
        size: 10,
        imageURL: 'data:image/png;base64,AA==',
      },
    }),
  );
  expect(screen.getByRole('button', { name: 'image.png' })).toBe(file);
  expect(document.activeElement).toBe(
    screen.getByLabelText('Preview of image.png'),
  );
  expect(document.activeElement).not.toBe(
    screen.getByRole('button', { name: 'Back to folder' }),
  );
  expect(
    files.mock.calls.filter(([, request]) => request.action === 'list'),
  ).toHaveLength(1);
});

it('keeps file browsing and wrap controls usable when preference storage is unavailable', async () => {
  const getItem = Storage.prototype.getItem;
  const setItem = Storage.prototype.setItem;
  const read = jest
    .spyOn(Storage.prototype, 'getItem')
    .mockImplementation(function (this: Storage, key) {
      if (
        key === 'kudium-developer-file-wrap' ||
        key === 'kudiumbrowser-appearance'
      )
        throw new DOMException('Storage unavailable', 'SecurityError');
      return getItem.call(this, key);
    });
  const write = jest
    .spyOn(Storage.prototype, 'setItem')
    .mockImplementation(function (this: Storage, key, value) {
      if (key === 'kudium-developer-file-wrap')
        throw new DOMException('Storage full', 'QuotaExceededError');
      return setItem.call(this, key, value);
    });
  try {
    files.mockResolvedValue({
      path: '',
      entries: [{ name: 'app.ts', path: 'app.ts', kind: 'file' }],
    });
    render(
      <Theme>
        <DeveloperFiles sourceId="blocked-storage" projectName="Project" />
      </Theme>,
    );
    const file = await screen.findByRole('button', { name: 'app.ts' });
    files.mockResolvedValue({
      path: '',
      file: {
        name: 'app.ts',
        path: 'app.ts',
        size: 18,
        text: 'const answer = 42;',
        version: 'one',
      },
    });
    fireEvent.click(file);
    await screen.findByRole('textbox', { name: 'Editor for app.ts' });
    await chooseFileOption('Wrap long lines');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'File options' })));
    expect(fileOptions.mock.calls.at(-1)?.[0].map((item: any) => item.label)).toContain('Disable line wrapping');
  } finally {
    read.mockRestore();
    write.mockRestore();
  }
});

it('uses one compact filter toolbar at the project root and keeps folder expansion', async () => {
  files.mockResolvedValue({
    path: '',
    entries: [{ name: 'src', path: 'src', kind: 'folder' }],
  });
  render(
    <Theme>
      <DeveloperFiles sourceId="compact" projectName="Example" compactHeader />
    </Theme>,
  );
  await screen.findByRole('textbox', { name: 'Filter files' });
  expect(
    screen.queryByRole('navigation', { name: 'Browse project folders' }),
  ).toBeNull();
  expect(screen.getAllByRole('textbox', { name: 'Filter files' })).toHaveLength(
    1,
  );
  files.mockResolvedValue({ path: 'src', entries: [] });
  fireEvent.click(await screen.findByRole('button', { name: 'src' }));
  await screen.findByText('Empty folder');
  expect(files).toHaveBeenCalledWith('compact', {
    action: 'list',
    path: 'src',
    hidden: false,
  });
  expect(screen.getAllByRole('textbox', { name: 'Filter files' })).toHaveLength(
    1,
  );
});

it('edits a Git-selected working file without scanning folders, using versioned Save', async () => {
  files.mockResolvedValue({
    path: 'nested/src/edit.ts',
    file: {
      name: 'edit.ts',
      path: 'nested/src/edit.ts',
      text: 'const value = 1;',
      size: 16,
      version: 'reviewed',
    },
  });
  render(
    <Theme>
      <DeveloperFiles
        sourceId="git-edit"
        projectName="Project"
        previewOnly
        openFileRequest={{ path: 'nested/src/edit.ts', token: 1 }}
      />
    </Theme>,
  );
  const editor = await screen.findByLabelText('Editor for edit.ts');
  expect(
    files.mock.calls.every(([, request]) => request.action === 'preview'),
  ).toBe(true);
  expect(screen.queryByRole('button', { name: 'Back to folder' })).toBeNull();
  expect(screen.queryByLabelText('Files and folders')).toBeNull();
  fireEvent.change(editor, { target: { value: 'const value = 2;' } });
  fireEvent.keyDown(editor, { key: 's', metaKey: true });
  await waitFor(() =>
    expect(files).toHaveBeenCalledWith(
      'git-edit',
      expect.objectContaining({
        action: 'save',
        path: 'nested/src/edit.ts',
        version: 'reviewed',
        text: 'const value = 2;',
      }),
    ),
  );
});

it('reveals and focuses Git source requests through collapsed parents, including repeated requests', async () => {
  const listings: Record<string, any[]> = {
    '': [
      { name: 'src', path: 'src', kind: 'folder' },
      { name: 'other', path: 'other', kind: 'folder' },
      { name: '.gitignore', path: '.gitignore', kind: 'file' },
    ],
    src: [{ name: 'nested', path: 'src/nested', kind: 'folder' }],
    'src/nested': ['first.ts', 'second.ts'].map(name => ({
      name, path: `src/nested/${name}`, kind: 'file',
    })),
  };
  files.mockImplementation(async (_source, request) => request.action === 'preview'
    ? { path: request.path, file: {
      name: request.path.split('/').pop(), path: request.path,
      text: 'source', size: 6, version: 'reviewed',
    } }
    : { path: request.path, entries: (listings[request.path] || [])
      .filter(entry => request.hidden || !entry.name.startsWith('.')) });
  const show = (request?: { path: string; token: number }) => (
    <Theme><DeveloperFiles sourceId="jump-source" projectName="Project"
      openFileRequest={request} /></Theme>
  );
  const view = render(show());
  await screen.findByRole('button', { name: 'src' });
  const verify = async (name: string) => {
    await screen.findByRole('button', { name });
    await waitFor(() => {
      const row = screen.getByRole('button', { name });
      expect(row.className).toContain('selected');
      expect(row.className).toContain('tree-focused');
      expect(row.closest('[role="treeitem"]')?.contains(document.activeElement)).toBe(true);
    });
    await screen.findByLabelText(`Editor for ${name}`);
    expect(document.querySelector('.developer-files-content')?.getAttribute('data-source-reveal')).toBe('true');
  };
  view.rerender(show({ path: 'src/nested/first.ts', token: 1 }));
  await verify('first.ts');
  view.rerender(show({ path: 'src/nested/second.ts', token: 2 }));
  await verify('second.ts');
  view.rerender(show({ path: 'src/nested/first.ts', token: 3 }));
  await verify('first.ts');
  view.rerender(show({ path: '.gitignore', token: 4 }));
  await verify('.gitignore');
  expect(files).toHaveBeenCalledWith('jump-source', expect.objectContaining({
    action: 'list', path: '', hidden: true,
  }));
  expect(files.mock.calls.some(([, request]) => request.path === 'other')).toBe(false);
});

it('ignores an older source jump when its directory load completes after a newer request', async () => {
  let completeOld!: (result: any) => void;
  files.mockImplementation(async (_source, request) => {
    if (request.action === 'preview') return { path: request.path, file: {
      name: request.path, path: request.path, text: 'source', size: 6, version: 'reviewed',
    } };
    return { path: '', entries: ['old.ts', 'new.ts'].map(name => ({ name, path: name, kind: 'file' })) };
  });
  files.mockImplementationOnce(() => new Promise(resolve => { completeOld = resolve; }));
  const show = (path: string, token: number) => <Theme>
    <DeveloperFiles sourceId="cancel-jump" projectName="Project" openFileRequest={{ path, token }} />
  </Theme>;
  const view = render(show('old.ts', 1));
  view.rerender(show('new.ts', 2));
  await screen.findByLabelText('Editor for new.ts');
  await act(async () => { completeOld({ path: '', entries: [] }); });
  expect(screen.queryByLabelText('Editor for old.ts')).toBeNull();
  expect(files.mock.calls.some(([, request]) => request.action === 'preview' && request.path === 'old.ts')).toBe(false);
});

it('retries the current directory after same-folder relinking without remounting', async () => {
  files.mockRejectedValueOnce(new Error('EPERM: blocked'));
  const view = render(
    <Theme>
      <DeveloperFiles
        sourceId="retry-same-folder"
        projectName="Downloads"
        refreshToken={0}
      />
    </Theme>,
  );
  await screen.findByRole('alert');
  files.mockResolvedValue({
    path: '',
    entries: [{ name: 'restored.ts', path: 'restored.ts', kind: 'file' }],
  });
  view.rerender(
    <Theme>
      <DeveloperFiles
        sourceId="retry-same-folder"
        projectName="Downloads"
        refreshToken={1}
      />
    </Theme>,
  );
  await screen.findByRole('button', { name: 'restored.ts' });
  expect(screen.queryByRole('alert')).toBeNull();
});
