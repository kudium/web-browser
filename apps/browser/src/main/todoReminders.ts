import {
  app,
  BrowserWindow,
  ipcMain,
  powerMonitor,
  type WebContents,
} from 'electron';
import {
  defaultTodoReminders,
  type TodoReminderSignal,
} from '../browser/reminders';
import { localDay, orderedToday, type TodoEntry } from '../browser/todos';
import {
  getBrowserPreferences,
  onBrowserPreferencesChanged,
} from './preferences';
import { isPrivateSession } from './privateSessions';
import { listTodos, changeTodo } from './todos';
import { onTodosChanged } from './todoEvents';
import { getGroupLocks } from './groupLocks';
import { showAppToast, dismissAppToast } from './appToast';
import { ReminderScheduler } from './reminderScheduler';

const toastId = 'today-task-reminder';
const key = (task: TodoReminderSignal) => `${task.noteId}:${task.taskId}`;
export function registerTodoReminders(
  isTrusted: (contents: WebContents) => boolean,
) {
  let sleeping = false;
  let locked = false;
  let lastOwner: BrowserWindow | undefined;
  let cache: TodoEntry[] | undefined;
  let cacheDay = '';
  let lastTask = '';
  let snoozedTask: TodoReminderSignal | undefined;
  let toastOwner: number | undefined;
  const selections = new Map<number, TodoReminderSignal>();
  const observers = new Map<BrowserWindow, () => void>();
  const schedule = () =>
    getBrowserPreferences().todoReminders || defaultTodoReminders;
  const eligible = (window: BrowserWindow) =>
    !window.isDestroyed() &&
    !window.webContents.isDestroyed() &&
    isTrusted(window.webContents) &&
    !isPrivateSession(window.webContents.session) &&
    window.isVisible() &&
    !window.isMinimized();
  const owner = () => {
    let focused = BrowserWindow.getFocusedWindow();
    while (focused && !isTrusted(focused.webContents))
      focused = focused.getParentWindow();
    if (focused && eligible(focused)) {
      lastOwner = focused;
      return focused;
    }
    return !schedule().pauseWhenInactive && lastOwner && eligible(lastOwner)
      ? lastOwner
      : undefined;
  };
  const tasks = () => {
    const day = localDay();
    if (!cache || cacheDay !== day) {
      cache = orderedToday(
        listTodos(undefined, true).filter(
          (task) => !task.completedAt && task.today === day,
        ),
      );
      cacheDay = day;
    }
    return cache;
  };
  const scheduler = new ReminderScheduler(
    schedule,
    () => !sleeping && !locked && !!owner(),
    () => {
      try {
        const window = owner();
        if (!window) return;
        const entries = tasks();
        const selected = snoozedTask || selections.get(window.id);
        snoozedTask = undefined;
        const previous = entries.findIndex(
          (task) => `${task.noteId}:${task.id}` === lastTask,
        );
        const task =
          entries.find(
            (item) => selected && `${item.noteId}:${item.id}` === key(selected),
          ) || entries[(previous + 1) % entries.length];
        if (!task) return;
        lastTask = `${task.noteId}:${task.id}`;
        const current = () => {
          if (!schedule().enabled || sleeping || locked || !eligible(window))
            return undefined;
          if (schedule().pauseWhenInactive && owner()?.id !== window.id)
            return undefined;
          return tasks().find(
            (item) =>
              item.noteId === task.noteId &&
              item.id === task.id &&
              item.scope === task.scope,
          );
        };
        const signal = { noteId: task.noteId, taskId: task.id };
        toastOwner = window.id;
        void showAppToast(window, {
          id: toastId,
          title: 'On your Today list',
          message: task.title.slice(0, 500),
          durationMs: 15000,
          actions: [
            {
              label: 'Open',
              run: () => {
                if (current())
                  window.webContents.send('open-saved-note', {
                    id: task.noteId,
                    taskId: task.id,
                  });
              },
            },
            {
              label: 'Done',
              run: () => {
                if (current())
                  changeTodo(task.noteId, task.id, 'complete', task.scope);
              },
            },
            {
              label: 'Snooze 15m',
              run: () => {
                if (current()) {
                  snoozedTask = signal;
                  scheduler.snooze();
                }
              },
            },
          ],
        }).catch(() => {});
        window.webContents.send('todo-reminder', signal);
      } catch {
        /* Storage unavailable: skip the reminder, never surface stale content. */
      }
    },
  );
  const refresh = () => {
    dismissAppToast(toastId);
    scheduler.update();
  };
  const invalidate = () => {
    cache = undefined;
    refresh();
  };
  let savedSchedule = JSON.stringify(schedule());
  const preferencesChanged = () => {
    const next = JSON.stringify(schedule());
    if (next === savedSchedule) return;
    savedSchedule = next;
    refresh();
  };
  const stops = [
    onTodosChanged(invalidate),
    getGroupLocks().subscribe(invalidate),
    onBrowserPreferencesChanged(preferencesChanged),
  ];
  // Native focus transitions may move to a toast child window. Coalesce their events.
  let queued: ReturnType<typeof setImmediate> | undefined;
  const focus = () => {
    if (queued) return;
    queued = setImmediate(() => {
      queued = undefined;
      if (owner()?.id !== toastOwner) dismissAppToast(toastId);
      scheduler.update();
    });
  };
  app.on('browser-window-focus', focus);
  app.on('browser-window-blur', focus);
  app.on('browser-window-created', focus);
  ipcMain.handle(
    'browser-todo-reminder',
    (event, selection?: TodoReminderSignal) => {
      if (
        !isTrusted(event.sender) ||
        event.senderFrame !== event.sender.mainFrame ||
        isPrivateSession(event.sender.session)
      )
        throw new Error('Unauthorized reminder request.');
      const window = BrowserWindow.fromWebContents(event.sender);
      if (!window || window.isDestroyed()) return;
      if (
        selection !== undefined &&
        (!selection ||
          Object.keys(selection).some(
            (field) => !['noteId', 'taskId'].includes(field),
          ) ||
          ![selection.noteId, selection.taskId].every(
            (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id),
          ))
      )
        throw new Error('Invalid reminder task.');
      if (!observers.has(window)) {
        const close = () => {
          selections.delete(window.id);
          observers.delete(window);
          focus();
        };
        observers.set(window, close);
        window.once('closed', close);
      }
      if (selection) selections.set(window.id, { ...selection });
      else selections.delete(window.id);
    },
  );
  const suspend = () => {
    sleeping = true;
    refresh();
  };
  const resume = () => {
    sleeping = false;
    invalidate();
  };
  const lock = () => {
    locked = true;
    refresh();
  };
  const unlock = () => {
    locked = false;
    invalidate();
  };
  let disposed = false;
  void app
    .whenReady()
    .then(() => {
      if (disposed) return undefined;
      powerMonitor.on('suspend', suspend);
      powerMonitor.on('resume', resume);
      powerMonitor.on('lock-screen', lock);
      powerMonitor.on('unlock-screen', unlock);
      scheduler.update();
      return undefined;
    })
    .catch(() => {
      scheduler.dispose();
    });
  app.once('before-quit', () => {
    disposed = true;
    scheduler.dispose();
    dismissAppToast(toastId);
    clearImmediate(queued);
    stops.forEach((stop) => stop());
    selections.clear();
    observers.forEach((close, window) =>
      window.removeListener('closed', close),
    );
    observers.clear();
    app.removeListener('browser-window-focus', focus);
    app.removeListener('browser-window-blur', focus);
    app.removeListener('browser-window-created', focus);
    powerMonitor.removeListener('suspend', suspend);
    powerMonitor.removeListener('resume', resume);
    powerMonitor.removeListener('lock-screen', lock);
    powerMonitor.removeListener('unlock-screen', unlock);
    ipcMain.removeHandler('browser-todo-reminder');
  });
}
