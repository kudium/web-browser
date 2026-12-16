import { addTodo } from './todos';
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
