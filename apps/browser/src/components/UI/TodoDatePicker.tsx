import { useRef, useState } from 'react';
import { Popover } from '@radix-ui/themes';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { localDay } from '../../browser/todos';
import { PanelPopoverContent } from './PanelDialog';
import type { NoteTaskAnchor } from './noteTaskItem';

const dayFromNow = (days: number) => {
  const next = new Date();
  next.setDate(next.getDate() + days);
  return localDay(next);
};
export function taskDateLabel(date?: string) {
  const today = localDay();
  if (!date) return 'Set date';
  if (date === today) return 'Today';
  if (date === dayFromNow(1)) return 'Tomorrow';
  if (date === dayFromNow(-1)) return 'Yesterday';
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(date.slice(0, 4) !== today.slice(0, 4)
      ? { year: 'numeric' as const }
      : {}),
  });
}

export function TodoDatePicker({
  title,
  date,
  disabled,
  onSave,
  anchor,
  onClose,
}: {
  title: string;
  date?: string;
  disabled: boolean;
  onSave: (date: string) => Promise<boolean>;
  /** Opens at once beside a control drawn by the note editor. */
  anchor?: NoteTaskAnchor;
  onClose?: () => void;
}) {
  const [open, setOpen] = useState(!!anchor);
  const anchorRef = useRef(anchor || null);
  const [selected, setSelected] = useState(date || '');
  const [month, setMonth] = useState(
    date ? new Date(`${date}T12:00:00`) : new Date(),
  );
  const today = localDay();
  const offset = dayFromNow;
  const label = taskDateLabel(date);
  const close = () => {
    setOpen(false);
    onClose?.();
  };
  const start = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  const first = new Date(start);
  first.setDate(1 - start.getDay());
  const days = Array.from({ length: 42 }, (_, index) => {
    const day = new Date(first);
    day.setDate(first.getDate() + index);
    return day;
  });
  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next && disabled) return;
        if (next) {
          setSelected(date || '');
          setMonth(date ? new Date(`${date}T12:00:00`) : new Date());
        }
        setOpen(next);
        if (!next) onClose?.();
      }}
    >
      {anchor ? (
        <Popover.Anchor virtualRef={anchorRef} />
      ) : (
        <Popover.Trigger>
          <button
            className="todo-date-trigger"
            data-scheduled={!!date}
            disabled={disabled}
            aria-label={`Set date for ${title}`}
            title={date ? `Scheduled for ${date}` : 'Set date'}
          >
            <CalendarDays size={14} />
            {date && <span>{label}</span>}
          </button>
        </Popover.Trigger>
      )}
      <PanelPopoverContent
        className="todo-date-popover"
        size="1"
        collisionPadding={8}
        aria-label={`Schedule ${title}`}
        onOpenAutoFocus={(event) => {
          // Start on the chosen day, so no shortcut looks selected.
          const content = event.currentTarget as HTMLElement;
          const day =
            content.querySelector<HTMLElement>('[aria-pressed=true]') ||
            content.querySelector<HTMLElement>('[data-today=true]');
          if (!day) return;
          event.preventDefault();
          day.focus({ preventScroll: true });
          // A short panel scrolls the calendar; its height is known next frame.
          requestAnimationFrame(() =>
            day.scrollIntoView?.({ block: 'nearest' }),
          );
        }}
        onCloseAutoFocus={(event) => {
          if (!anchor) return;
          event.preventDefault();
          const editor = anchor.contextElement;
          const { activeElement, body } = editor.ownerDocument;
          // Return to writing unless another control was chosen meanwhile.
          if (!activeElement || activeElement === body)
            editor.focus({ preventScroll: true });
        }}
      >
        <div className="todo-date-shortcuts">
          {[
            ['Today', 0],
            ['Tomorrow', 1],
            ['Next week', 7],
          ].map(([label, offsetDays]) => (
            <button
              key={label}
              onClick={() => {
                const date = offset(Number(offsetDays));
                setSelected(date);
                setMonth(new Date(`${date}T12:00:00`));
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="todo-date-month">
          <strong>
            {start.toLocaleDateString(undefined, {
              month: 'long',
              year: 'numeric',
            })}
          </strong>
          <button
            aria-label="Previous month"
            onClick={() =>
              setMonth(
                new Date(month.getFullYear(), month.getMonth() - 1, 1, 12),
              )
            }
          >
            <ChevronLeft size={15} />
          </button>
          <button
            aria-label="Next month"
            onClick={() =>
              setMonth(
                new Date(month.getFullYear(), month.getMonth() + 1, 1, 12),
              )
            }
          >
            <ChevronRight size={15} />
          </button>
        </div>
        <div
          className="todo-date-calendar"
          role="group"
          aria-label="Choose date"
        >
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((label, index) => (
            <span aria-hidden="true" key={index}>
              {label}
            </span>
          ))}
          {days.map((day) => {
            const key = localDay(day);
            return (
              <button
                key={key}
                aria-label={key}
                aria-pressed={selected === key}
                data-outside={day.getMonth() !== start.getMonth()}
                data-today={key === today}
                onClick={() => setSelected(key)}
              >
                {day.getDate()}
              </button>
            );
          })}
        </div>
        <div className="todo-date-footer">
          <button
            disabled={disabled}
            onClick={async () => {
              if (await onSave('')) close();
            }}
          >
            No date
          </button>
          <button
            className="todo-date-apply"
            disabled={!selected || disabled}
            onClick={async () => {
              if (await onSave(selected)) close();
            }}
          >
            Apply
          </button>
        </div>
      </PanelPopoverContent>
    </Popover.Root>
  );
}
