import { lazy, Suspense, useId, useMemo, useRef, useState } from 'react';
import { renderAIMessage } from './AIMessage';
const MarkdownNoteEditor = lazy(() =>
  import('./MarkdownNoteEditor').then((module) => ({
    default: module.MarkdownNoteEditor,
  })),
);
/** Render stored Markdown cheaply; mount the shared rich editor only for the edited task. */
export function TaskTextEditor({
  title,
  markdown,
  disabled,
  onSave,
  plain = false,
}: {
  title: string;
  markdown: string;
  disabled: boolean;
  plain?: boolean;
  onSave: (title: string, markdown?: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const hintId = useId();
  const [error, setError] = useState('');
  const value = useRef(markdown);
  const html = useMemo(
    () => (plain ? '' : renderAIMessage(markdown)),
    [markdown, plain],
  );
  const finish = () => {
    if (value.current !== markdown) {
      const document = new DOMParser().parseFromString(
        renderAIMessage(value.current),
        'text/html',
      );
      document.body
        .querySelectorAll('p,li,blockquote')
        .forEach((node) => node.append('\n'));
      const plain = (document.body.textContent || '').trim();
      if (!plain || plain.length > 500 || value.current.length > 30000) {
        setError('Keep task text between 1 and 500 characters.');
        return;
      }
      onSave(plain, value.current);
    }
    setEditing(false);
  };
  return (
    <div
      className="todo-rich-text"
      onBlur={(event) => {
        if (
          editing &&
          !event.currentTarget.contains(event.relatedTarget as Node | null)
        )
          finish();
      }}
    >
      {editing ? (
        <Suspense fallback={<span>{title}</span>}>
          <MarkdownNoteEditor
            autoFocus
            markdown={value.current}
            label={`Task title: ${title}`}
            onChange={(text) => {
              value.current = text;
            }}
            onSelectionChange={() => {}}
            onFocusTitle={finish}
          />
        </Suspense>
      ) : plain ? (
        <textarea
          rows={1}
          className="todo-title"
          aria-label={`Task title: ${title}`}
          aria-describedby={hintId}
          key={title}
          defaultValue={title}
          maxLength={500}
          disabled={disabled}
          onKeyDown={(event) => {
            if (
              event.key !== 'Enter' ||
              event.nativeEvent.isComposing ||
              event.shiftKey
            )
              return;
            event.preventDefault();
            if (event.altKey) {
              value.current = event.currentTarget.value.replace(
                /([\\`*_[\]{}<>])/g,
                '\\$1',
              );
              setError('');
              setEditing(true);
            } else event.currentTarget.blur();
          }}
          onBlur={(event) => {
            const text = event.currentTarget.value.trim();
            if (text && text !== title) onSave(text);
            else event.currentTarget.value = title;
          }}
        />
      ) : (
        <div
          className="todo-title todo-markdown-preview ai-markdown"
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-label={`Edit task: ${title}`}
          onClick={(event) => {
            if (!disabled && !(event.target as HTMLElement).closest('a')) {
              value.current = markdown;
              setEditing(true);
            }
          }}
          onKeyDown={(event) => {
            if (!disabled && (event.key === 'Enter' || event.key === ' ')) {
              event.preventDefault();
              value.current = markdown;
              setEditing(true);
            }
          }}
          dangerouslySetInnerHTML={{ __html: html }}
        />
      )}
      {plain && (
        <span id={hintId} className="visually-hidden">
          Enter to save. Shift+Enter for a new line. Alt+Enter to format text;
          use Command or Control+B for bold.
        </span>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
