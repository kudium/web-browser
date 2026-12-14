import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FavoritesLayout } from '../components/UI/FavoritesLayout';
import { browser } from '../browser/client';

jest.mock('../browser/client', () => ({ browser: { nativeMenu: jest.fn() } }));
const menu = browser.nativeMenu as jest.Mock;
const dropHandlers = { onDragOver: jest.fn(), onDrop: jest.fn() };
beforeEach(() => { localStorage.clear(); menu.mockReset(); });
function fixture() {
  const list = jest.fn();
  const view = render(<FavoritesLayout enabled dropHandlers={dropHandlers} onListMode={list} favorites={<nav><button type="button">Favorite tab</button></nav>}>
    <input aria-label="Search space" />
  </FavoritesLayout>);
  return { ...view, list, column: screen.getByLabelText('Favorites layout') };
}
test('layout menu is lazy, retains search draft and changes no tabs', async () => {
  const view = fixture();
  const input = screen.getByRole('textbox');
  fireEvent.change(input, { target: { value: 'research' } });
  expect(menu).not.toHaveBeenCalled();
  menu.mockResolvedValueOnce('list');
  fireEvent.contextMenu(view.column);
  await waitFor(() => expect(view.list).toHaveBeenCalledTimes(1));
  expect(localStorage.getItem('kudiumbrowser-favorites-layout')).toBe('list');
  expect(screen.getByRole('textbox')).toBe(input);
  expect(input).toHaveValue('research');
  fireEvent.contextMenu(screen.getByRole('button', { name: 'Favorite tab' }));
  expect(menu).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem('user_apps')).toBeNull();
});
test('dismissed and failed menus preserve saved layout and offer retry', async () => {
  localStorage.setItem('kudiumbrowser-favorites-layout', 'list');
  const view = fixture();
  menu.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Menu unavailable')).mockResolvedValueOnce('icons');
  fireEvent.keyDown(view.column, { key: 'F10', shiftKey: true });
  await waitFor(() => expect(menu).toHaveBeenCalledTimes(1));
  expect(localStorage.getItem('kudiumbrowser-favorites-layout')).toBe('list');
  fireEvent.click(screen.getByRole('button', { name: 'Favorites layout options' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Menu unavailable');
  fireEvent.click(screen.getByRole('button', { name: 'Favorites layout options' }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(localStorage.getItem('kudiumbrowser-favorites-layout')).toBe('icons');
});
test('keyboard splitter saves bounded width and focus mode keeps existing navigation', () => {
  localStorage.setItem('kudiumbrowser-favorites-layout', 'list');
  const view = fixture();
  const splitter = screen.getByRole('separator');
  fireEvent.keyDown(splitter, { key: 'End' });
  expect(localStorage.getItem('kudiumbrowser-favorites-width')).toBe('224');
  fireEvent.keyDown(splitter, { key: 'ArrowRight' });
  expect(splitter).toHaveAttribute('aria-valuenow', '224');
  const input = screen.getByRole('textbox');
  view.rerender(<FavoritesLayout enabled={false} dropHandlers={dropHandlers} onListMode={view.list} favorites={<nav><button type="button">Favorite tab</button></nav>}><input aria-label="Search space" /></FavoritesLayout>);
  expect(screen.getByRole('textbox')).toBe(input);
  expect(view.container.querySelector('.favorites-space-layout')).toHaveAttribute('data-layout', 'icons');
  expect(localStorage.getItem('kudiumbrowser-favorites-layout')).toBe('list');
});
