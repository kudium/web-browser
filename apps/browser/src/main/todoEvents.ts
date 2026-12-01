import { BrowserWindow } from 'electron';
const listeners = new Set<() => void>();
export function onTodosChanged(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
/** A content-free event prevents ordinary note autosave from refreshing task queues. */
export function todosChanged() {
  listeners.forEach(listener => {
    try { listener(); } catch { /* An observer cannot fail a committed task change. */ }
  });
  for (const window of BrowserWindow?.getAllWindows?.() || []) {
    try {
      if (!window.isDestroyed()) window.webContents.send('todos-changed');
    } catch {
      /* A closed observer cannot fail a committed task change. */
    }
  }
}
