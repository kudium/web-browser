import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AIEngineProjectNotice } from '../components/UI/AIEngineProjectNotice';
import { bindAIEngineProject } from '../browser/aiEngines';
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
  expect(screen.getByText('Project required')).toBeTruthy();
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

test('breadcrumb shows the last folder segments and opens existing controls without running a folder action',()=>{
  const choose=jest.fn();render(<AIEngineProjectNotice {...props} breadcrumb onChooseGroup={choose} snapshot={{...props.snapshot,project:{...project,breadcrumbs:[{name:'~',path:'/'},{name:'workspace',path:'/workspace'},{name:'Atlas',path:'/workspace/Atlas'}]}}}/>);
  expect(screen.getByRole('button').textContent).toBe('workspace / Atlas');fireEvent.click(screen.getByRole('button'));expect(choose).toHaveBeenCalledWith(false);expect(window.electron.siteDeveloper.project).not.toHaveBeenCalled();
});
