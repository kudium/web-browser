/* Optional refs and props have functional defaults. */
/* eslint-disable react/require-default-props */
import { forwardRef, useImperativeHandle, useEffect, useRef } from 'react';
import type { Editor } from '@tiptap/react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { TaskList } from '@tiptap/extension-list';
import {
  TableCell,
  TableHeader,
  TableKit,
} from '@tiptap/extension-table';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import { common, createLowlight } from 'lowlight';
import { browser } from '../../browser/client';
import { useAIPagePreference } from '../../utils/useAIPagePreference';
import { useAssistantPanelDocument } from './AssistantPanelContext';
import type { NativeMenuItem } from '../../browser/nativeUi';
import type { TodoItem } from '../../browser/todos';
import {
  NoteTaskItem,
  focusNoteTask,
  noteTaskAtSelection,
  syncNoteTasks,
  type NoteTaskAnchor,
} from './noteTaskItem';
import { NoteTable } from './noteTable';

const lowlight = createLowlight(common);
// A Markdown table cell is one line of text: no headings, lists or code blocks.
const NoteTableCell = TableCell.extend({ content: 'paragraph+' });
const NoteTableHeader = TableHeader.extend({ content: 'paragraph+' });

export type NoteFormat =
  | 'bold'
  | 'italic'
  | 'heading'
  | 'list'
  | 'code'
  | 'inlineCode'
  | 'checklist'
  | 'table';
export type NoteEditorHandle = {
  format: (command: NoteFormat) => void;
  focusStart: () => void;
  focusEnd: () => void;
  showFormatMenu: () => void;
  /** Formatted text for other apps; Markdown travels beside it. */
  html: () => string;
};

/** One format list for the toolbar and the text menu, built on request. */
function formatItems(editor: Editor): NativeMenuItem[] {
  const hasSelection = !editor.state.selection.empty;
  const inTable = editor.isActive('table');
  const style = (
    id: string,
    label: string,
    active: boolean,
  ): NativeMenuItem => ({
    id,
    label,
    type: 'checkbox',
    checked: active,
    enabled: !inTable,
  });
  const mark = (id: string, label: string, active = id) => ({
    ...style(id, label, editor.isActive(active)),
    enabled: hasSelection,
  });
  return [
    style('title', 'Title', editor.isActive('heading', { level: 1 })),
    style('heading', 'Heading', editor.isActive('heading', { level: 2 })),
    style('subheading', 'Subheading', editor.isActive('heading', { level: 3 })),
    style('paragraph', 'Body', editor.isActive('paragraph')),
    { type: 'separator' },
    mark('bold', 'Bold'),
    mark('italic', 'Italic'),
    mark('underline', 'Underline'),
    mark('strike', 'Strikethrough'),
    mark('inlineCode', 'Inline Code', 'code'),
    { id: 'clear', label: 'Remove Formatting', enabled: hasSelection },
    { type: 'separator' },
    style('checklist', 'Checklist', editor.isActive('taskList')),
    style('list', 'Bulleted List', editor.isActive('bulletList')),
    style('orderedList', 'Numbered List', editor.isActive('orderedList')),
    style('quote', 'Quote', editor.isActive('blockquote')),
    style('code', 'Code Block', editor.isActive('codeBlock')),
    { id: 'divider', label: 'Divider', enabled: !inTable },
  ];
}
/** The headings stay first: Markdown has no table without them. */
function tableItems(editor: Editor): NativeMenuItem[] {
  const inHeadings = editor.isActive('tableHeader');
  return [
    { id: 'rowBefore', label: 'Add Row Above', enabled: !inHeadings },
    { id: 'rowAfter', label: 'Add Row Below' },
    { id: 'columnBefore', label: 'Add Column Before' },
    { id: 'columnAfter', label: 'Add Column After' },
    { type: 'separator' },
    { id: 'deleteRow', label: 'Delete Row', enabled: !inHeadings },
    { id: 'deleteColumn', label: 'Delete Column' },
    { id: 'deleteTable', label: 'Delete Table' },
  ];
}

function runFormat(
  editor: Editor,
  action: string,
  selection = editor.state.selection,
) {
  const chain = editor
    .chain()
    .setTextSelection({ from: selection.from, to: selection.to })
    .focus();
  // Tables and dividers stand on their own, never inside a checkbox or quote.
  const onOwnLine = () => {
    const { $to } = selection;
    return $to.depth > 1
      ? chain
          .insertContentAt($to.after(1), { type: 'paragraph' })
          .setTextSelection($to.after(1) + 1)
      : chain;
  };
  const commands: Record<string, () => typeof chain> = {
    undo: () => chain.undo(),
    redo: () => chain.redo(),
    bold: () => chain.toggleBold(),
    italic: () => chain.toggleItalic(),
    underline: () => chain.toggleUnderline(),
    strike: () => chain.toggleStrike(),
    inlineCode: () => chain.toggleCode(),
    clear: () => chain.unsetAllMarks(),
    title: () => chain.toggleHeading({ level: 1 }),
    heading: () => chain.toggleHeading({ level: 2 }),
    subheading: () => chain.toggleHeading({ level: 3 }),
    paragraph: () => chain.setParagraph(),
    checklist: () => chain.toggleTaskList(),
    list: () => chain.toggleBulletList(),
    orderedList: () => chain.toggleOrderedList(),
    quote: () => chain.toggleBlockquote(),
    code: () => chain.toggleCodeBlock(),
    divider: () => onOwnLine().setHorizontalRule(),
    table: () =>
      onOwnLine().insertTable({ rows: 3, cols: 3, withHeaderRow: true }),
    rowBefore: () => chain.addRowBefore(),
    columnBefore: () => chain.addColumnBefore(),
    rowAfter: () => chain.addRowAfter(),
    columnAfter: () => chain.addColumnAfter(),
    deleteRow: () => chain.deleteRow(),
    deleteColumn: () => chain.deleteColumn(),
    deleteTable: () => chain.deleteTable(),
  };
  commands[action]?.().run();
}

/**
 * The menu acts on what was clicked, not on where the caret was. macOS also
 * selects the clicked word, which the editor has not read yet.
 */
function selectAtPointer(editor: Editor, x: number, y: number) {
  const { view, state } = editor;
  const at = view.posAtCoords({ left: x, top: y })?.pos;
  if (at === undefined) return;
  const { from, to, empty } = state.selection;
  if (!empty && at >= from && at <= to) return;
  const word = view.dom.ownerDocument.getSelection();
  let range = { from: at, to: at };
  if (
    word?.anchorNode &&
    word.focusNode &&
    view.dom.contains(word.anchorNode) &&
    view.dom.contains(word.focusNode)
  ) {
    const ends = [
      view.posAtDOM(word.anchorNode, word.anchorOffset),
      view.posAtDOM(word.focusNode, word.focusOffset),
    ].sort((a, b) => a - b);
    if (at >= ends[0] && at <= ends[1]) range = { from: ends[0], to: ends[1] };
  }
  editor.commands.setTextSelection(range);
}

// Mount per note: subsequent autosaves must not reset selection or undo history.
export const MarkdownNoteEditor = forwardRef<
  NoteEditorHandle,
  {
    markdown: string;
    externalRevision?: number;
    label?: string;
    autoFocus?: boolean;
    onChange: (markdown: string) => void;
    onSelectionChange: (selected: boolean) => void;
    onFocusTitle: () => void;
    /** Saved tasks in document order; supplies their dates. */
    tasks?: TodoItem[];
    focusTask?: string;
    /** `index` counts the note's written checkboxes from the top. */
    onSchedule?: (index: number, anchor: NoteTaskAnchor) => void;
  }
>(({ markdown, externalRevision = 0, label = 'Note content', autoFocus = false, onChange, onSelectionChange, onFocusTitle, tasks, focusTask, onSchedule }, ref) => {
  const schedule = useRef(onSchedule);
  schedule.current = onSchedule;
  const panelDocument = useAssistantPanelDocument();
  const [wrap, setWrap] = useAIPagePreference('noteWrap', true);
  const editor = useEditor({
    shouldRerenderOnTransaction: false,
    autofocus: autoFocus ? 'start' : false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        codeBlock: false,
      }),
      CodeBlockLowlight.configure({ lowlight }),
      TaskList,
      NoteTaskItem.configure({
        nested: true,
        a11y: {
          checkboxLabel: (node) =>
            `Complete ${node.firstChild?.textContent || 'empty task'}`,
        },
        onSchedule: onSchedule
          ? (index, anchor) => schedule.current?.(index, anchor)
          : undefined,
      }),
      TableKit.configure({
        table: false,
        tableCell: false,
        tableHeader: false,
      }),
      NoteTable,
      NoteTableCell,
      NoteTableHeader,
      Markdown,
    ],
    content: markdown,
    contentType: 'markdown',
    editorProps: {
      handleKeyDown: (view, event) => {
        if (
          event.key === 'ArrowUp' &&
          !event.isComposing &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.altKey &&
          !event.shiftKey &&
          view.state.selection.empty &&
          view.state.selection.from === 1
        ) {
          event.preventDefault();
          onFocusTitle();
          return true;
        }
        return false;
      },
      attributes: {
        role: 'textbox',
        'aria-label': label,
        'aria-multiline': 'true',
        class: 'ai-markdown notes-rich-editor',
      },
    },
    // The editor keeps an empty last line to click into; it is not writing.
    onUpdate: ({ editor: current }) =>
      onChange(current.getMarkdown().replace(/\n+$/, '')),
  });
  const appliedRevision=useRef(externalRevision);
  useEffect(()=>{
    if(!editor || appliedRevision.current===externalRevision) return;
    appliedRevision.current=externalRevision;
    const {from,to}=editor.state.selection;
    editor.chain().setContent(markdown,{contentType:'markdown',emitUpdate:false}).setMeta('addToHistory',false).run();
    const end=editor.state.doc.content.size;
    editor.commands.setTextSelection({from:Math.min(from,end),to:Math.min(to,end)});
  },[editor,externalRevision,markdown]);
  useEffect(() => {
    if (editor && !editor.isDestroyed && tasks) syncNoteTasks(editor, tasks);
  }, [editor, tasks, externalRevision]);
  useEffect(() => {
    if (editor && !editor.isDestroyed && focusTask)
      focusNoteTask(editor, focusTask);
  }, [editor, focusTask]);
  useEffect(() => {
    if (!editor || editor.isDestroyed) return undefined;
    editor.view.updateRoot();
    // ProseMirror's selection observer stays on its original renderer document.
    const selectionChanged = () =>
      document.dispatchEvent(new Event('selectionchange'));
    if (panelDocument !== document)
      panelDocument.addEventListener('selectionchange', selectionChanged);
    return () =>
      panelDocument.removeEventListener('selectionchange', selectionChanged);
  }, [editor, panelDocument]);
  const showTextMenu = async () => {
    if (!editor || editor.isDestroyed) return;
    const { doc, selection } = editor.state;
    const hasSelection = !selection.empty;
    const task = onSchedule && noteTaskAtSelection(editor);
    const items: NativeMenuItem[] = [
      { id: 'wrap', label: 'Wrap text', type: 'checkbox', checked: wrap },
      { type: 'separator' },
      { id: 'undo', label: 'Undo', enabled: editor.can().undo() },
      { id: 'redo', label: 'Redo', enabled: editor.can().redo() },
      { type: 'separator' },
      { label: 'Cut', role: 'cut', enabled: hasSelection },
      { label: 'Copy', role: 'copy', enabled: hasSelection },
      { label: 'Paste', role: 'paste' },
      { label: 'Paste and Match Style', role: 'pasteAndMatchStyle' },
      { label: 'Select All', role: 'selectAll' },
      { type: 'separator' },
      {
        label: 'Format',
        submenu: formatItems(editor),
      },
      ...(editor.isActive('table')
        ? [{ label: 'Table', submenu: tableItems(editor) }]
        : []),
      ...(task ? [{ id: 'schedule', label: 'Set Task Date…' }] : []),
    ];
    editor.view.focus();
    const action = await browser.nativeMenu(items);
    if (action === 'wrap') {
      setWrap(!wrap);
      return;
    }
    if (!action || editor.isDestroyed || !editor.state.doc.eq(doc)) return;
    if (action === 'schedule') {
      if (task) onSchedule?.(task.index, task.anchor());
      return;
    }
    runFormat(editor, action, selection);
  };
  const showFormatMenu = async (items: NativeMenuItem[]) => {
    if (!editor || editor.isDestroyed) return;
    const { doc, selection } = editor.state;
    const action = await browser.nativeMenu(items);
    // A menu answered after the text changed must not format the wrong words.
    if (action && !editor.isDestroyed && editor.state.doc.eq(doc))
      runFormat(editor, action, selection);
  };
  const empty = useEditorState({
    editor,
    selector: ({ editor: current }) => !!current?.isEmpty,
  });
  const selected = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      !!current && !current.state.selection.empty,
  });
  useEffect(() => {
    onSelectionChange(!!selected);
  }, [selected, onSelectionChange]);
  useImperativeHandle(
    ref,
    () => ({
      focusStart() {
        editor?.commands.focus('start');
      },
      focusEnd() {
        editor?.commands.focus('end');
      },
      html: () => editor?.getHTML() || '',
      showFormatMenu() {
        if (editor) showFormatMenu(formatItems(editor)).catch(() => {});
      },
      format(command) {
        if (!editor) return;
        if (command === 'table' && editor.isActive('table'))
          showFormatMenu(tableItems(editor)).catch(() => {});
        else runFormat(editor, command);
      },
    }),
    [editor]
  );
  return (
    <EditorContent
      editor={editor}
      className="notes-rich-surface"
      data-empty={empty}
      data-wrap={wrap}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (editor && !editor.isDestroyed)
          selectAtPointer(editor, event.clientX, event.clientY);
        showTextMenu().catch(() => {});
      }}
      onKeyDown={(event) => {
        if (
          event.key === 'ContextMenu' ||
          (event.shiftKey && event.key === 'F10')
        ) {
          event.preventDefault();
          event.stopPropagation();
          showTextMenu().catch(() => {});
        }
      }}
    />
  );
});
MarkdownNoteEditor.displayName = 'MarkdownNoteEditor';
