import { AssistantPanelVisibilityContext } from '../components/UI/AssistantPanelContext';
import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { ActivityPage } from '../components/UI/ActivityPage';
import { browser } from '../browser/client';
import { defaultTodoReminders } from '../browser/reminders';
jest.mock('../browser/client', () => ({
  browser: { command: jest.fn(), preferences: jest.fn() },
}));
jest.mock('../utils/AppManager', () => ({
  AppManager: {
    getAll: () => [
      {
        id: 'source',
        sessionProfileId: 'profile',
        url: 'https://example.com/prices',
      },
    ],
  },
}));

const entry = {
  id: 'one',
  title: 'Research ready',
  message: 'Review the verdict',
  source: 'ai' as const,
  asRead: false,
  createdAt: 1234,
  noteId: 'note-one',
  url: 'https://example.com',
};
beforeAll(() => {
  Object.defineProperty(global, 'ResizeObserver', {
    configurable: true,
    value: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  });
});

let request: jest.Mock;
beforeEach(() => {
  (browser.preferences as jest.Mock).mockImplementation(
    async (_action, patch) => ({ activitySound: patch?.activitySound ?? true, activityToasts:patch?.activityToasts ?? false })
  );
  request = jest.fn(async (input) =>
    input.action === 'list' ? [entry] : undefined
  );
  Object.defineProperty(window, 'electron', {
    configurable: true,
    value: {
      activity: request,
      onActivityChanged: () => () => {},
      browser: { tooltip: jest.fn(async () => undefined) },
    },
  });
});
it('shows unread activity with note and URL actions and opens the note', async () => {
  const open = jest.fn();
  window.addEventListener('kudiumbrowser-open-note', open);
  try {
    render(
      <Theme>
        <ActivityPage active />
      </Theme>
    );
    expect(await screen.findByLabelText('Unread activity')).toBeInTheDocument();
    expect(screen.getByText('Note')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: entry.title }));
    expect(open.mock.calls[0][0].detail).toBe('note-one');
    await waitFor(() =>
      expect(request).toHaveBeenCalledWith({ action: 'read', id: entry.id })
    );
  } finally {
    window.removeEventListener('kudiumbrowser-open-note', open);
  }
});
it('deep links select an activity and bulk read is explicit', async () => {
  render(
    <Theme>
      <ActivityPage active />
    </Theme>
  );
  await screen.findByText(entry.title);
  act(() =>
    window.dispatchEvent(
      new CustomEvent('kudiumbrowser-open-activity', { detail: entry.id })
    )
  );
  await waitFor(() =>
    expect(document.getElementById('activity-one')).toHaveClass(
      'activity-selected'
    )
  );
  fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({ action: 'readAll' })
  );
});

it('expands and collapses events without a destination', async () => {
  request.mockImplementation(async (input) =>
    input.action === 'list'
      ? [{ ...entry, noteId: undefined, url: undefined }]
      : undefined
  );
  render(
    <Theme>
      <ActivityPage active />
    </Theme>
  );
  const summary = await screen.findByRole('button', { name: entry.title });
  fireEvent.click(summary);
  await waitFor(() => expect(summary).toHaveAttribute('aria-expanded', 'true'));
  fireEvent.click(summary);
  expect(summary).toHaveAttribute('aria-expanded', 'false');
  expect(request).not.toHaveBeenCalledWith({ action: 'readAll' });
});

it('opens a page from the card and copies without activating the destination', async () => {
  request.mockImplementation(async (input) =>
    input.action === 'list' ? [{ ...entry, noteId: undefined }] : undefined
  );
  const open = jest.spyOn(window, 'open').mockImplementation(() => null);
  const writeText = jest.fn(async () => undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  try {
    render(
      <Theme>
        <ActivityPage active />
      </Theme>
    );
    const card = await screen.findByRole('button', { name: entry.title });
    fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(writeText).toHaveBeenCalledWith('#kudiumbrowser-activity-one');
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(card);
    expect(open).toHaveBeenCalledWith(
      entry.url,
      '_blank',
      'noopener,noreferrer'
    );
  } finally {
    open.mockRestore();
  }
});

it('deletes only the activity without opening its note', async () => {
  let deleted = false;
  request.mockImplementation(async (input) => {
    if (input.action === 'delete') deleted = true;
    return input.action === 'list' ? (deleted ? [] : [entry]) : undefined;
  });
  const open = jest.fn();
  window.addEventListener('kudiumbrowser-open-note', open);
  try {
    render(
      <Theme>
        <ActivityPage active />
      </Theme>
    );
    fireEvent.click(
      await screen.findByRole('button', { name: 'Delete activity' })
    );
    await screen.findByText('No activity yet');
    expect(request).toHaveBeenCalledWith({ action: 'delete', id: entry.id });
    expect(open).not.toHaveBeenCalled();
  } finally {
    window.removeEventListener('kudiumbrowser-open-note', open);
  }
});

it('shows the triggering hook and website and disables it explicitly', async () => {
  request.mockImplementation(async (input) =>
    input.action === 'list'
      ? [
          {
            ...entry,
            source: 'hook',
            trigger: {
              profile: 'profile',
              origin: 'https://example.com',
              pageURL: 'https://example.com/prices',
              hookId: 'price',
              hookName: 'Price watcher',
            },
          },
        ]
      : undefined
  );
  render(
    <Theme>
      <ActivityPage active />
    </Theme>
  );
  const reference = await screen.findByRole('button', {
    name: 'Open hook: Price watcher',
  });
  expect(reference).toHaveTextContent('Page hook');
  fireEvent.click(reference);
  expect(browser.command).toHaveBeenCalledWith({
    id: 'source',
    action: 'open-site-developer',
    url: 'https://example.com',
    hookId: 'price',
  });
  fireEvent.click(screen.getByRole('button', { name: 'Disable hook' }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({ action: 'disableHook', id: 'one' })
  );
  expect(
    await screen.findByRole('button', { name: 'Hook disabled' })
  ).toBeDisabled();
});

it('clears activity explicitly and disables Clear all when empty', async () => {
  let cleared = false;
  request.mockImplementation(async (input) => {
    if (input.action === 'clearAll') cleared = true;
    return input.action === 'list' ? (cleared ? [] : [entry]) : undefined;
  });
  render(
    <Theme>
      <ActivityPage active />
    </Theme>
  );
  await screen.findByText(entry.title);
  fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
  await screen.findByText('No activity yet');
  expect(request).toHaveBeenCalledWith({ action: 'clearAll' });
  expect(screen.getByRole('button', { name: 'Clear all' })).toBeDisabled();
});

it('explains hook activity and offers AI setup and documentation when empty', async () => {
  request.mockResolvedValue([]);
  const ask = jest.fn();
  render(
    <Theme>
      <ActivityPage active onAskAI={ask} />
    </Theme>
  );
  await screen.findByText('No activity yet');
  expect(
    screen.queryByLabelText('Hook activity example')
  ).not.toBeInTheDocument();
  const viewHow = screen.getByRole('button', { name: 'View how' });
  expect(viewHow).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(viewHow);
  expect(screen.getByLabelText('Hook activity example')).toHaveTextContent(
    'context.activity.create'
  );
  fireEvent.click(screen.getByRole('button', { name: 'Hide example' }));
  expect(
    screen.queryByLabelText('Hook activity example')
  ).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Hook guide/ })).toHaveAttribute(
    'href',
    'https://browser.kudium.com/docs/notes-and-activity'
  );
  fireEvent.click(screen.getByRole('button', { name: 'Ask AI to set up' }));
  expect(ask).toHaveBeenCalledTimes(1);
});

it('offers a saved sound toggle and explicit preview in Activity settings', async () => {
  render(
    <Theme>
      <ActivityPage active />
    </Theme>
  );
  await screen.findByText(entry.title);
  fireEvent.click(screen.getByRole('button', { name: 'Activity settings' }));
  const toggle = await screen.findByRole('switch', {
    name: 'Notification sound',
  });
  await waitFor(() => expect(toggle).toBeEnabled());
  fireEvent.click(toggle);
  await waitFor(() =>
    expect(browser.preferences).toHaveBeenCalledWith('update', {
      activitySound: false,
    })
  );
  await waitFor(() => expect(toggle).not.toBeChecked());
  const banners = screen.getByRole('switch', { name: 'System notifications' });
  expect(banners).not.toBeChecked();
  fireEvent.click(banners);
  await waitFor(() =>
    expect(browser.preferences).toHaveBeenCalledWith('update', {
      activityNotifications: true,
    })
  );
  await waitFor(() => expect(banners).toBeChecked());
  fireEvent.click(screen.getByRole('button', { name: 'Preview sound' }));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith({ action: 'testSound' })
  );
});

it('unsubscribes hidden Activity and reloads its list on reopening', async () => {
  const stop = jest.fn();
  window.electron.onActivityChanged = jest.fn(() => stop);
  const panel = (visible: boolean) => <AssistantPanelVisibilityContext.Provider value={visible}><Theme><ActivityPage active /></Theme></AssistantPanelVisibilityContext.Provider>;
  const view = render(panel(true));
  await waitFor(() => expect(request).toHaveBeenCalledWith({action:'list'}));
  view.rerender(panel(false));
  expect(stop).toHaveBeenCalledTimes(1);
  request.mockClear();
  view.rerender(panel(true));
  await waitFor(() => expect(request).toHaveBeenCalledWith({action:'list'}));
});

it('persists the Activity browser toast toggle independently',async()=>{
  (browser.preferences as jest.Mock).mockImplementation(async(_action,patch)=>({activitySound:true,activityNotifications:false,activityToasts:patch?.activityToasts??false}));
  render(<Theme><ActivityPage active /></Theme>);
  await screen.findByText(entry.title);
  fireEvent.click(screen.getByRole('button',{name:'Activity settings'}));
  const toggle=await screen.findByRole('switch',{name:'Browser toasts'});
  await waitFor(()=>expect(toggle).toBeEnabled());
  expect(toggle).not.toBeChecked();
  fireEvent.click(toggle);
  await waitFor(()=>expect(browser.preferences).toHaveBeenCalledWith('update',{activityToasts:true}));
  await waitFor(()=>expect(toggle).toBeChecked());
  expect(screen.getByRole('switch',{name:'System notifications'})).not.toBeChecked();
});

it('persists opt-in Today reminders and custom timing without enabling other notifications', async () => {
  let reminders = {...defaultTodoReminders};
  (browser.preferences as jest.Mock).mockImplementation(async (_action, patch) => {
    reminders = patch?.todoReminders || reminders;
    return {activitySound:true,activityNotifications:false,activityToasts:false,todoReminders:reminders};
  });
  render(<Theme><ActivityPage active /></Theme>);
  await screen.findByText(entry.title);
  fireEvent.click(screen.getByRole('button', {name:'Activity settings'}));
  const toggle = await screen.findByRole('switch', {name:'Today task reminders'});
  await waitFor(()=>expect(toggle).toBeEnabled());
  expect(toggle).not.toBeChecked(); fireEvent.click(toggle);
  await waitFor(()=>expect(toggle).toBeChecked());
  expect(screen.getByLabelText('Reminder start time')).toHaveValue('09:00');
  expect(screen.getByLabelText('Reminder end time')).toHaveValue('17:00');
  fireEvent.change(screen.getByLabelText('Reminder interval'),{target:{value:'30'}});
  await waitFor(()=>expect(reminders.intervalMinutes).toBe(30));
  fireEvent.change(screen.getByLabelText('Reminder start time'),{target:{value:'10:00'}});
  await waitFor(()=>expect(reminders.startMinute).toBe(600));
  expect(screen.getByRole('switch',{name:'System notifications'})).not.toBeChecked();
  expect(screen.getByRole('switch',{name:'Browser toasts'})).not.toBeChecked();
});
