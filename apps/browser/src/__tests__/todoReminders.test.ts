/** @jest-environment node */
import { EventEmitter } from 'events';
import { app, ipcMain, powerMonitor } from 'electron';
import { registerTodoReminders } from '../main/todoReminders';
import { listTodos, changeTodo } from '../main/todos';
import { showAppToast, dismissAppToast } from '../main/appToast';
import { defaultTodoReminders } from '../browser/reminders';
import { localDay } from '../browser/todos';
let mockSchedule = { ...defaultTodoReminders, enabled: true };
let mockFocused = true;
let mockPrivate = false;
let mockChanged: () => void;
let mockPrefs: () => void;
let mockLocks: () => void;
const mockContents = {
  mainFrame: {},
  session: {},
  send: jest.fn(),
  isDestroyed: () => false,
};
const mockOwner = new EventEmitter() as EventEmitter & Record<string, any>;
Object.assign(mockOwner, {
  id: 1,
  webContents: mockContents,
  isDestroyed: () => false,
  isVisible: () => true,
  isMinimized: () => false,
});
jest.mock('electron', () => ({
  app: Object.assign(new EventEmitter(), {
    whenReady: () => Promise.resolve(),
  }),
  powerMonitor: new EventEmitter(),
  ipcMain: { handle: jest.fn(), removeHandler: jest.fn() },
  BrowserWindow: {
    getFocusedWindow: () => (mockFocused ? mockOwner : null),
    fromWebContents: () => mockOwner,
  },
}));
jest.mock('../main/preferences', () => ({
  getBrowserPreferences: () => ({ todoReminders: mockSchedule }),
  onBrowserPreferencesChanged: (callback: () => void) => {
    mockPrefs = callback;
    return jest.fn();
  },
}));
jest.mock('../main/privateSessions', () => ({
  isPrivateSession: () => mockPrivate,
}));
jest.mock('../main/todoEvents', () => ({
  onTodosChanged: (callback: () => void) => {
    mockChanged = callback;
    return jest.fn();
  },
}));
jest.mock('../main/groupLocks', () => ({
  getGroupLocks: () => ({
    subscribe: (callback: () => void) => {
      mockLocks = callback;
      return jest.fn();
    },
  }),
}));
jest.mock('../main/todos', () => ({
  listTodos: jest.fn(),
  changeTodo: jest.fn(),
}));
jest.mock('../main/appToast', () => ({
  showAppToast: jest.fn(async () => {}),
  dismissAppToast: jest.fn(),
}));
const task = (id: string, scope?: string) => ({
  id,
  title: `Task ${id}`,
  noteId: `note-${id}`,
  noteTitle: 'Tasks',
  today: localDay(),
  scope,
});
beforeEach(async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-11-30T08:59:00'));
  jest.clearAllMocks();
  mockFocused = true;
  mockPrivate = false;
  mockSchedule = { ...defaultTodoReminders, enabled: true };
  jest
    .mocked(listTodos)
    .mockImplementation(() => [task('one'), task('two', 'group:work')]);
  registerTodoReminders((contents) => contents === (mockContents as any));
  await Promise.resolve();
});
afterEach(() => {
  app.emit('before-quit');
  jest.useRealTimers();
});
const tick = () => {
  jest.advanceTimersByTime(60000);
};
const toast = () => jest.mocked(showAppToast).mock.calls.at(-1)![1];
const select = (value?: any, trusted = true) => {
  const handler = jest
    .mocked(ipcMain.handle)
    .mock.calls.find(([channel]) => channel === 'browser-todo-reminder')![1];
  return handler(
    {
      sender: trusted ? mockContents : {},
      senderFrame: mockContents.mainFrame,
    } as any,
    value,
  );
};
test('reads only at a deadline and reuses task cache until a mutation; one shared toast', () => {
  expect(listTodos).not.toHaveBeenCalled();
  tick();
  expect(listTodos).toHaveBeenCalledTimes(1);
  expect(toast().message).toBe('Task one');
  jest.advanceTimersByTime(60 * 60000);
  expect(listTodos).toHaveBeenCalledTimes(1);
  expect(toast().message).toBe('Task two');
  expect(showAppToast).toHaveBeenCalledWith(
    mockOwner,
    expect.objectContaining({ id: 'today-task-reminder' }),
  );
  mockChanged();
  expect(dismissAppToast).toHaveBeenCalledWith('today-task-reminder');
  jest.advanceTimersByTime(60 * 60000);
  expect(listTodos).toHaveBeenCalledTimes(2);
});
test('sidebar selection takes priority and opens the existing task destination', () => {
  select({ noteId: 'note-two', taskId: 'two' });
  tick();
  expect(toast().message).toBe('Task two');
  toast().actions![0].run();
  expect(mockContents.send).toHaveBeenCalledWith('open-saved-note', {
    id: 'note-two',
    taskId: 'two',
  });
  expect(mockContents.send).toHaveBeenCalledWith('todo-reminder', {
    noteId: 'note-two',
    taskId: 'two',
  });
  toast().actions![1].run();
  expect(changeTodo).toHaveBeenCalledWith(
    'note-two',
    'two',
    'complete',
    'group:work',
  );
});
test('removed or newly locked tasks cannot be acted on by an old toast', () => {
  tick();
  const shown = toast();
  jest.mocked(listTodos).mockReturnValue([]);
  mockLocks();
  shown.actions![1].run();
  expect(changeTodo).not.toHaveBeenCalled();
});
test('no reminders or data reads while inactive, private, asleep or disabled', () => {
  mockFocused = false;
  tick();
  expect(showAppToast).not.toHaveBeenCalled();
  mockPrivate = true;
  mockFocused = true;
  mockPrefs();
  jest.advanceTimersByTime(60 * 60000);
  expect(listTodos).not.toHaveBeenCalled();
  mockPrivate = false;
  powerMonitor.emit('suspend');
  jest.advanceTimersByTime(60 * 60000);
  expect(listTodos).not.toHaveBeenCalled();
  powerMonitor.emit('resume');
  mockSchedule.enabled = false;
  mockPrefs();
  expect(jest.getTimerCount()).toBe(0);
});
test('resume schedules the next slot and never catches up; empty Today stays quiet', () => {
  powerMonitor.emit('suspend');
  jest.advanceTimersByTime(91 * 60000);
  powerMonitor.emit('resume');
  expect(showAppToast).not.toHaveBeenCalled();
  jest.mocked(listTodos).mockReturnValue([]);
  jest.advanceTimersByTime(29 * 60000);
  expect(showAppToast).not.toHaveBeenCalled();
});
test('untrusted/private IPC and malformed task references are rejected; observers stay bounded', () => {
  expect(() => select({}, false)).toThrow('Unauthorized');
  expect(() => select({ noteId: 'bad id', taskId: 'task' })).toThrow('Invalid');
  for (let index = 0; index < 20; index++) {
    select();
    select({ noteId: 'note-one', taskId: 'one' });
  }
  expect(mockOwner.listenerCount('closed')).toBe(1);
  mockPrivate = true;
  expect(() => select()).toThrow('Unauthorized');
});
