import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { ActionSuggestions } from '../components/UI/ActionSuggestions';
import { SuggestionsWidget } from '../components/UI/SuggestionsWidget';
import { browser } from '../browser/client';
import type { NativeMenuItem } from '../browser/nativeUi';
import { localDay, type TodoEntry } from '../browser/todos';
jest.mock('../browser/client', () => ({
  browser: { nativeMenu: jest.fn(), confirm: jest.fn() },
}));
let entries: TodoEntry[] = [];
jest.mock('../components/UI/useTodoEntries', () => ({
  useTodoEntries: () => ({ entries, day: '2026-11-26', error: '' }),
}));
jest.mock('../components/UI/BrowserRecommendations', () => ({
  BrowserRecommendations: () => <div>Discover fallback</div>,
}));
const request = jest.fn();
beforeEach(() => {
  localStorage.clear();
  jest.mocked(browser.nativeMenu).mockReset().mockResolvedValue(null);
  jest.mocked(browser.confirm).mockReset();
  entries = [
    {
      id: 'a',
      title: 'First',
      noteId: 'list',
      noteTitle: 'Tasks',
      today: '2026-11-26',
    },
    {
      id: 'b',
      title: 'Second',
      noteId: 'list',
      noteTitle: 'Tasks',
      today: '2026-11-26',
    },
  ];
  request.mockReset().mockResolvedValue([]);
  Object.assign(window, {
    electron: {
      passwordManager: request,
      siteDeveloper: { onSuggestionsChanged: () => () => {} },
    },
  });
});
test('Next rotates without completing and incoming tasks join behind the current item', async () => {
  const view = render(<ActionSuggestions onMarketplace={() => true} />);
  await waitFor(() => expect(request).toHaveBeenCalled());
  expect(screen.getByRole('button', {name:'Choose queued action'}).closest('.recommendation-card')).not.toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByText('Second')).toBeInTheDocument();
  entries = [
    ...entries,
    {
      id: 'c',
      title: 'New incoming',
      noteId: 'list',
      noteTitle: 'Tasks',
      today: '2026-11-26',
    },
  ];
  view.rerender(<ActionSuggestions onMarketplace={() => true} />);
  expect(screen.getByText('Second')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalledWith(
    expect.objectContaining({ action: 'todoChange' }),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByText('First')).toBeInTheDocument();
});
test('completion advances immediately without a status card and clicking opens its owning note', async () => {
  const open = jest.fn();
  window.addEventListener('kudiumbrowser-open-note', open);
  const view = render(<ActionSuggestions onMarketplace={() => true} />);
  fireEvent.click(screen.getByRole('button', { name: 'First' }));
  expect(open).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Complete' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Second' })).toBeInTheDocument(),
  );
  expect(request).toHaveBeenCalledWith(
    expect.objectContaining({
      action: 'todoChange',
      id: 'list',
      taskId: 'a',
      change: 'complete',
    }),
  );
  entries = [];
  view.rerender(<ActionSuggestions onMarketplace={() => true} />);
  expect(screen.queryByText('Task completed')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', {name:'Undo'})).not.toBeInTheDocument();
  expect(screen.getByText('Discover fallback')).toBeInTheDocument();
  window.removeEventListener('kudiumbrowser-open-note', open);
});

test('future scheduled tasks stay out of suggestions until their scheduled day', async () => {
  entries = [{ ...entries[0], today:'2026-11-27' }];
  const view = render(<ActionSuggestions onMarketplace={() => true} />);
  expect(await screen.findByText('Discover fallback')).toBeInTheDocument();
  entries = [{ ...entries[0], today:'2026-11-26' }];
  view.rerender(<ActionSuggestions onMarketplace={() => true} />);
  expect(screen.getByRole('button', {name:'First'})).toBeInTheDocument();
});

test('shows labeled contact and web CTAs inside the card without completing the task', () => {
  entries = [{...entries[0],title:'My Email : samsoin@kfna.com; Phone: +14165550123; https://example.com'}];
  render(<ActionSuggestions onMarketplace={() => true} />);
  const mail = screen.getByRole('link',{name:'My Email: samsoin@kfna.com'});
  expect(mail).toHaveAttribute('href','mailto:samsoin@kfna.com');
  expect(mail.closest('.recommendation-card')).not.toBeNull();
  expect(screen.getByRole('link',{name:'Phone: +14165550123'})).toHaveAttribute('href','tel:+14165550123');
  expect(screen.getByRole('button',{name:'More task links'})).toBeInTheDocument();
  expect(request).not.toHaveBeenCalledWith(expect.objectContaining({action:'todoChange'}));
});

test('Next hides when only one task remains and returns when another arrives', () => {
  const view = render(<ActionSuggestions onMarketplace={() => true} />);
  expect(screen.getByRole('button',{name:'Next'})).toBeInTheDocument();
  entries = [entries[0]];
  view.rerender(<ActionSuggestions onMarketplace={() => true} />);
  expect(screen.queryByRole('button',{name:'Next'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button',{name:'Choose queued action'})).not.toBeInTheDocument();
  entries = [...entries,{...entries[0],id:'new',title:'New task'}];
  view.rerender(<ActionSuggestions onMarketplace={() => true} />);
  expect(screen.getByRole('button',{name:'Next'})).toBeInTheDocument();
});

const flat = (items: NativeMenuItem[]): NativeMenuItem[] =>
  items.flatMap((item) => [item, ...flat((item as { submenu?: NativeMenuItem[] }).submenu || [])]);
const labels = (items: NativeMenuItem[]) =>
  flat(items).map((item) => ('label' in item ? item.label : undefined)).filter(Boolean);
/** Opens the real menu from the card and picks one entry by its words. */
const choose = async (target: string, label?: string) => {
  let shown: NativeMenuItem[] = [];
  jest.mocked(browser.nativeMenu).mockImplementationOnce(async (items) => {
    shown = items;
    const item = flat(items).find((entry) => 'label' in entry && entry.label === label);
    return (item as { id?: string } | undefined)?.id ?? null;
  });
  await act(async () => { fireEvent.contextMenu(screen.getByText(target)); });
  return shown;
};
const show = (hide = jest.fn()) =>
  render(<SuggestionsWidget expanded onHide={hide}><ActionSuggestions onMarketplace={() => true} /></SuggestionsWidget>);

test('a task suggestion has a menu about that task, built only when opened', async () => {
  entries[0] = { ...entries[0], title: 'Email: ada@example.com' };
  const hide = jest.fn();
  show(hide);
  expect(browser.nativeMenu).not.toHaveBeenCalled();
  const items = await choose('Email: ada@example.com', 'Hide Suggestions');
  expect(labels(items)).toEqual([
    'Complete', 'Open Note', 'Discuss with AI', 'Show Next',
    'Snooze', 'For 1 Hour', 'Until Tomorrow', 'Until Next Week', 'Remove From Today',
    'Copy Task', 'Copy Email Address', 'Delete Task…', 'Hide Suggestions',
  ]);
  expect(hide).toHaveBeenCalledTimes(1);
  expect(request).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'todoChange' }));
});

test('Discuss with AI hands the task to the AI composer without changing it', async () => {
  const discussed = jest.fn();
  const listener = (event: Event) => discussed((event as CustomEvent).detail);
  window.addEventListener('kudiumbrowser-discuss-todo', listener);
  try {
    show();
    await choose('First', 'Discuss with AI');
    expect(discussed).toHaveBeenCalledTimes(1);
    expect(discussed.mock.calls[0][0]).toContain('“First”');
    expect(request).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'todoChange' }));
  } finally { window.removeEventListener('kudiumbrowser-discuss-todo', listener); }
});

test('snoozing for an hour hides only the suggestion and returns it later', async () => {
  jest.useFakeTimers();
  const view = show();
  try {
    await choose('First', 'For 1 Hour');
    expect(screen.queryByText('First')).not.toBeInTheDocument();
    expect(screen.getByText('Second')).toBeInTheDocument();
    expect(request).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'todoChange' }));
    expect(localStorage.getItem('kudium-suggestion-snoozes-v1')).not.toContain('First');
    view.unmount();
    show();
    expect(screen.queryByText('First')).not.toBeInTheDocument();
    await act(async () => { jest.advanceTimersByTime(3600002); });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('First')).toBeInTheDocument();
  } finally { jest.useRealTimers(); }
});

test('snoozing to a day moves the task, and Remove From Today clears its day', async () => {
  show();
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  await choose('First', 'Until Tomorrow');
  expect(request).toHaveBeenCalledWith(expect.objectContaining({ action: 'todoChange', taskId: 'a', change: 'schedule', date: localDay(tomorrow) }));
  await choose('Second', 'Remove From Today');
  expect(request).toHaveBeenCalledWith(expect.objectContaining({ action: 'todoChange', taskId: 'b', change: 'schedule', date: '' }));
  expect(screen.getByText('Discover fallback')).toBeInTheDocument();
});

test('the Snooze button opens only the snooze options, built when pressed', async () => {
  show();
  expect(browser.nativeMenu).not.toHaveBeenCalled();
  let shown: NativeMenuItem[] = [];
  jest.mocked(browser.nativeMenu).mockImplementationOnce(async (items) => {
    shown = items;
    return (items[0] as { id: string }).id;
  });
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Snooze' })); });
  expect(labels(shown)).toEqual(['For 1 Hour', 'Until Tomorrow', 'Until Next Week']);
  expect(screen.queryByText('First')).not.toBeInTheDocument();
  expect(screen.getByText('Second')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'todoChange' }));
});

test('deleting asks first', async () => {
  jest.mocked(browser.confirm).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  show();
  await choose('First', 'Delete Task…');
  expect(browser.confirm).toHaveBeenCalledWith(expect.objectContaining({ detail: 'First' }));
  expect(request).not.toHaveBeenCalledWith(expect.objectContaining({ change: 'delete' }));
  await choose('First', 'Delete Task…');
  await waitFor(() => expect(request).toHaveBeenCalledWith(expect.objectContaining({ taskId: 'a', change: 'delete' })));
});

test('a hook suggestion has its own menu and can be dismissed', async () => {
  entries = [];
  const hook = { id: 'h', key: 'k', title: 'Review this page', actionId: 'review', hookName: 'Reviewer', groupId: 'g', expiresAt: Date.now() + 7200000 };
  request.mockImplementation(async (input) => (input.action === 'hookSuggestions' ? [hook] : {}));
  show();
  await screen.findByText('Review this page');
  const items = await choose('Review this page', 'Dismiss');
  expect(labels(items)).toEqual(['Run', 'Snooze for 1 Hour', 'Dismiss', 'Show Details', 'Hide Suggestions']);
  expect(screen.getByText('Discover fallback')).toBeInTheDocument();
  expect(request).not.toHaveBeenCalledWith(expect.objectContaining({ action: 'hookSuggestionRun' }));
});
