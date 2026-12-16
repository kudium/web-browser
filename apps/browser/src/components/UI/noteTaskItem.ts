/* Task rows in a note: the shared Tiptap item plus a quiet date control. */
import type { Editor } from '@tiptap/react';
import { InputRule } from '@tiptap/react';
import { TaskItem, type TaskItemOptions } from '@tiptap/extension-list';
import type { Node as DocumentNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { localDay, type TodoItem } from '../../browser/todos';
import { taskDateLabel } from './TodoDatePicker';

/** Where a popup for a task belongs, measured each time it is positioned. */
export interface NoteTaskAnchor {
  /** Lets the popup follow scrolling and resizing of the note. */
  contextElement: HTMLElement;
  getBoundingClientRect: () => DOMRect;
}
interface NoteTaskOptions extends TaskItemOptions {
  onSchedule?: (index: number, anchor: NoteTaskAnchor) => void;
}

/** Written checkboxes in order; an empty one has no record yet. */
function writtenTasks(doc: DocumentNode) {
  const tasks: { node: DocumentNode; position: number }[] = [];
  doc.descendants((node, position) => {
    if (node.type.name === 'taskItem' && node.firstChild?.textContent.trim())
      tasks.push({ node, position });
    return !node.isTextblock;
  });
  return tasks;
}
const words = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Attach saved identities and dates without an edit, autosave or undo step. */
export function syncNoteTasks(editor: Editor, items: TodoItem[]) {
  const { tr } = editor.state;
  let next = 0;
  writtenTasks(tr.doc).forEach(({ node, position }) => {
    const text = words(node.firstChild!.textContent);
    const found = items.findIndex(
      (item, index) =>
        index >= next &&
        (words(item.title) === text ||
          // Long titles are stored shortened.
          (item.title.length > 400 && text.startsWith(words(item.title)))),
    );
    const item = found < 0 ? undefined : items[found];
    if (item) next = found + 1;
    const taskId = item?.id || null;
    const due = item?.today || null;
    if (node.attrs.taskId !== taskId || node.attrs.due !== due)
      tr.setNodeMarkup(position, undefined, { ...node.attrs, taskId, due });
  });
  if (tr.docChanged)
    editor.view.dispatch(
      tr.setMeta('preventUpdate', true).setMeta('addToHistory', false),
    );
}

export function focusNoteTask(editor: Editor, id: string) {
  const task = writtenTasks(editor.state.doc).find(
    ({ node }) => node.attrs.taskId === id,
  );
  if (!task) return;
  editor
    .chain()
    .focus(task.position + 1 + task.node.firstChild!.nodeSize - 1, {
      scrollIntoView: true,
    })
    .run();
}

/**
 * Saving may redraw a task's date, so look the control up each time instead of
 * keeping it. A completed task has none and uses its first line.
 */
function taskAnchor(view: EditorView, index: number): NoteTaskAnchor {
  let last = new DOMRect();
  return {
    contextElement: view.dom,
    getBoundingClientRect: () => {
      if (view.isDestroyed) return last;
      const control = view.dom.querySelector(`[data-task-index="${index}"]`);
      if (control) last = control.getBoundingClientRect();
      else {
        const task = writtenTasks(view.state.doc)[index];
        if (task) {
          const at = view.coordsAtPos(task.position + 2);
          last = new DOMRect(at.left, at.top, 1, at.bottom - at.top);
        }
      }
      return last;
    },
  };
}

export function noteTaskAtSelection(editor: Editor) {
  const { from } = editor.state.selection;
  const tasks = writtenTasks(editor.state.doc);
  // The innermost task holding the caret is the last one that starts before it.
  let index = -1;
  tasks.forEach(({ node, position }, i) => {
    if (from > position && from < position + node.nodeSize) index = i;
  });
  if (index < 0) return undefined;
  return {
    index,
    anchor: () => taskAnchor(editor.view, index),
  };
}

const CALENDAR =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v4M16 2v4M3 10h18"/><rect x="3" y="4" width="18" height="18" rx="2"/></svg>';

export const NoteTaskItem = TaskItem.extend<NoteTaskOptions>({
  addAttributes() {
    return {
      ...this.parent?.(),
      // Live only in the editor; Markdown and the clipboard never carry them.
      taskId: { default: null, keepOnSplit: false, rendered: false },
      due: { default: null, keepOnSplit: false, rendered: false },
    };
  },
  addInputRules() {
    return [
      // "- " has already begun a bullet when "[ ] " is typed.
      new InputRule({
        find: /^\s*\[([ x])?\]\s$/,
        handler: ({ state, range, chain }) => {
          const { $from } = state.selection;
          if ($from.node(-1)?.type.name !== 'listItem') return null;
          chain().deleteRange(range).toggleTaskList().run();
          return undefined;
        },
      }),
      ...(this.parent?.() || []),
    ];
  },
  addProseMirrorPlugins() {
    const { onSchedule } = this.options;
    if (!onSchedule) return [];
    let drawn: { doc: DocumentNode; set: DecorationSet } | undefined;
    const draw = (doc: DocumentNode) => {
      if (drawn?.doc === doc) return drawn.set;
      const set = DecorationSet.create(
        doc,
        writtenTasks(doc).flatMap(({ node, position }, index) => {
          if (node.attrs.checked) return [];
          const due = node.attrs.due as string | null;
          const title = node.firstChild!.textContent;
          return [
            Decoration.widget(
              position + 1 + node.firstChild!.nodeSize - 1,
              (view) => {
                const button = view.dom.ownerDocument.createElement('button');
                button.type = 'button';
                button.className = 'note-task-date';
                button.contentEditable = 'false';
                button.tabIndex = -1;
                button.dataset.taskIndex = String(index);
                button.setAttribute('aria-label', `Set date for ${title}`);
                button.title = due ? `Scheduled for ${due}` : 'Set date';
                button.innerHTML = CALENDAR;
                if (due) {
                  button.dataset.due = due;
                  if (due === localDay()) button.dataset.day = 'today';
                  button.append(taskDateLabel(due));
                }
                button.addEventListener('mousedown', (event) =>
                  event.preventDefault(),
                );
                button.addEventListener('click', () =>
                  onSchedule(index, taskAnchor(view, index)),
                );
                return button;
              },
              {
                side: 1,
                key: `${index}:${due}:${title}`,
                ignoreSelection: true,
              },
            ),
          ];
        }),
      );
      drawn = { doc, set };
      return set;
    };
    return [
      new Plugin({
        key: new PluginKey('noteTaskDates'),
        props: { decorations: (state) => draw(state.doc) },
      }),
    ];
  },
});
