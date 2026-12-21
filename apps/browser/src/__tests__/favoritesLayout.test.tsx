import '@testing-library/jest-dom';
import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FavoritesLayout } from '../components/UI/FavoritesLayout';
import { browser } from '../browser/client';

jest.mock('../browser/client', () => ({ browser: { nativeMenu: jest.fn() } }));
const menu = browser.nativeMenu as jest.Mock;
const dropHandlers = { onDragOver: jest.fn(), onDrop: jest.fn() };
beforeEach(() => { localStorage.clear(); menu.mockReset(); });
function fixture(initial: 'icons' | 'list' = 'icons') {
  const list = jest.fn();
  const change = jest.fn(async (_layout: 'auto' | 'icons' | 'list' | 'groups') => {});
  function Fixture({ enabled = true }: { enabled?: boolean }) {
    const [layout, setLayout] = useState<'auto' | 'icons' | 'list' | 'groups'>(initial);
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

test('automatic follows the available width without flicker or resizing the sidebar', () => {
  let resize = () => {}, available = 300;
  const disconnect = jest.fn(), original = global.ResizeObserver;
  global.ResizeObserver = jest.fn((callback: () => void) => { resize = callback; return { observe: jest.fn(), unobserve: jest.fn(), disconnect }; }) as any;
  const size = jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => available);
  const list = jest.fn(), change = jest.fn(async () => {});
  const tree = (layout: 'auto' | 'icons') => <FavoritesLayout enabled layout={layout} onChange={change} dropHandlers={dropHandlers} onListMode={list} favorites={<nav/>}><input aria-label="Search space" /></FavoritesLayout>;
  try {
    const view = render(tree('auto'));
    const input = screen.getByRole('textbox');
    const shown = () => view.container.querySelector('.favorites-space-layout')!.getAttribute('data-layout');
    expect(shown()).toBe('icons');
    for (const [width, expected] of [[399, 'icons'], [400, 'list'], [385, 'list'], [0, 'list'], [379, 'icons'], [390, 'icons']] as const) {
      available = width; act(() => resize());
      expect([width, shown()]).toEqual([width, expected]);
    }
    expect(screen.getByRole('textbox')).toBe(input);
    expect(list).not.toHaveBeenCalled(); expect(change).not.toHaveBeenCalled();
    available = 500; act(() => resize());
    view.rerender(tree('icons'));
    expect(shown()).toBe('icons'); expect(disconnect).toHaveBeenCalled();
  } finally { size.mockRestore(); global.ResizeObserver = original; }
});

describe('automatic switch notice', () => {
  const original = global.ResizeObserver;
  let resize = () => {}, available = 300, size: jest.SpyInstance;
  const notice = jest.fn();
  const tree = (layout: 'auto' | 'icons' | 'list' | 'groups', enabled = true) => <FavoritesLayout enabled={enabled} layout={layout} onChange={async () => {}} dropHandlers={dropHandlers} onListMode={() => {}} onAutoSwitch={notice} favorites={<nav/>}><input /></FavoritesLayout>;
  const to = (width: number, wait = 600) => { available = width; act(() => resize()); act(() => { jest.advanceTimersByTime(wait); }); };
  beforeEach(() => {
    jest.useFakeTimers(); notice.mockReset(); available = 300;
    global.ResizeObserver = jest.fn((callback: () => void) => { resize = callback; return { observe: jest.fn(), unobserve: jest.fn(), disconnect: jest.fn() }; }) as any;
    size = jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => available);
  });
  afterEach(() => { size.mockRestore(); global.ResizeObserver = original; jest.useRealTimers(); });

  test('announces each settled switch once and ignores a drag that returns', () => {
    render(tree('auto')); to(300);
    to(450, 300); to(300);
    expect(notice).not.toHaveBeenCalled();
    to(450); to(470);
    expect(notice.mock.calls).toEqual([['list']]);
    to(300);
    expect(notice.mock.calls).toEqual([['list'], ['icons']]);
  });
  test('announces a first wide start once, then stays quiet after restarts', () => {
    available = 480;
    const first = render(tree('auto')); to(480);
    expect(notice.mock.calls).toEqual([['list']]);
    first.unmount(); render(tree('auto')); to(480);
    expect(notice).toHaveBeenCalledTimes(1);
  });
  test('stays quiet for explicit choices and a compact sidebar', () => {
    available = 480;
    const view = render(tree('icons')); to(480);
    view.rerender(tree('auto')); to(480);
    view.rerender(tree('auto', false)); to(480);
    view.rerender(tree('auto')); to(480);
    expect(notice).not.toHaveBeenCalled();
    to(300);
    expect(notice.mock.calls).toEqual([['icons']]);
  });
});
