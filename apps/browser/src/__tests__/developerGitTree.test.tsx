import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DeveloperGitTree } from '../components/UI/DeveloperGitTree';
import type { ProjectGitState } from '../browser/projectGit';
jest.mock('../utils/frameResizeObserver', () => ({
  frameResizeObserver: () => ({ observe() {}, disconnect() {} }),
}));
const state: ProjectGitState = {
  version: 'a'.repeat(64),
  branch: 'main',
  ahead: 0,
  behind: 0,
  outsideStaged: 0,
  conflicts: false,
  staged: [{ path: 'src/a.ts', side: 'staged', status: 'M' }],
  unstaged: [{ path: 'b.ts', side: 'unstaged', status: '?' }],
};
it('collapses each section once, preserves it on refresh, and does not toggle when staging', () => {
  const move = jest.fn();
  const select = jest.fn();
  const view = render(
    <DeveloperGitTree
      state={state}
      busy={false}
      onSelect={select}
      onMove={move}
    />,
  );
  const staged = screen.getByRole('button', { name: /^Staged/ });
  fireEvent.click(staged);
  expect(staged).toHaveAttribute('aria-expanded', 'false');
  expect(
    screen.queryByRole('button', { name: /^a.ts/ }),
  ).not.toBeInTheDocument();
  view.rerender(
    <DeveloperGitTree
      state={{ ...state, staged: [...state.staged] }}
      busy={false}
      onSelect={select}
      onMove={move}
    />,
  );
  expect(screen.getByRole('button', { name: /^Staged/ })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  fireEvent.click(screen.getByRole('button', { name: /^Staged/ }));
  fireEvent.click(screen.getByRole('button', { name: /^src/ }));
  expect(screen.getByRole('button', { name: /^a.ts/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Unstage Staged' }));
  expect(move).toHaveBeenCalledWith('staged', ['src/a.ts']);
  expect(screen.getByRole('button', { name: /^Staged/ })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  fireEvent.click(screen.getByRole('button', { name: /^Unstaged/ }));
  expect(
    screen.queryByRole('button', { name: /^b.ts/ }),
  ).not.toBeInTheDocument();
});
it('constructs native context menus only on request, with section, folder and file actions', async () => {
  const menu: jest.Mock = jest.fn(async () => null);
  Object.assign(window, { electron: { browser: { nativeMenu: menu } } });
  render(
    <DeveloperGitTree
      state={state}
      busy={false}
      onSelect={jest.fn()}
      onMove={jest.fn()}
    />,
  );
  expect(menu).not.toHaveBeenCalled();
  fireEvent.contextMenu(screen.getByRole('button', { name: /^Staged/ }));
  await waitFor(() => expect(menu).toHaveBeenCalledTimes(1));
  expect(menu.mock.calls[0][0].map((item: any) => item.label)).toContain(
    'Unstage all changes',
  );
  fireEvent.contextMenu(screen.getByRole('button', { name: /^src/ }));
  expect(menu.mock.calls[1][0].map((item: any) => item.label)).toContain(
    'Unstage folder',
  );
  fireEvent.click(screen.getByRole('button', { name: /^src/ }));
  fireEvent.contextMenu(screen.getByRole('button', { name: /^a.ts/ }));
  expect(
    menu.mock.calls[2][0]
      .filter((item: any) => item.label)
      .map((item: any) => item.label),
  ).toEqual(
    expect.arrayContaining([
      'Show diff',
      'Unstage file',
      'Jump to source',
      'Copy as patch',
      'Show Git history',
      'Copy relative path',
    ]),
  );
});
it('routes a chosen context action through the existing stage/unstage callback', async () => {
  const menu: jest.Mock = jest.fn(async () => '0');
  Object.assign(window, { electron: { browser: { nativeMenu: menu } } });
  const move = jest.fn();
  render(
    <DeveloperGitTree
      state={state}
      busy={false}
      onSelect={jest.fn()}
      onMove={move}
    />,
  );
  fireEvent.contextMenu(screen.getByRole('button', { name: /^Unstaged/ }));
  await waitFor(() => expect(move).toHaveBeenCalledWith('unstaged', ['b.ts']));
});
it('routes Jump to source without loading files or constructing menus until requested', async () => {
  const menu = jest.fn(
    async (items: any[]) =>
      items.find((item) => item.label === 'Jump to source').id,
  );
  Object.assign(window, { electron: { browser: { nativeMenu: menu } } });
  const action = jest.fn();
  render(
    <DeveloperGitTree
      state={state}
      busy={false}
      onSelect={jest.fn()}
      onMove={jest.fn()}
      onAction={action}
    />,
  );
  expect(menu).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /^src/ }));
  fireEvent.contextMenu(screen.getByRole('button', { name: /^a.ts/ }));
  await waitFor(() =>
    expect(action).toHaveBeenCalledWith('source', 'staged', [state.staged[0]]),
  );
});
it('groups repositories under exactly one Staged and one Unstaged section', () => {
  const move = jest.fn();
  const select = jest.fn();
  const grouped: ProjectGitState = {
    ...state,
    staged: [
      {
        path: 'frontend/src/a.ts',
        repository: 'frontend',
        side: 'staged',
        status: 'M',
      },
      {
        path: 'backend/a.ts',
        repository: 'backend',
        side: 'staged',
        status: 'M',
      },
    ],
    unstaged: [
      {
        path: 'backend/b.ts',
        repository: 'backend',
        side: 'unstaged',
        status: '?',
      },
    ],
  };
  render(
    <DeveloperGitTree
      state={grouped}
      busy={false}
      onSelect={select}
      onMove={move}
    />,
  );
  expect(screen.getAllByRole('button', { name: /^Staged/ })).toHaveLength(1);
  expect(screen.getAllByRole('button', { name: /^Unstaged/ })).toHaveLength(1);
  const frontend = screen.getByRole('button', { name: /^frontend/ });
  expect(frontend.closest('.developer-git-tree-row')).toHaveClass(
    'developer-git-tree-section',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Unstage frontend' }));
  expect(move).toHaveBeenCalledWith('staged', ['frontend/src/a.ts']);
  fireEvent.click(screen.getByRole('button', { name: 'Unstage Staged' }));
  expect(move).toHaveBeenCalledWith('staged', [
    'frontend/src/a.ts',
    'backend/a.ts',
  ]);
  expect(frontend).toHaveAttribute('aria-expanded', 'false');
  expect(
    screen.queryByRole('button', { name: /^b.ts/ }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getAllByRole('button', { name: /^backend/ })[1]);
  fireEvent.click(screen.getByRole('button', { name: /^b.ts/ }));
  expect(select).toHaveBeenCalledWith(grouped.unstaged[0]);
  fireEvent.click(frontend);
  fireEvent.click(screen.getByRole('button', { name: /^src/ }));
  expect(screen.getAllByRole('button', { name: /^a.ts/ })).toHaveLength(1);
});
