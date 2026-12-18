import { addTodo, changeTodo } from './todos';
import type { PasswordVault } from './passwordManager/vault';
import { isTodoDate, localDay } from '../browser/todos';

export function validateAITodo(input: Record<string, unknown>) {
  if (
    typeof input.title !== 'string' ||
    !input.title.trim() ||
    input.title.length > 500
  )
    throw new Error('Provide a task title up to 500 characters.');
  if (
    input.todoDetails !== undefined &&
    (typeof input.todoDetails !== 'string' || input.todoDetails.length > 30000)
  )
    throw new Error('Task details must be Markdown up to 30,000 characters.');
  if (input.today !== undefined && typeof input.today !== 'boolean')
    throw new Error('today must be boolean.');
  if (input.date !== undefined && !isTodoDate(input.date))
    throw new Error('date must be a calendar day such as 2026-12-31.');
  if (input.date !== undefined && input.today !== undefined)
    throw new Error('Provide date or today, not both.');
  if (
    input.destination !== undefined &&
    !['group', 'browser'].includes(input.destination as string)
  )
    throw new Error('Choose group or browser for the todo destination.');
  return {
    title: input.title.trim(),
    details: input.todoDetails as string | undefined,
    /** Every task is for today unless another day, or none, was asked for. */
    date:
      (input.date as string | undefined) ??
      (input.today === false ? undefined : localDay()),
    destination: input.destination === 'browser' ? 'browser' : 'group',
  };
}

/** Append through the UI's storage path without disclosing or granting access to other tasks. */
export function createAITodo(
  input: Record<string, unknown>,
  currentScope?: string,
) {
  const todo = validateAITodo(input);
  const scope = todo.destination === 'browser' ? undefined : currentScope;
  const result = addTodo(
    todo.title,
    todo.date || false,
    scope,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    todo.details,
  );
  return {
    ...result,
    created: true,
    // The stored field: the task's one day, as list_todos returns it.
    today: todo.date,
  };
}

/** Complete, reopen or reschedule a task the AI can already read; nothing else is reachable. */
export function updateAITodo(
  vault: Pick<PasswordVault, 'aiNotes'>,
  input: Record<string, unknown>,
  scope?: string,
) {
  const { recordId, taskId, todoChange, date } = input;
  if (typeof recordId !== 'string' || !recordId || recordId.length > 100 || typeof taskId !== 'string' || !taskId || taskId.length > 100)
    throw new Error('Provide recordId and taskId from list_todos.');
  if (!['complete', 'undo', 'schedule'].includes(todoChange as string))
    throw new Error('todoChange must be complete, undo or schedule.');
  if (todoChange === 'schedule' ? !isTodoDate(date) : date !== undefined)
    throw new Error(todoChange === 'schedule' ? 'schedule needs date as YYYY-MM-DD.' : 'date is only used with schedule.');
  const note = vault.aiNotes(scope, true).find((item) => item.id === recordId);
  const task = note?.todo?.items.find((item) => item.id === taskId);
  if (!note || !task)
    throw new Error('That todo is unavailable or not shared with AI. Use list_todos.');
  if (todoChange === 'complete' && task.completedAt) return { recordId, taskId, completed: true, unchanged: true };
  if (todoChange === 'undo' && !task.completedAt) return { recordId, taskId, completed: false, unchanged: true };
  changeTodo(note.id, taskId, todoChange as string, note.scope, undefined, undefined, undefined, todoChange === 'schedule' ? (date as string) : undefined);
  return {
    recordId,
    taskId,
    title: task.title,
    completed: todoChange === 'complete',
    ...(todoChange === 'schedule' ? { today: date } : {}),
  };
}
