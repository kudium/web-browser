import { todoDiscussionPrompt, type TodoEntry } from '../../browser/todos';
let pending: { id: string; taskId?: string } | undefined;
export function openTodoNote(id: string, taskId?: string) {
  pending = { id, taskId };
  window.dispatchEvent(
    new CustomEvent('kudiumbrowser-open-note', { detail: id }),
  );
}
export function takeTodoNavigation() {
  const value = pending;
  pending = undefined;
  return value;
}
export function discussTodoWithAI(task: TodoEntry) {
  window.dispatchEvent(
    new CustomEvent('kudiumbrowser-discuss-todo', {
      detail: todoDiscussionPrompt(task),
    }),
  );
}
