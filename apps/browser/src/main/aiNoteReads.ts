import type { PasswordVault } from './passwordManager/vault';
import { isForToday, localDay } from '../browser/todos';

/** Bounded snapshots through the same encrypted note storage used by the UI. */
export function listAINoteData(
  vault: PasswordVault,
  scope: string | undefined,
  args: Record<string, unknown>,
  todos: boolean,
) {
  const offset = args.offset === undefined ? 0 : Number(args.offset);
  const limit = args.limit === undefined ? 20 : Number(args.limit);
  if (
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > 2000000 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    throw new Error('Use offset >= 0 and limit between 1 and 100.');
  if (args.today !== undefined && typeof args.today !== 'boolean')
    throw new Error('today must be boolean.');
  const day = localDay();
  if (!todos) {
    const notes = vault.aiNoteSummaries(scope);
    const entries = notes.slice(offset, offset + limit).map((note) => ({
      recordId: note.id,
      title: note.title,
      type: note.noteType === 'todo' ? 'todo' : 'note',
      scope: note.scope || 'browser',
      deepLink: `#kudiumbrowser-note-${note.id}`,
    }));
    return {
      notes: entries,
      total: notes.length,
      nextOffset:
        offset + entries.length < notes.length ? offset + entries.length : null,
    };
  }
  const notes = vault.aiNotes(scope, true);
  const tasks = notes.flatMap((note) =>
    (note.todo?.items || [])
      .filter((task) =>
        args.today === true
          ? isForToday(task, day) && !task.completedAt
          : args.today === false
            ? !task.today && !task.completedAt
            : true,
      )
      .map((task) => ({ task, note })),
  );
  if (args.today === true)
    tasks.sort((a, b) => (a.task.todayOrder ?? 0) - (b.task.todayOrder ?? 0));
  const entries: Record<string, unknown>[] = [];
  let bytes = 0;
  for (const { task, note } of tasks.slice(offset, offset + limit)) {
    const entry = {
      ...task,
      taskId: task.id,
      markdown: task.markdown?.slice(0, 2000),
      details: task.details?.slice(0, 2000),
      contentTruncated:
        (task.markdown?.length || 0) > 2000 ||
        (task.details?.length || 0) > 2000,
      recordId: note.id,
      noteTitle: note.title,
      scope: note.scope || 'browser',
    };
    const size = JSON.stringify(entry).length;
    if (bytes + size > 20000) break;
    entries.push(entry);
    bytes += size;
  }
  const hiddenLists = vault.hiddenAITodoLists(scope);
  return {
    todos: entries,
    // Counts only, so an empty result is not mistaken for an empty list.
    listsNotSharedWithAI: hiddenLists || undefined,
    notice: hiddenLists
      ? `${hiddenLists} todo ${hiddenLists === 1 ? 'list is' : 'lists are'} not shared with AI, so ${hiddenLists === 1 ? 'its' : 'their'} tasks are not included. Do not say the user's todos are empty. Ask the user to turn on Allow AI access for the list, or to use Discuss with AI on a task.`
      : undefined,
    localToday: day,
    total: tasks.length,
    nextOffset:
      offset + entries.length < tasks.length ? offset + entries.length : null,
  };
}
