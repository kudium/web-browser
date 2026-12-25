import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import * as filesView from '../components/UI/DeveloperFiles';
import { DeveloperProjectSection } from '../components/UI/DeveloperProjectSection';

const linked = {
  name: 'Example',
  path: '/workspace/example',
  available: true,
  repository: 'https://github.com/example/project',
};
const project = jest.fn();
const editors = jest.fn().mockResolvedValue({
  editors: [{ id: '/Applications/WebStorm.app', name: 'WebStorm' }],
  preferred: '/Applications/WebStorm.app',
});
beforeAll(() => {
  Object.assign(window, {
    PointerEvent: MouseEvent,
    ResizeObserver: class {
      observe = jest.fn();

      unobserve = jest.fn();

      disconnect = jest.fn();
    },
  });
  Object.assign(HTMLElement.prototype, {
    hasPointerCapture: () => false,
    setPointerCapture: jest.fn(),
    releasePointerCapture: jest.fn(),
    scrollIntoView: jest.fn(),
  });
});
beforeEach(() => {
  jest.clearAllMocks();
  project.mockReset();
  Object.assign(window, {
    electron: {
      siteDeveloper: {
        project,
        editors,
        scripts: jest.fn().mockResolvedValue({ scripts: [] }),
        files: jest.fn().mockResolvedValue({ path: '', entries: [] }),
      },
    },
  });
});
it('links on demand, opens the project terminal and displays actionable errors', async () => {
  project.mockResolvedValue(null);
  render(
    <Theme>
      <DeveloperProjectSection sourceId="one" active />
    </Theme>,
  );
  await screen.findByRole('button', { name: 'Link Folder' });
  project.mockResolvedValue(linked);
  fireEvent.click(screen.getByRole('button', { name: 'Link Folder' }));
  await screen.findByRole('button', { name: 'Terminal' });
  expect(project).toHaveBeenCalledWith('one', 'link', undefined);
  project.mockRejectedValueOnce(
    new Error(
      "Error invoking remote method 'site-developer-project': Error: Terminal is unavailable.",
    ),
  );
  fireEvent.pointerDown(
    screen.getByRole('button', { name: 'Project options' }),
    {
      button: 0,
      ctrlKey: false,
    },
  );
  fireEvent.click(
    await screen.findByRole('menuitem', { name: 'Open system terminal' }),
  );
  await screen.findByRole('alert');
  expect(project).toHaveBeenCalledWith('one', 'terminal', undefined);
  expect(screen.getByRole('alert').textContent).toBe(
    'Terminal is unavailable.',
  );
});
it('does not reveal a previous group when a request finishes after switching groups', async () => {
  let finish: (value: typeof linked) => void = () => {};
  project
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    )
    .mockResolvedValue(null);
  const view = render(
    <Theme>
      <DeveloperProjectSection sourceId="one" active />
    </Theme>,
  );
  view.rerender(
    <Theme>
      <DeveloperProjectSection sourceId="two" active />
    </Theme>,
  );
  await screen.findByRole('button', { name: 'Link Folder' });
  await act(async () => finish(linked));
  await waitFor(() => expect(screen.queryByText('Example')).toBeNull());
});
it('lists installed editors and opens the chosen editor instead of assuming VS Code', async () => {
  project.mockResolvedValue(linked);
  render(
    <Theme>
      <DeveloperProjectSection sourceId="one" active view="files" />
    </Theme>,
  );
  const button = await screen.findByRole('button', { name: 'Editor' });
  expect(editors).not.toHaveBeenCalled();
  expect(button.closest('.developer-project-launchers')).not.toBeNull();
  fireEvent.pointerDown(button, { button: 0, ctrlKey: false });
  expect(editors).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Find editors' }));
  await waitFor(() => expect(editors).toHaveBeenCalledTimes(1));
  fireEvent.click(
    await screen.findByRole('menuitemcheckbox', { name: 'WebStorm' }),
  );
  await waitFor(() =>
    expect(project).toHaveBeenCalledWith(
      'one',
      'editor',
      '/Applications/WebStorm.app',
    ),
  );
});
it('offers an embedded terminal without launching an external app', async () => {
  project.mockResolvedValue(linked);
  const open = jest.fn();
  render(
    <Theme>
      <DeveloperProjectSection sourceId="one" active onOpenTerminal={open} />
    </Theme>,
  );
  const button = await screen.findByRole('button', { name: 'Terminal' });
  fireEvent.click(button);
  expect(screen.queryByRole('menu')).toBeNull();
  expect(open).toHaveBeenCalledTimes(1);
  expect(project).not.toHaveBeenCalledWith('one', 'terminal', undefined);
});
it('shows and copies the current group AI alias beneath the project name', async () => {
  project.mockResolvedValue(linked);
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  render(
    <Theme>
      <DeveloperProjectSection
        sourceId="alias-group"
        active
        aiAlias="example-project"
      />
    </Theme>,
  );
  const copy = await screen.findByRole('button', {
    name: 'Copy AI alias @example-project',
  });
  expect(
    screen.getByText('@example-project').closest('.developer-project-copy')
      ?.textContent,
  ).toContain('Example');
  fireEvent.click(copy);
  await waitFor(() =>
    expect(writeText).toHaveBeenCalledWith('@example-project'),
  );
  await waitFor(() => expect(copy.getAttribute('title')).toBe('Copied'));
});
it('opens Files on demand, toggles through the Files tab and resets browsing after changing groups', async () => {
  project.mockResolvedValue(linked);
  const files = jest.fn().mockResolvedValue({ path: '', entries: [] });
  Object.assign(window.electron.siteDeveloper, { files });
  const rendered = render(
    <Theme>
      <DeveloperProjectSection sourceId="one" active />
    </Theme>,
  );
  const action = await screen.findByRole('button', { name: 'Files' });
  expect(files).not.toHaveBeenCalled();
  fireEvent.click(action);
  await screen.findByRole('region', { name: 'Project files' });
  expect(files).toHaveBeenCalledWith('one', {
    action: 'list',
    path: '',
    hidden: false,
  });
  expect(screen.queryByRole('button', { name: 'Close files' })).toBeNull();
  fireEvent.click(action);
  expect(screen.queryByRole('region', { name: 'Project files' })).toBeNull();
  fireEvent.click(action);
  await screen.findByRole('region', { name: 'Project files' });
  rendered.rerender(
    <Theme>
      <DeveloperProjectSection sourceId="two" active />
    </Theme>,
  );
  await waitFor(() =>
    expect(screen.queryByRole('region', { name: 'Project files' })).toBeNull(),
  );
});

it('shows the already-linked folder in group settings and opens Developer without workspace controls', async () => {
  project.mockResolvedValue(linked);
  const open = jest.fn();
  const submitted = jest.fn();
  render(
    <Theme>
      <form onSubmit={submitted}>
        <DeveloperProjectSection
          sourceId="one"
          active
          settingsOnly
          onOpenDeveloper={open}
        />
      </form>
    </Theme>,
  );
  await screen.findByText('Example');
  expect(
    screen.getByRole('navigation', { name: 'Project directory' }).title,
  ).toBe(linked.path);
  expect(screen.queryByRole('button', { name: 'Files' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Terminal' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Open Developer' }));
  expect(open).toHaveBeenCalledTimes(1);
  expect(submitted).not.toHaveBeenCalled();
});

it('links a project directly from group settings and displays the resulting folder', async () => {
  project.mockResolvedValue(null);
  const submitted = jest.fn();
  render(
    <Theme>
      <form onSubmit={submitted}>
        <DeveloperProjectSection sourceId="one" active settingsOnly />
      </form>
    </Theme>,
  );
  await screen.findByRole('button', { name: 'Link Folder' });
  project.mockResolvedValue(linked);
  fireEvent.click(screen.getByRole('button', { name: 'Link Folder' }));
  await screen.findByText('Example');
  expect(project).toHaveBeenCalledWith('one', 'link', undefined);
  expect(submitted).not.toHaveBeenCalled();
});

it('picks up a project linked elsewhere without waiting for window focus', async () => {
  let changed = () => {};
  Object.assign(window.electron.siteDeveloper, {
    onPagesChanged: (listener: () => void) => {
      changed = listener;
      return () => {};
    },
  });
  project.mockResolvedValue(null);
  render(
    <Theme>
      <DeveloperProjectSection sourceId="one" active />
    </Theme>,
  );
  await screen.findByRole('button', { name: 'Link Folder' });
  project.mockResolvedValue(linked);
  act(() => changed());
  await screen.findByText('Example');
  expect(screen.queryByRole('button', { name: 'Link Folder' })).toBeNull();
});

it('isolates a file-view crash, retries it and lets the user return to pages', async () => {
  project.mockResolvedValue(linked);
  const failedView = jest
    .spyOn(filesView, 'DeveloperFiles')
    .mockImplementation(() => {
      throw new Error('File view fixture failed');
    });
  const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    render(
      <Theme>
        <DeveloperProjectSection sourceId="one" active />
      </Theme>,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Files' }));
    await screen.findByText('Project files could not be displayed');
    expect(screen.getByRole('button', { name: 'Terminal' })).toBeTruthy();
    expect(screen.queryByText('Browser could not be displayed')).toBeNull();
    failedView.mockImplementation(() => <div>Recovered file view</div>);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Recovered file view');
    fireEvent.click(screen.getByRole('button', { name: 'Files' }));
    failedView.mockImplementation(() => {
      throw new Error('File view fixture failed');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Files' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Return to pages' }),
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      screen
        .getByRole('button', { name: 'Files' })
        .getAttribute('aria-expanded'),
    ).toBe('false');
  } finally {
    failedView.mockRestore();
    logged.mockRestore();
  }
});

it('keeps project warnings compact and offers the existing folder review action', async () => {
  const notice =
    'The configuration changed outside Kudium. Link the folder again to review it.';
  project.mockResolvedValue({ ...linked, instructionsNotice: notice });
  render(
    <Theme>
      <DeveloperProjectSection sourceId="one" active view="files" />
    </Theme>,
  );
  const warning = await screen.findByRole('button', {
    name: 'Project needs attention',
  });
  expect(screen.queryByText(notice)).toBeNull();
  expect(
    screen.queryByRole('navigation', { name: 'Project directory' }),
  ).toBeNull();
  const calls = project.mock.calls.length;
  fireEvent.click(warning);
  await screen.findByText(notice);
  expect(project).toHaveBeenCalledTimes(calls);
  fireEvent.click(screen.getByRole('button', { name: 'Review folder…' }));
  await waitFor(() =>
    expect(project).toHaveBeenLastCalledWith('one', 'link', undefined),
  );
  expect(screen.getByRole('region', { name: 'Project files' })).toBeTruthy();
});

it('offers system privacy settings and Retry for blocked folder access', async () => {
  const blocked = {
    ...linked,
    folderAccessBlocked: true,
    permissionsSettingsAvailable: true,
    instructionsNotice: 'Folder access is blocked.',
  };
  project.mockResolvedValue(blocked);
  render(
    <Theme>
      <DeveloperProjectSection sourceId="access-recovery" active />
    </Theme>,
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Project needs attention' }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Open System Settings' }),
  );
  await waitFor(() =>
    expect(project).toHaveBeenCalledWith(
      'access-recovery',
      'folder-permissions',
      undefined,
    ),
  );
  project.mockResolvedValue(linked);
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Project needs attention' }),
    ).toBeNull(),
  );
  expect(project).not.toHaveBeenCalledWith(
    'access-recovery',
    'link',
    undefined,
  );
});

it('keeps the editor chooser in the rail and reuses loaded editors on reopening', async () => {
  project.mockResolvedValue(linked);
  const view = render(
    <Theme>
      <DeveloperProjectSection sourceId="files-editor" active view="pages" />
    </Theme>,
  );
  await screen.findByRole('button', { name: 'Terminal' });
  expect(screen.getByRole('button', { name: 'Editor' }).closest('.developer-files-toolbar')).toBeNull();
  expect(editors).not.toHaveBeenCalled();
  view.rerender(
    <Theme>
      <DeveloperProjectSection sourceId="files-editor" active view="files" />
    </Theme>,
  );
  const button = await screen.findByRole('button', { name: 'Editor' });
  fireEvent.pointerDown(button, { button: 0, ctrlKey: false });
  expect(editors).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Find editors' }));
  await screen.findByRole('menuitemcheckbox', { name: 'WebStorm' });
  fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  fireEvent.pointerDown(button, { button: 0, ctrlKey: false });
  await screen.findByRole('menuitemcheckbox', { name: 'WebStorm' });
  expect(editors).toHaveBeenCalledTimes(1);
});

it('keeps folder management in the Files options without eager project actions', async () => {
  project.mockResolvedValue(linked);
  const nativeMenu = jest.fn().mockResolvedValue(null);
  Object.assign(window.electron, { browser: { nativeMenu } });
  const view = render(<Theme><DeveloperProjectSection sourceId="files-menu" active view="files" /></Theme>);
  await screen.findByRole('button', { name: 'File options' });
  await waitFor(() => expect(screen.getByRole('button', { name: 'File options' })).not.toBeDisabled());
  project.mockClear();
  fireEvent.click(screen.getByRole('button', { name: 'File options' }));
  await waitFor(() => expect(nativeMenu).toHaveBeenCalled());
  const menu = nativeMenu.mock.calls[0][0];
  for (const label of ['Show folder', 'Change folder…', 'Unlink project']) expect(menu.some((item: { label: string }) => item.label === label)).toBe(true);
  expect(project).not.toHaveBeenCalled();
  view.rerender(<Theme><DeveloperProjectSection sourceId="files-menu" active view="pages" /></Theme>);
  fireEvent.pointerDown(screen.getByRole('button', { name: 'Project options' }), { button: 0, ctrlKey: false });
  expect(await screen.findByRole('menuitem', { name: 'Open system terminal' })).toBeVisible();
  expect(screen.queryByRole('menuitem', { name: 'Change folder…' })).toBeNull();
  expect(screen.queryByRole('menuitem', { name: 'Unlink project' })).toBeNull();
});

it('opens knowledge in the existing file editor and repository URLs only after selection', async () => {
  const files = jest.spyOn(filesView, 'DeveloperFiles').mockImplementation(props => <div data-testid="linked-file">{props.openFileRequest?.path}</div>);
  try {
    project.mockResolvedValue({ ...linked, links: [
      { id: 'file:kudium.workspace.json', label: 'kudium.workspace.json', path: 'kudium.workspace.json' },
      { id: 'file:.kudium/project.md', label: 'Project knowledge', path: '.kudium/project.md' },
      { id: 'repository:services/api', label: 'services/api', url: 'https://github.com/example/api' },
    ] });
    const rendered = render(<Theme><DeveloperProjectSection sourceId="project-links" active /></Theme>);
    const trigger = await screen.findByRole('button', { name: 'Project links' });
    project.mockClear();
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    await screen.findByRole('menuitem', { name: 'kudium.workspace.json' });
    expect(project).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('menuitem', { name: 'services/api' }));
    await waitFor(() => expect(project).toHaveBeenCalledWith('project-links', 'open-link', 'repository:services/api'));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Project knowledge' }));
    expect(await screen.findByTestId('linked-file')).toHaveTextContent('.kudium/project.md');
    expect(project).not.toHaveBeenCalledWith('project-links', 'open-link', 'file:.kudium/project.md');
    rendered.unmount();
  } finally { files.mockRestore(); }
});

it('uses the existing project action for a managed folder without opening a picker',async()=>{
  project.mockResolvedValue(null);
  render(<Theme><DeveloperProjectSection sourceId="managed" active settingsOnly /></Theme>);
  const workspace = await screen.findByRole('button',{name:'Use Kudium Workspace'});
  project.mockResolvedValue({...linked,managed:true,name:'Kudium Workspace'});
  fireEvent.click(workspace);
  await screen.findByText('Kudium Workspace');
  expect(project).toHaveBeenCalledWith('managed','workspace',undefined);
  expect(project).not.toHaveBeenCalledWith('managed','link',undefined);
});

it('retains an unsaved editor through hiding and revalidates the folder on return', async () => {
  const files = jest.spyOn(filesView, 'DeveloperFiles').mockImplementation(() =>
    <textarea aria-label="Editor draft" defaultValue="" />
  );
  project.mockResolvedValue(linked);
  const panel = (active: boolean) => (
    <Theme>
      <DeveloperProjectSection sourceId="retained" active={active} view="files" />
    </Theme>
  );
  try {
    const view = render(panel(true));
    const editor = await screen.findByLabelText('Editor draft');
    fireEvent.change(editor, { target: { value: 'Unsaved work' } });
    view.rerender(panel(false));
    expect(screen.getByLabelText('Editor draft')).toBe(editor);
    expect(project).toHaveBeenCalledTimes(1);
    await act(async () => view.rerender(panel(true)));
    expect(project).toHaveBeenCalledTimes(2);
    expect(screen.getByLabelText('Editor draft')).toBe(editor);
    expect(editor).toHaveValue('Unsaved work');
    view.rerender(panel(false));
    project.mockResolvedValue(null);
    await act(async () => view.rerender(panel(true)));
    expect(screen.queryByLabelText('Editor draft')).toBeNull();
  } finally {
    files.mockRestore();
  }
});
