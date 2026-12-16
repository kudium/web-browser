/* Tables in a note: the shared Tiptap table plus add controls on its edges. */
import { Table } from '@tiptap/extension-table';
import type { Node as DocumentNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { TableMap, addColumn, addRow } from '@tiptap/pm/tables';
import type { EditorView, NodeView } from '@tiptap/pm/view';

/** The top edge has none: a Markdown table always starts with its headings. */
const EDGES = [
  ['start', 'Add column before'],
  ['end', 'Add column after'],
  ['bottom', 'Add row below'],
] as const;
export type NoteTableEdge = (typeof EDGES)[number][0];

const PLUS =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14M12 5v14"/></svg>';

/** Grow the table at `position` by one and continue writing in the new cell. */
export function extendNoteTable(
  view: EditorView,
  position: number,
  edge: NoteTableEdge,
) {
  const table = view.state.doc.nodeAt(position);
  if (!view.editable || table?.type.spec.tableRole !== 'table') return;
  const map = TableMap.get(table);
  const tableStart = position + 1;
  const rect = {
    map,
    tableStart,
    table,
    left: 0,
    top: 0,
    right: map.width,
    bottom: map.height,
  };
  const { tr } = view.state;
  if (edge === 'bottom') addRow(tr, rect, map.height);
  else addColumn(tr, rect, edge === 'start' ? 0 : map.width);
  const grown = tr.doc.nodeAt(position)!;
  const cells = TableMap.get(grown);
  const cell =
    tableStart +
    cells.map[
      edge === 'bottom'
        ? cells.width * (cells.height - 1)
        : edge === 'end'
          ? cells.width - 1
          : 0
    ];
  // A table of headings alone gives its new column an ordinary cell.
  const heading = table.firstChild?.firstChild?.type;
  if (edge !== 'bottom' && heading && tr.doc.nodeAt(cell)?.type !== heading)
    tr.setNodeMarkup(cell, heading);
  tr.setSelection(TextSelection.near(tr.doc.resolve(cell + 1)));
  view.dispatch(tr.scrollIntoView());
  view.focus();
  // The caret alone would leave part of the new cell outside a narrow panel.
  (view.nodeDOM(cell) as HTMLElement | null)?.scrollIntoView?.({
    block: 'nearest',
    inline: 'nearest',
  });
}

class NoteTableView implements NodeView {
  dom: HTMLElement;

  contentDOM: HTMLElement;

  private table: HTMLTableElement;

  constructor(
    private node: DocumentNode,
    view: EditorView,
    getPos: () => number | undefined,
  ) {
    const { ownerDocument } = view.dom;
    this.dom = ownerDocument.createElement('div');
    this.dom.className = 'note-table';
    const wrapper = this.dom.appendChild(ownerDocument.createElement('div'));
    wrapper.className = 'tableWrapper';
    this.table = wrapper.appendChild(ownerDocument.createElement('table'));
    this.contentDOM = this.table.appendChild(
      ownerDocument.createElement('tbody'),
    );
    this.measure();
    EDGES.forEach(([edge, label]) => {
      const button = ownerDocument.createElement('button');
      button.type = 'button';
      button.className = 'note-table-add';
      button.dataset.edge = edge;
      button.contentEditable = 'false';
      // Tab moves between cells; the Table menu offers the same actions.
      button.tabIndex = -1;
      button.title = label;
      button.setAttribute('aria-label', label);
      button.innerHTML = `<span>${PLUS}</span>`;
      button.addEventListener('mousedown', (event) => event.preventDefault());
      button.addEventListener('click', () => {
        const position = getPos();
        if (position !== undefined) extendNoteTable(view, position, edge);
      });
      this.dom.append(button);
    });
  }

  /** Columns keep a readable width; a narrow panel scrolls the table. */
  private measure() {
    this.table.style.setProperty(
      '--note-table-columns',
      String(TableMap.get(this.node).width),
    );
  }

  update(node: DocumentNode) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.measure();
    return true;
  }

  stopEvent(event: Event) {
    return !!(event.target as Element | null)?.closest?.('.note-table-add');
  }

  ignoreMutation(mutation: { type: string; target: globalThis.Node }) {
    return (
      mutation.type !== 'selection' &&
      !this.contentDOM.contains(mutation.target)
    );
  }
}

export const NoteTable = Table.extend({
  addNodeView() {
    return ({ node, view, getPos }) => new NoteTableView(node, view, getPos);
  },
}).configure({ resizable: false });
