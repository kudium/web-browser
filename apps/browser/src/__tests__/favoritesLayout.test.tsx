import '@testing-library/jest-dom';
import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FavoritesLayout } from '../components/UI/FavoritesLayout';
import { browser } from '../browser/client';

jest.mock('../browser/client', () => ({ browser: { nativeMenu: jest.fn() } }));
const menu = browser.nativeMenu as jest.Mock;
const dropHandlers = { onDragOver: jest.fn(), onDrop: jest.fn() };
beforeEach(() => { localStorage.clear(); menu.mockReset(); });
function fixture(initial: 'icons' | 'list' = 'icons') {
  const list = jest.fn();
  const change = jest.fn(async (_layout: 'icons' | 'list') => {});
  function Fixture({ enabled = true }: { enabled?: boolean }) {
    const [layout, setLayout] = useState(initial);
    return <FavoritesLayout enabled={enabled} layout={layout} onChange={async next => { await change(next); setLayout(next); }} dropHandlers={dropHandlers} onListMode={list} favorites={<nav><button type="button">Favorite tab</button></nav>}>
      <input aria-label="Search space" />
    </FavoritesLayout>;
  }
  const view = render(<Fixture/>);
  return { ...view, list, change, Fixture, column: screen.getByLabelText('Favorites layout') };
}
test('layout menu is lazy, retains search draft and changes no tabs', async () => {
  const view = fixture();
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'research' } });
  expect(menu).not.toHaveBeenCalled();
  menu.mockResolvedValueOnce('list');
  fireEvent.contextMenu(view.column);
  await waitFor(() => expect(view.list).toHaveBeenCalledTimes(1));
  expect(view.container.querySelector('.favorites-space-layout')).toHaveAttribute('data-layout', 'list');
  expect(screen.getByRole('textbox')).toBe(input);
  expect(input).toHaveValue('research');
  fireEvent.contextMenu(screen.getByRole('button', { name: 'Favorite tab' }));
  expect(menu).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem('user_apps')).toBeNull();
});
test('dismissed and failed menus preserve saved layout and offer retry', async () => {
  const view = fixture('list');
  menu.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Menu unavailable')).mockResolvedValueOnce('icons');
  fireEvent.keyDown(view.column, { key: 'F10', shiftKey: true });
  await waitFor(() => expect(menu).toHaveBeenCalledTimes(1));
  expect(view.container.querySelector('.favorites-space-layout')).toHaveAttribute('data-layout', 'list');
  fireEvent.click(screen.getByRole('button', { name: 'Favorites layout options' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Menu unavailable');
  fireEvent.click(screen.getByRole('button', { name: 'Favorites layout options' }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(view.change).toHaveBeenCalledWith('icons');
});
test('keyboard splitter saves bounded width and focus mode keeps existing navigation', () => {
  const view = fixture('list');
  const splitter = screen.getByRole('separator');
  fireEvent.keyDown(splitter, { key: 'End' });
  expect(localStorage.getItem('kudiumbrowser-favorites-width')).toBe('224');
  fireEvent.keyDown(splitter, { key: 'ArrowRight' });
  expect(splitter).toHaveAttribute('aria-valuenow', '224');
  const input = screen.getByRole('textbox');
  view.rerender(<view.Fixture enabled={false}/>);
  expect(screen.getByRole('textbox')).toBe(input);
  expect(view.container.querySelector('.favorites-space-layout')).toHaveAttribute('data-layout', 'icons');
  expect(view.change).not.toHaveBeenCalled();
});

test('failed saves preserve the current layout and pending saves disable repeated actions', async () => {
  const view = fixture('list');
  view.change.mockRejectedValueOnce(new Error('Could not save layout'));
  menu.mockResolvedValue('icons');
  fireEvent.click(screen.getByLabelText('Favorites layout options'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save layout');
  expect(view.container.querySelector('.favorites-space-layout')).toHaveAttribute('data-layout', 'list');
  let finish!: () => void;
  view.change.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
  fireEvent.click(screen.getByLabelText('Favorites layout options'));
  await waitFor(() => expect(screen.getByLabelText('Favorites layout options')).toBeDisabled());
  finish();
  await waitFor(() => expect(view.container.querySelector('.favorites-space-layout')).toHaveAttribute('data-layout', 'icons'));
});

test('external preference changes preserve search and ignore an outdated open menu', async () => {
  const change = jest.fn(async () => {}), list = jest.fn();
  const tree = (layout: 'icons' | 'list') => <FavoritesLayout enabled layout={layout} onChange={change} dropHandlers={dropHandlers} onListMode={list} favorites={<nav/>}><input aria-label="Search space" /></FavoritesLayout>;
  const view = render(tree('icons'));
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'research' } });
  let choose!: (layout: string) => void;
  menu.mockImplementationOnce(() => new Promise(resolve => { choose = resolve; }));
  fireEvent.contextMenu(screen.getByLabelText('Favorites layout'));
  view.rerender(tree('list'));
  expect(screen.getByRole('textbox')).toBe(input);
  expect(input).toHaveValue('research');
  expect(list).toHaveBeenCalledTimes(1);
  choose('icons');
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(change).not.toHaveBeenCalled();
});
