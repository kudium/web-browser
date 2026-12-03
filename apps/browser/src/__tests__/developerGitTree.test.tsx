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
  fireEvent.contextMenu(screen.getByRole('button', { name: /^a.ts/ }));
  await waitFor(() =>
    expect(action).toHaveBeenCalledWith('source', 'staged', [state.staged[0]]),
  );
});
