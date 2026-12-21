import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AIEngineProjectNotice } from '../components/UI/AIEngineProjectNotice';
import { bindAIEngineProject, engineWorkspaceMismatch, browserWorkspaceId } from '../browser/aiEngines';
import { developerProjectStore } from '../browser/developerProjectStore';
const project = { name: 'Atlas', path: '/atlas', available: true };
const props = {
  sourceId: 'source',
  groupId: 'group',
  engineName: 'T3 Code',
  snapshot: { project: null, loading: false, error: undefined },
  disabled: false,
};
beforeEach(() => {
  window.electron = {
    siteDeveloper: { project: jest.fn(async () => project) },
  } as any;
});
test('links through the existing Developer picker and publishes the shared project state', async () => {
  const set = jest.spyOn(developerProjectStore, 'set');
  render(<AIEngineProjectNotice {...props} />);
  expect(screen.getByText('Kudium Workspace')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Link project folder' }));
  await waitFor(() => expect(set).toHaveBeenCalledWith('source', project));
  expect(window.electron.siteDeveloper.project).toHaveBeenCalledWith(
    'source',
    'link',
  );
  set.mockRestore();
});
test('shows project name and offers reconnect for an unavailable folder', () => {
  const { rerender } = render(
    <AIEngineProjectNotice
      {...props}
      engineName="OpenCode"
      snapshot={{ ...props.snapshot, project }}
    />,
  );
  expect(screen.getByText('Atlas')).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Change project folder' }),
  ).toBeTruthy();
  rerender(
    <AIEngineProjectNotice
      {...props}
      snapshot={{
        ...props.snapshot,
        project: { ...project, available: false },
      }}
    />,
  );
  expect(screen.getByText('Folder unavailable')).toBeTruthy();
  expect(
    screen.getByRole('button', { name: 'Link project folder' }),
  ).toBeTruthy();
});
test('All groups action opens the existing group picker before linking', () => {
  const choose = jest.fn();
  render(
    <AIEngineProjectNotice {...props} groupId={null} onChooseGroup={choose} />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Link project folder' }));
  expect(choose).toHaveBeenCalledWith(true);
  expect(window.electron.siteDeveloper.project).not.toHaveBeenCalled();
});
test('a stale folder picker completion cannot update a newly selected project', async () => {
  let finish!: (value: any) => void;
  (window.electron.siteDeveloper.project as jest.Mock).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const set = jest.spyOn(developerProjectStore, 'set');
  const { rerender } = render(<AIEngineProjectNotice {...props} />);
  fireEvent.click(screen.getByRole('button'));
  rerender(<AIEngineProjectNotice {...props} sourceId="other" />);
  finish(project);
  await waitFor(() =>
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(
      false,
    ),
  );
  expect(set).not.toHaveBeenCalled();
  set.mockRestore();
});
test('existing chats keep their bound group and root', () => {
  const binding = { groupId: 'group', root: '/atlas', name: 'Atlas' };
  expect(bindAIEngineProject(binding, { ...binding, name: 'Renamed' })).toBe(
    binding,
  );
  expect(() =>
    bindAIEngineProject(binding, { ...binding, groupId: 'other' }),
  ).toThrow('belongs to Atlas');
  expect(() =>
    bindAIEngineProject(binding, { ...binding, root: '/other' }),
  ).toThrow('belongs to Atlas');
  render(
    <AIEngineProjectNotice
      {...props}
      binding={binding}
      groupId="other"
      snapshot={{ ...props.snapshot, project }}
    />,
  );
  expect(screen.getByText(/Chat uses Atlas/)).toBeTruthy();
});

test('the composer opens the linked folder and shows the absolute path on hover', async () => {
  const choose = jest.fn();
  const linked = {
    ...project, path: '/Users/test/workspace/Atlas',
    breadcrumbs: [{name:'workspace',path:'/Users/test/workspace'},{name:'Atlas',path:'/Users/test/workspace/Atlas'}],
  };
  render(<AIEngineProjectNotice {...props} breadcrumb onChooseGroup={choose}
    snapshot={{...props.snapshot, project:linked}} />);
  const button = screen.getByRole('button', {name: 'Open workspace / Atlas in Finder'});
  expect(button.title).toBe(linked.path);
  expect(button.textContent).toBe('workspace / Atlas');
  fireEvent.click(button);
  expect(window.electron.siteDeveloper.project).toHaveBeenCalledWith('source', 'folder');
  expect(choose).not.toHaveBeenCalled();
  await waitFor(() => expect(button.hasAttribute('disabled')).toBe(false));
});

test('an unavailable folder keeps the scope picker, and open failures are reported', async () => {
  const choose = jest.fn();
  const report = jest.fn();
  const shared = {...props, breadcrumb:true, onChooseGroup:choose, onOpenError:report};
  const {rerender} = render(<AIEngineProjectNotice {...shared} snapshot={{...props.snapshot, project:{...project,available:false}}} />);
  fireEvent.click(screen.getByRole('button'));
  expect(choose).toHaveBeenCalledWith(false);
  rerender(<AIEngineProjectNotice {...shared} snapshot={{...props.snapshot,project}} />);
  jest.mocked(window.electron.siteDeveloper.project).mockRejectedValueOnce(new Error('Folder missing'));
  fireEvent.click(screen.getByRole('button'));
  await waitFor(() => expect(report).toHaveBeenCalledWith(new Error('Folder missing')));
});

test('managed chats stay in their original scope across linking and engine changes', () => {
  const binding = {groupId:browserWorkspaceId,root:'/browser/chats/one',name:'Kudium Workspace',managed:true};
  expect(engineWorkspaceMismatch(binding,null,null)).toBe(false);
  expect(engineWorkspaceMismatch(binding,'other',null)).toBe(true);
  const group = {...binding,groupId:'group'};
  expect(engineWorkspaceMismatch(group,'group',null)).toBe(false);
  expect(engineWorkspaceMismatch(group,'group',{path:'/group/Files',managed:true})).toBe(false);
  expect(engineWorkspaceMismatch(group,'group',project)).toBe(true);
});

test.each([null, 'unlinked'])('opens the managed folder for scope %s even during a turn', async groupId => {
  const path = '/profile/Kudium Workspace';
  const managedWorkspace = jest.fn().mockResolvedValue({path});
  Object.assign(window.electron, {browser:{managedWorkspace}});
  const choose = jest.fn();
  render(<AIEngineProjectNotice {...props} groupId={groupId} breadcrumb disabled onChooseGroup={choose} />);
  const button = await screen.findByTitle(path);
  fireEvent.click(button);
  await waitFor(() => expect(managedWorkspace).toHaveBeenCalledWith('open'));
  expect(choose).not.toHaveBeenCalled();
  expect(window.electron.siteDeveloper.project).not.toHaveBeenCalled();
});
