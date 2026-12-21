import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ActionSuggestions } from '../components/UI/ActionSuggestions';
import { TodayTodos } from '../components/UI/TodoList';
import { localDay } from '../browser/todos';

const fallback = jest.fn();
jest.mock('../components/UI/BrowserRecommendations', () => ({
  BrowserRecommendations: () => { fallback(); return <div>Discover</div>; },
}));
const task = (title: string, scope?: string) => ({
  id: title, noteId: 'note', title, scope, today: localDay(),
});
function fixture() {
  fallback.mockClear();
  const pending = new Map<string, (items: unknown[]) => void>();
  const request = jest.fn(({ action, scope, groupId }) =>
    new Promise(resolve => pending.set(scope ?? groupId, resolve)));
  let lock = () => {};
  let change = () => {};
  Object.assign(window, { electron: {
    passwordManager: request,
    onPasswordManagerLock: (fn: () => void) => { lock = fn; },
    onTodosChanged: (fn: () => void) => { change = fn; },
  } });
  const card = (id: string) => <ActionSuggestions groupId={id} scope={'group:' + id} onMarketplace={() => true} />;
  const view = render(card('a'));
  return {
    go: (id: string) => view.rerender(card(id)),
    resolve: async (key: string, items: unknown[] = []) => {
      await act(async () => { pending.get(key)!(items); });
    },
    lock: () => act(() => { lock(); }),
    change: () => act(() => { change(); }),
    request,
  };
}

test('a browser-wide task stays mounted while groups load in either order', async () => {
  const view = fixture();
  await view.resolve('group:a', [task('Shared')]);
  await view.resolve('a');
  const title = screen.getByText('Shared');
  view.go('b');
  await view.resolve('b');
  expect(screen.getByText('Shared')).toBe(title);
  await view.resolve('group:b', [task('Shared')]);
  expect(screen.getByText('Shared')).toBe(title);
  expect(fallback).not.toHaveBeenCalled();
});

test('no interim recommendation, stale group action or late result during rapid switching', async () => {
  const view = fixture();
  await view.resolve('a');
  await view.resolve('group:a', [task('Private A', 'group:a')]);
  view.go('b');
  expect(screen.queryByText('Private A')).toBeNull();
  expect(screen.queryByLabelText('Complete')).toBeNull();
  view.go('c');
  await view.resolve('group:b', [task('Late', 'group:b')]);
  await view.resolve('b');
  await view.resolve('group:c');
  expect(screen.queryByText('Late')).toBeNull();
  expect(fallback).not.toHaveBeenCalled();
  await view.resolve('c');
  const recommendation = screen.getByText('Discover');
  view.go('d');
  expect(screen.getByText('Discover')).toBe(recommendation);
});

test('revisits restore the right group immediately and changes and locks invalidate earlier results', async () => {
  const view = fixture();
  await view.resolve('group:a', [task('Private A', 'group:a')]);
  await view.resolve('a');
  view.go('b');
  await view.resolve('group:b', [task('Private B', 'group:b')]);
  await view.resolve('b');
  view.go('a');
  expect(screen.getByText('Private A')).toBeInTheDocument();
  expect(view.request.mock.calls.filter(([req]) => req.scope === 'group:a')).toHaveLength(1);
  view.change();
  view.go('b');
  expect(screen.queryByText('Private B')).toBeNull();
  await view.resolve('group:b', [task('New B', 'group:b')]);
  view.lock();
  expect(screen.queryByText('New B')).toBeNull();
});

test('leaving during a refresh never makes a stale result a cache hit', async () => {
  const view = fixture();
  await view.resolve('group:a', [task('Old', 'group:a')]);
  view.change();
  expect(screen.getByText('Old')).toBeInTheDocument();
  view.go('b');
  view.go('a');
  expect(screen.queryByText('Old')).toBeNull();
  expect(view.request.mock.calls.filter(([req]) => req.scope === 'group:a')).toHaveLength(3);
});

test('scoped hooks wait for higher-priority tasks and never cross groups', async () => {
  const view = fixture();
  await view.resolve('a', [{id:'hook', groupId:'a', title:'A action', expiresAt: Date.now()+60000}]);
  expect(screen.queryByText('A action')).toBeNull();
  await view.resolve('group:a');
  expect(screen.getByText('A action')).toBeInTheDocument();
  view.go('b');
  expect(screen.queryByText('A action')).toBeNull();
  await view.resolve('group:b', [task('New task', 'group:b')]);
  expect(screen.getByText('New task')).toBeInTheDocument();
  expect(fallback).not.toHaveBeenCalled();
});

test('Next keeps the shared task in front through cold and cached group changes', async () => {
  const view = fixture();
  const tasks = [task('First'), task('Second')];
  await view.resolve('group:a', tasks);
  await view.resolve('a');
  fireEvent.click(screen.getByLabelText('Next'));
  const second = screen.getByText('Second');
  view.go('b');
  expect(screen.getByText('Second')).toBe(second);
  await view.resolve('group:b', tasks.map(item => ({ ...item })));
  await view.resolve('b');
  expect(screen.getByText('Second')).toBe(second);
  view.go('a');
  expect(screen.getByText('Second')).toBe(second);
});

test('a selected Hooks queue waits for hooks before falling back to tasks', async () => {
  const view = fixture();
  const hooks = (id: string) => [{ id, groupId: id, title: 'Hook ' + id, expiresAt: Date.now() + 60000 }];
  await view.resolve('group:a', [task('Shared')]);
  await view.resolve('a', hooks('a'));
  fireEvent.click(screen.getByText(/Hooks ·/));
  expect(screen.getByText('Hook a')).toBeInTheDocument();
  view.go('b');
  await view.resolve('group:b', [task('Shared')]);
  expect(screen.queryByText('Hook a')).toBeNull();
  expect(screen.queryByText('Shared')).toBeNull();
  await view.resolve('b', hooks('b'));
  expect(screen.getByText('Hook b')).toBeInTheDocument();
  view.go('c');
  await view.resolve('c');
  expect(screen.getByText('Shared')).toBeInTheDocument();
  expect(fallback).not.toHaveBeenCalled();
});

test('Today waits for a confirmed empty response and retains its editor', async () => {
  let deliver!: (tasks: unknown[]) => void;
  Object.assign(window, { electron: {
    passwordManager: () => new Promise(resolve => { deliver = resolve; }),
  } });
  const view = render(<TodayTodos scope="group:a" all={false} />);
  expect(screen.queryByText('Nothing for today')).toBeNull();
  await act(async () => deliver([task('First', 'group:a')]));
  const editor = screen.getByLabelText('New task for Today');
  view.rerender(<TodayTodos scope="group:b" all={false} />);
  expect(screen.queryByText('Nothing for today')).toBeNull();
  expect(screen.getByLabelText('New task for Today')).toBe(editor);
  await act(async () => deliver([]));
  expect(screen.getByText('Nothing for today')).toBeInTheDocument();
});
