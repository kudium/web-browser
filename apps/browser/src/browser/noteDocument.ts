/**
 * A note is one Markdown document. Its checkboxes are also task records, so
 * Today, dates, AI and backups keep one stable ID per task.
 *
 * Each fact has one home: stored Markdown keeps only a task's place
 * (`- [ ] task:ID`); the record keeps its words, date and completion. The
 * editor, Markdown view and AI see the expanded document.
 */
import type { TodoItem } from './todos';

export const TASK_LIMIT = 500;
const TITLE_LIMIT = 500;
const TEXT_LIMIT = 30000;
const PLACE = /^(\s*)- \[ \] task:([a-zA-Z0-9_-]{1,100})$/;
const TASK = /^(\s*)[-+*]\s+\[([ xX])\]\s+(\S.*)$/;
const EMPTY_TASK = /^\s*[-+*]\s+\[[ xX]\]\s*$/;
const FENCE = /^\s*(`{3,}|~{3,})/;

const indentOf = (line: string) => line.length - line.trimStart().length;
/** Escapes and spacing differ between editors without changing a task. */
const comparable = (text: string) =>
  text
    .replace(/\\([^\w\s])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();

/** Readable words for a title; formatting stays in the record's Markdown. */
export function plainTaskText(markdown: string): string {
  return markdown
    .replace(/!?\[([^\]]*)\]\((?:[^()\\]|\\.|\([^()]*\))*\)/g, '$1')
    .replace(/<(https?:\/\/[^>\s]+)>/g, '$1')
    .replace(/(^|[^\\])`([^`]*)`/g, '$1$2')
    .replace(/(^|[^\\])(\*\*|__|~~|\+\+)(?=\S)(.*?\S)\2/g, '$1$3')
    .replace(/(^|[^\\\w])([*_])(?=\S)([^*_]*?[^\s\\])\2(?!\w)/g, '$1$3')
    .replace(/\\([^\w\s])/g, '$1')
    .replace(/&nbsp;/g, ' ')
    .trim();
}

/** Plain titles were typed as text, so their symbols must not become marks. */
export const titleIsMarkdown = (title: string) =>
  /https?:\/\/|\*\*|_[^_]+_|`/.test(title);
function taskDocument(item: TodoItem): string {
  const words =
    item.markdown ||
    (titleIsMarkdown(item.title)
      ? item.title
      : item.title.replace(/([\\*_[\]<>~])/g, '\\$1'));
  return item.details ? `${words}\n\n${item.details}` : words;
}

function taskLines(item: TodoItem, indent: string): string[] {
  const [first = '', ...rest] = taskDocument(item)
    .trim()
    .split(/\r?\n/);
  return [
    `${indent}- [${item.completedAt ? 'x' : ' '}] ${first}`,
    ...rest.map((line) => (line.trim() ? `${indent}  ${line}` : '')),
  ];
}

/** The document people read and edit. Records without a place join the end. */
export function expandNote(notes: string, items?: TodoItem[]): string {
  if (!items) return notes;
  const waiting = new Map(items.map((item) => [item.id, item]));
  const output: string[] = [];
  let lastTask = 0;
  notes.split('\n').forEach((line) => {
    const place = PLACE.exec(line);
    if (!place) {
      output.push(line);
      return;
    }
    // A record removed elsewhere, such as from Today, gives up its place.
    const item = waiting.get(place[2]);
    if (!item) return;
    waiting.delete(item.id);
    output.push(...taskLines(item, place[1]));
    lastTask = output.length;
  });
  const added = [...waiting.values()]
    .sort((a, b) => Number(!!a.completedAt) - Number(!!b.completedAt))
    .flatMap((item) => taskLines(item, ''));
  if (!added.length) return output.join('\n');
  if (lastTask) output.splice(lastTask, 0, ...added);
  else {
    while (output.length && !output[output.length - 1].trim()) output.pop();
    if (output.length) output.push('');
    output.push(...added);
  }
  return output.join('\n');
}

/** Records in the order the document shows them. */
export function documentTasks(notes: string, items: TodoItem[] = []) {
  const places = notes.split('\n').map((line) => PLACE.exec(line)?.[2]);
  const placed = items
    .filter((item) => places.includes(item.id))
    .sort((a, b) => places.indexOf(a.id) - places.indexOf(b.id));
  const rest = items
    .filter((item) => !places.includes(item.id))
    .sort((a, b) => Number(!!a.completedAt) - Number(!!b.completedAt));
  return [...placed, ...rest];
}

interface DocumentTask {
  indent: string;
  checked: boolean;
  text: string;
}
function readDocument(markdown: string): (string | DocumentTask)[] {
  const lines = markdown.split('\n');
  const parts: (string | DocumentTask)[] = [];
  let fence = '';
  const inFence = (line: string) => {
    const mark = FENCE.exec(line)?.[1];
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length) {
        fence = '';
      }
      return true;
    }
    if (mark) fence = mark;
    return !!mark;
  };
  for (let i = 0; i < lines.length; i += 1) {
    const task = inFence(lines[i]) ? null : TASK.exec(lines[i]);
    if (!task) {
      parts.push(lines[i]);
    } else {
      const own = [task[3].trimEnd()];
      const depth = task[1].length + 2;
      const blanks: string[] = [];
      while (i + 1 < lines.length) {
        const next = lines[i + 1];
        if (!fence && !next.trim()) blanks.push('');
        else if (
          !fence &&
          (indentOf(next) < depth || TASK.test(next) || EMPTY_TASK.test(next))
        )
          break;
        else {
          inFence(next);
          own.push(
            ...blanks.splice(0),
            next.slice(Math.min(depth, indentOf(next))),
          );
        }
        i += 1;
      }
      parts.push({
        indent: task[1],
        checked: task[2] !== ' ',
        text: own.join('\n'),
      });
      parts.push(...blanks);
    }
  }
  return parts;
}

/** A checklist has only checkboxes; anything else makes it a written note. */
export function describeDocument(markdown: string) {
  const parts = readDocument(markdown);
  const tasks = parts.filter(
    (part): part is DocumentTask => typeof part !== 'string',
  );
  return {
    checklist:
      tasks.length > 0 &&
      parts.every(
        (part) =>
          typeof part !== 'string' || !part.trim() || EMPTY_TASK.test(part),
      ),
    completed: tasks.filter((task) => task.checked).length,
    empty: parts.every(
      (part) =>
        typeof part === 'string' && (!part.trim() || EMPTY_TASK.test(part)),
    ),
  };
}

/** Match edited lines to known tasks: same words first, then same place. */
function matchTasks(
  tasks: DocumentTask[],
  known: TodoItem[],
  retired: TodoItem[],
): (TodoItem | undefined)[] {
  const free = new Map<string, number[]>();
  known.forEach((item, index) => {
    const key = comparable(taskDocument(item));
    free.set(key, [...(free.get(key) || []), index]);
  });
  const used = new Set<number>();
  const match = tasks.map((task) => {
    const index = free.get(comparable(task.text))?.shift();
    if (index !== undefined) used.add(index);
    return index;
  });
  return tasks.map((task, position) => {
    if (match[position] !== undefined) return known[match[position]!];
    const before = match
      .slice(0, position)
      .filter((value) => value !== undefined)
      .pop();
    const after = match
      .slice(position + 1)
      .find((value) => value !== undefined);
    for (
      let index = (before ?? -1) + 1;
      index < (after ?? known.length);
      index += 1
    )
      if (!used.has(index)) {
        used.add(index);
        match[position] = index;
        return known[index];
      }
    // Undoing a deletion brings back the task, not a copy without its date.
    return retired.find(
      (item) =>
        !known.some((entry) => entry.id === item.id) &&
        comparable(taskDocument(item)) === comparable(task.text),
    );
  });
}

export interface NoteParts {
  notes: string;
  /** Every record to store, including ones added elsewhere meanwhile. */
  items: TodoItem[];
  /** The records this document shows: `known` for its next save. */
  shown: TodoItem[];
}

/**
 * Split an edited document into stored Markdown and task records.
 * `known` is what the document last showed; `latest` is what storage holds now.
 * Only differences from `known` are the writer's, so a task completed or added
 * elsewhere while the note was open is kept.
 */
export function splitNote(
  markdown: string,
  known: TodoItem[] = [],
  {
    latest = known,
    retired = [],
    day,
    written = '',
    newId = () => crypto.randomUUID(),
    now = () => new Date().toISOString(),
  }: {
    latest?: TodoItem[];
    retired?: TodoItem[];
    /** The writer's local day: new tasks are for today. Omit to add no dates. */
    day?: string;
    /** Stored Markdown; checkboxes already in it are old text, not new tasks. */
    written?: string;
    newId?: () => string;
    now?: () => string;
  } = {},
): NoteParts {
  const byId = new Map(known.map((item) => [item.id, item]));
  const parts = readDocument(markdown).map((part) => {
    // Stored Markdown may arrive unexpanded, as when only a title changes.
    const item =
      typeof part === 'string' || !part.text.startsWith('task:')
        ? undefined
        : byId.get(part.text.slice(5));
    return item && typeof part !== 'string'
      ? { ...part, text: taskDocument(item), checked: !!item.completedAt }
      : part;
  });
  const tasks = parts.filter(
    (part): part is DocumentTask => typeof part !== 'string',
  );
  const matches = matchTasks(tasks, known, retired);
  const current = new Map(latest.map((item) => [item.id, item]));
  const extras = latest.filter((item) => !byId.has(item.id));
  const shown: TodoItem[] = [];
  const taken = new Set(extras.map((item) => item.id));
  const old = new Set(
    (day ? readDocument(written) : [])
      .filter((part): part is DocumentTask => typeof part !== 'string')
      .map((part) => comparable(part.text)),
  );
  /**
   * A new task takes after its neighbour, as formatting does: beside undated
   * tasks it is a plain list entry, beside a later day it joins that day.
   */
  const dayFor = (place: number): string | undefined => {
    const beside =
      shown[shown.length - 1] ||
      matches.slice(place + 1).find((item) => item !== undefined);
    if (!day || !beside) return day;
    if (!beside.today) return undefined;
    return beside.today > day ? beside.today : day;
  };
  const output: string[] = [];
  let position = 0;
  parts.forEach((part) => {
    if (typeof part === 'string') {
      output.push(part);
      return;
    }
    let base = matches[position];
    position += 1;
    if (base && taken.has(base.id)) base = undefined;
    const [first, ...rest] = part.text.split('\n');
    const details = rest.join('\n').trim();
    const edited =
      !base || comparable(part.text) !== comparable(taskDocument(base));
    const toggled = part.checked !== !!base?.completedAt;
    const stored = base && current.get(base.id);
    // Deleted elsewhere and untouched here: let it go.
    if (base && byId.has(base.id) && !stored && !edited && !toggled) return;
    const title = (plainTaskText(first) || first).slice(0, TITLE_LIMIT).trim();
    if (
      shown.length + extras.length >= TASK_LIMIT ||
      (edited && (first.length > TEXT_LIMIT || details.length > TEXT_LIMIT))
    ) {
      // Beyond the record limits it stays an ordinary checkbox in the text.
      output.push(
        `${part.indent}- [${part.checked ? 'x' : ' '}] ${first}`,
        ...rest.map((line) => (line ? `${part.indent}  ${line}` : '')),
      );
      return;
    }
    const item: TodoItem = {
      ...(stored || base || { id: newId(), title }),
    };
    if (!base && !part.checked && !old.has(comparable(part.text))) {
      const today = dayFor(position - 1);
      if (today)
        Object.assign(item, { today, todayOrder: Date.now() + shown.length });
    }
    if (edited) {
      item.title = title;
      delete item.markdown;
      delete item.details;
      if (first !== title) item.markdown = first;
      if (details) item.details = details;
    }
    if (toggled) {
      if (part.checked) item.completedAt = now();
      else delete item.completedAt;
    }
    taken.add(item.id);
    shown.push(item);
    output.push(`${part.indent}- [ ] task:${item.id}`);
  });
  return { notes: output.join('\n'), items: [...shown, ...extras], shown };
}
