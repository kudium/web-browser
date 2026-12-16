import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { TableKit } from '@tiptap/extension-table';
import { NoteTable, extendNoteTable } from '../components/UI/noteTable';

const open = (markdown: string) =>
  new Editor({
    element: document.createElement('div'),
    extensions: [
      StarterKit,
      TableKit.configure({ table: false }),
      NoteTable,
      Markdown,
    ],
    content: markdown,
    contentType: 'markdown',
  });
const rows = (editor: Editor) =>
  editor
    .getMarkdown()
    .trim()
    .split('\n')
    .map((line) =>
      line
        .split('|')
        .slice(1, -1)
        .map((cell) => cell.trim().replace(/^-+$/, '-')),
    );

beforeAll(() => {
  // jsdom does not lay out text; scrolling to the caret asks for its boxes.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => new DOMRect();
});

it('adds a row or column on each edge and keeps the Markdown table', () => {
  const editor = open('| A | B |\n| --- | --- |\n| 1 | 2 |');
  extendNoteTable(editor.view, 0, 'bottom');
  editor.commands.insertContent('3');
  extendNoteTable(editor.view, 0, 'end');
  editor.commands.insertContent('C');
  extendNoteTable(editor.view, 0, 'start');
  editor.commands.insertContent('No');
  expect(rows(editor)).toEqual([
    ['No', 'A', 'B', 'C'],
    ['-', '-', '-', '-'],
    ['', '1', '2', ''],
    ['', '3', '', ''],
  ]);
  editor.destroy();
});

it('keeps new columns as headings when a table has only headings', () => {
  const editor = open('| A |\n| --- |');
  extendNoteTable(editor.view, 0, 'end');
  extendNoteTable(editor.view, 0, 'start');
  const types: string[] = [];
  editor.state.doc.firstChild!.firstChild!.forEach((cell) =>
    types.push(cell.type.name),
  );
  expect(types).toEqual(['tableHeader', 'tableHeader', 'tableHeader']);
  editor.destroy();
});

it('offers labelled edge controls that stay out of the Tab order', () => {
  const editor = open('| A |\n| --- |\n| 1 |');
  const controls = [
    ...editor.view.dom.querySelectorAll<HTMLButtonElement>('.note-table-add'),
  ];
  expect(controls.map((control) => control.getAttribute('aria-label'))).toEqual(
    ['Add column before', 'Add column after', 'Add row below'],
  );
  expect(controls.every((control) => control.tabIndex === -1)).toBe(true);
  controls[2].click();
  expect(editor.state.doc.firstChild!.childCount).toBe(3);
  editor.destroy();
});
