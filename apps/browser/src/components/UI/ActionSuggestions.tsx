import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Popover } from '@radix-ui/themes';
import {
  Check,
  Clock,
  ExternalLink,
  Mail,
  Phone,
  ChevronRight,
  LoaderCircle,
  ListTodo,
  Sparkles,
} from 'lucide-react';
import { todoLinks } from '../../browser/todoLinks';
import type { HookSuggestion } from '../../browser/hookSuggestions';
import {
  isForToday,
  localDay,
  orderedToday,
  type TodoEntry,
} from '../../browser/todos';
import { browser } from '../../browser/client';
import { useSuggestionSnoozes } from '../../utils/suggestionSnoozes';
import {
  SuggestionMenu,
  SuggestionMenuButton,
  type SuggestionAction,
  type SuggestionActions,
} from './SuggestionMenu';
import { PanelPopoverContent } from './PanelDialog';
import { BrowserRecommendations } from './BrowserRecommendations';
import { useTodoEntries } from './useTodoEntries';
import { discussTodoWithAI, openTodoNote } from './noteNavigation';
const noHooks: HookSuggestion[] = [];
const HOUR = 3600000;
const copyLabels = {
  web: 'Copy Link',
  email: 'Copy Email Address',
  phone: 'Copy Phone Number',
} as const;
const taskKey = (task: TodoEntry) => `${task.noteId}:${task.id}`;
function reconcile(order: string[], ids: string[]) {
  return [
    ...order.filter((id) => ids.includes(id)),
    ...ids.filter((id) => !order.includes(id)),
  ];
}
export function ActionSuggestions({
  scope,
  groupId,
  onMarketplace,
}: {
  scope?: string;
  groupId?: string;
  onMarketplace: () => boolean;
}) {
  const { entries, day, pending } = useTodoEntries(scope, false, true);
  const [result, setResult] = useState<{ groupId?: string; items: HookSuggestion[] }>();
  const hooksReady = result !== undefined && result.groupId === groupId;
  const hooks = hooksReady ? result.items : noHooks;
  const [queue, setQueue] = useState<'today' | 'hooks'>('today');
  const [todayOrder, setTodayOrder] = useState<string[]>([]);
  const [hookOrder, setHookOrder] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [completed, setCompleted] = useState<TodoEntry[]>([]);
  const { snoozed, snooze } = useSuggestionSnoozes();
  const [details, setDetails] = useState(false);
  const [picker, setPicker] = useState(false);
  const identity = useRef('');
  identity.current = JSON.stringify([scope, groupId]);
  useEffect(() => {
    let alive = true;
    let generation = 0;
    let timer: number | undefined;
    setResult(undefined);
    setError('');
    setBusy(false);
    setCompleted([]);
    // Reconciliation drops scoped tasks and keeps the shared queue position.
    setHookOrder([]);
    setDetails(false);
    setPicker(false);
    const refresh = async () => {
      const current = ++generation;
      try {
        const result = (await window.electron.passwordManager({
          action: 'hookSuggestions',
          groupId,
        })) as HookSuggestion[];
        if (!alive || current !== generation) return;
        setResult({ groupId, items: result });
        clearTimeout(timer);
        if (result.length)
          timer = window.setTimeout(
            refresh,
            Math.max(
              1,
              Math.min(...result.map((item) => item.expiresAt)) - Date.now(),
            ),
          );
      } catch {
        if (alive && current === generation) setResult({ groupId, items: noHooks });
      }
    };
    refresh();
    const stop = window.electron.siteDeveloper?.onSuggestionsChanged?.(refresh);
    const groups = window.electron.groupLocks?.onState?.(() => {
      setResult(undefined);
      refresh();
    });
    window.addEventListener('focus', refresh);
    return () => {
      alive = false;
      generation++;
      clearTimeout(timer);
      stop?.();
      groups?.();
      window.removeEventListener('focus', refresh);
    };
  }, [scope, groupId]);
  const today = orderedToday(
    entries.filter(
      (task) =>
        !completed.includes(task) &&
        !snoozed(taskKey(task)) &&
        !task.completedAt && isForToday(task, day),
    ),
  );
  const ranks = useRef(new Map<string, number | undefined>());
  const todos = reconcile(todayOrder, today.map(taskKey)).map((id) =>
    today.find((task) => taskKey(task) === id)!,
  );
  const suggestions = reconcile(
    hookOrder,
    hooks.filter((item) => !snoozed(item.id)).map((item) => item.id),
  ).map((id) => hooks.find((item) => item.id === id)!);
  useEffect(() => {
    const moved = today.some(
      (task) =>
        ranks.current.has(taskKey(task)) &&
        ranks.current.get(taskKey(task)) !== task.todayOrder,
    );
    setTodayOrder((order) =>
      moved ? today.map(taskKey) : reconcile(order, today.map(taskKey)),
    );
    ranks.current = new Map(
      today.map((task) => [taskKey(task), task.todayOrder]),
    );
  }, [entries, day]);
  useEffect(() => {
    setHookOrder((order) =>
      reconcile(
        order,
        hooks.map((item) => item.id),
      ),
    );
  }, [hooks]);
  const activeQueue =
    queue === 'today'
      ? todos.length
        ? 'today'
        : 'hooks'
      : suggestions.length
        ? 'hooks'
        : 'today';
  const task = activeQueue === 'today' && (queue === 'today' || hooksReady)
    ? todos[0] : undefined;
  const hook = activeQueue === 'hooks' && (!pending || queue === 'hooks') ? suggestions[0] : undefined;
  // An unanswered request is not an empty queue. Keep an existing browser tip
  // mounted, or reserve the previous card's space without any scoped content.
  const waiting = !task && !hook && (pending || !hooksReady);
  const showingTip = useRef(false);
  const card = useRef<HTMLElement>(null);
  const height = useRef(0);
  useLayoutEffect(() => {
    if (!waiting) showingTip.current = !task && !hook && !error;
  }, [waiting, task, hook, error]);
  const hasCard = !!(task || hook);
  useLayoutEffect(() => {
    if (!hasCard || !card.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      height.current = entry.borderBoxSize[0].blockSize;
    });
    observer.observe(card.current);
    return () => observer.disconnect();
  }, [hasCard]);
  const count = task ? todos.length : suggestions.length;
  const links = useMemo(() => todoLinks(task?.details || task?.markdown || task?.title || ''), [task?.title, task?.markdown, task?.details]);
  const run = async (work: () => Promise<unknown>, after?: () => void) => {
    if (busy) return;
    const key = identity.current;
    setBusy(true);
    setError('');
    try {
      await work();
      if (key === identity.current) after?.();
    } catch (failure) {
      if (key === identity.current)
        setError(String(failure instanceof Error ? failure.message : failure));
    } finally {
      if (key === identity.current) setBusy(false);
    }
  };
  const changeTask = (
    item: TodoEntry,
    change: 'complete' | 'schedule' | 'delete',
    date?: string,
  ) =>
    run(
      () =>
        window.electron.passwordManager({
          action: 'todoChange',
          id: item.noteId,
          taskId: item.id,
          change,
          scope: item.scope,
          ...(date === undefined ? {} : { date }),
        }),
      // The card moves on at once; the list refresh confirms it.
      () =>
        setCompleted((previous) => [
          ...previous.filter((entry) => entries.includes(entry)),
          item,
        ]),
    );
  const runHook = (item: HookSuggestion) =>
    run(() =>
      window.electron.passwordManager({
        action: 'hookSuggestionRun',
        id: item.id,
        groupId,
      }),
    );
  const act = () => {
    if (task) changeTask(task, 'complete');
    else if (hook) runHook(hook);
  };
  const next = () => {
    if (task)
      setTodayOrder((order) => [
        ...reconcile(order, todos.map(taskKey)).filter(
          (id) => id !== taskKey(task),
        ),
        taskKey(task),
      ]);
    else if (hook)
      setHookOrder((order) => [
        ...reconcile(
          order,
          suggestions.map((item) => item.id),
        ).filter((id) => id !== hook.id),
        hook.id,
      ]);
    setDetails(false);
    setError('');
  };
  const skip = count > 1 ? [{ label: 'Show Next', run: next }] : [];
  const snoozeActions = (item: TodoEntry): SuggestionAction[] => {
    const inDays = (days: number) => {
      const date = new Date();
      date.setDate(date.getDate() + days);
      return {
        sublabel: date.toLocaleDateString(undefined, {
          weekday: 'long',
          month: 'short',
          day: 'numeric',
        }),
        disabled: busy,
        run: () => changeTask(item, 'schedule', localDay(date)),
      };
    };
    return [
      {
        label: 'For 1 Hour',
        sublabel: 'Stays in Today',
        run: () => snooze(taskKey(item), Date.now() + HOUR),
      },
      { label: 'Until Tomorrow', ...inDays(1) },
      { label: 'Until Next Week', ...inDays(7) },
    ];
  };
  const taskActions = (item: TodoEntry): SuggestionActions => {
    const copy = (text: string) => () =>
      run(() => navigator.clipboard.writeText(text));
    return [
      [
        { label: 'Complete', disabled: busy, run: act },
        { label: 'Open Note', run: () => openTodoNote(item.noteId, item.id) },
        { label: 'Discuss with AI', run: () => discussTodoWithAI(item) },
        ...skip,
      ],
      [
        { label: 'Snooze', actions: snoozeActions(item) },
        {
          label: 'Remove From Today',
          sublabel: 'Stays in its note',
          disabled: busy,
          run: () => changeTask(item, 'schedule', ''),
        },
      ],
      [
        { label: 'Copy Task', run: copy(item.title) },
        ...links.slice(0, 5).map((link) => ({
          label: copyLabels[link.kind],
          sublabel: link.href.replace(/^(mailto:|tel:)/, ''),
          run: copy(link.href.replace(/^(mailto:|tel:)/, '')),
        })),
      ],
      [
        {
          label: 'Delete Task…',
          disabled: busy,
          run: async () => {
            const key = identity.current;
            const confirmed = await browser.confirm({
              message: 'Delete this task?',
              detail: item.title.slice(0, 200),
              confirm: 'Delete',
            });
            if (confirmed && key === identity.current)
              changeTask(item, 'delete');
          },
        },
      ],
    ];
  };
  const hookActions = (item: HookSuggestion): SuggestionActions => [
    [{ label: 'Run', disabled: busy, run: () => runHook(item) }, ...skip],
    [
      {
        label: 'Snooze for 1 Hour',
        disabled: item.expiresAt <= Date.now() + HOUR,
        run: () => snooze(item.id, Date.now() + HOUR),
      },
      { label: 'Dismiss', run: () => snooze(item.id, item.expiresAt) },
    ],
    [
      {
        label: details ? 'Hide Details' : 'Show Details',
        sublabel: item.hookName,
        run: () => setDetails(!details),
      },
    ],
  ];
  if (waiting && !showingTip.current) {
    return height.current ? <div className="browser-recommendations" aria-hidden="true" style={{ height: height.current }} /> : null;
  }
  if (!task && !hook) {
    if (error)
      return (
        <section
          className="browser-recommendations action-suggestions"
          aria-label="Suggested actions"
        >
          <div className="recommendation-stack">
            <article
              className="onboarding-suggestion recommendation-card"
              data-front
            >
              <div>
                {error && (
                  <p className="suggestion-error" role="alert">
                    {error}
                  </p>
                )}
              </div>
            </article>
          </div>
        </section>
      );
    return <BrowserRecommendations onMarketplace={onMarketplace} />;
  }
  return (
    <SuggestionMenu
      actions={() => (task ? taskActions(task) : hookActions(hook!))}
    >
    <section
      ref={card}
      className="browser-recommendations action-suggestions"
      aria-label="Suggested actions"
    >
      <div className="recommendation-stack">
        <article
          className="onboarding-suggestion recommendation-card"
          data-front
        >
          {task ? <ListTodo size={16} /> : <Sparkles size={16} />}
          <div className="suggestion-content">
            <div className="suggestion-main">
              <button
                className="suggestion-open"
                onClick={() =>
                  task
                    ? openTodoNote(task.noteId, task.id)
                    : setDetails(!details)
                }
              >
                <strong>{task?.title || hook?.title}</strong>
                {!task && <p>{hook?.description || hook?.hookName}</p>}
              </button>
              <div className={`recommendation-actions ${task ? 'suggestion-task-actions' : ''}`}>
                <button
                  className={task ? 'suggestion-complete-overlay' : undefined}
                  aria-label={task ? 'Complete' : 'Run'}
                  title={task ? 'Complete task' : 'Run action'}
                  disabled={busy}
                  onClick={act}
                >
                  {busy ? (
                    <LoaderCircle
                      size={14}
                      className="suggestion-busy"
                      aria-label="Working"
                    />
                  ) : task ? (
                    <>
                      <Check size={16} strokeWidth={3} />
                    </>
                  ) : (
                    'Run'
                  )}
                </button>
                {task && (
                  <span className="suggestion-snooze-overlay">
                    <SuggestionMenuButton
                      label="Snooze"
                      actions={() => snoozeActions(task)}
                      disabled={busy}
                    >
                      <Clock size={14} />
                    </SuggestionMenuButton>
                  </span>
                )}
                {count > 1 && (
                  <Popover.Root open={picker} onOpenChange={setPicker}>
                    <Popover.Trigger>
                      <button
                        className="suggestion-queue-picker"
                        aria-label="Choose queued action"
                      >
                        1 of {count}
                      </button>
                    </Popover.Trigger>
                    <PanelPopoverContent
                      className="suggestion-queue-list"
                      size="1"
                    >
                      {(task ? todos : suggestions).map((item) => (
                        <button
                          key={task ? taskKey(item as TodoEntry) : item.id}
                          onClick={() => {
                            if (task) {
                              const key = taskKey(item as TodoEntry);
                              setTodayOrder((order) => [
                                key,
                                ...reconcile(order, todos.map(taskKey)).filter(
                                  (id) => id !== key,
                                ),
                              ]);
                            } else
                              setHookOrder((order) => [
                                item.id,
                                ...reconcile(
                                  order,
                                  suggestions.map((value) => value.id),
                                ).filter((id) => id !== item.id),
                              ]);
                            setPicker(false);
                            setDetails(false);
                          }}
                        >
                          {item.title}
                        </button>
                      ))}
                    </PanelPopoverContent>
                  </Popover.Root>
                )}
                {count > 1 && <button
                  aria-label="Next"
                  title="Next suggestion"
                  className="recommendation-later"
                  disabled={busy}
                  onClick={next}
                >
                  <ChevronRight size={16} />
                </button>}
              </div>
            </div>
            {details && hook && (
              <p>
                From {hook.hookName}. Running this action invokes its approved
                page hook.
              </p>
            )}
            <div className="suggestion-queues">
              {links.slice(0, 2).map((link) => (
                <a
                  className="suggestion-link"
                  key={link.href}
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={link.href}
                  aria-label={`${link.label}: ${link.href.replace(/^(mailto:|tel:)/, '')}`}
                >
                  {link.kind === 'email' ? (
                    <Mail size={12} />
                  ) : link.kind === 'phone' ? (
                    <Phone size={12} />
                  ) : (
                    <ExternalLink size={12} />
                  )}
                  <span>{link.label}</span>
                </a>
              ))}
              {links.length > 2 && (
                <Popover.Root>
                  <Popover.Trigger>
                    <button aria-label="More task links">
                      +{links.length - 2}
                    </button>
                  </Popover.Trigger>
                  <PanelPopoverContent
                    className="suggestion-link-list"
                    size="1"
                  >
                    {links.slice(2).map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={link.href}
                      >
                        {link.label}
                      </a>
                    ))}
                  </PanelPopoverContent>
                </Popover.Root>
              )}
              {!!todos.length && !!suggestions.length && (
                <button
                  aria-pressed={activeQueue === 'today'}
                  onClick={() => {
                    setQueue('today');
                    setDetails(false);
                    setError('');
                  }}
                >
                  Today · {todos.length}
                </button>
              )}
              {!!suggestions.length && !!todos.length && (
                <button
                  aria-pressed={activeQueue === 'hooks'}
                  onClick={() => {
                    setQueue('hooks');
                    setDetails(false);
                    setError('');
                  }}
                >
                  Hooks · {suggestions.length}
                </button>
              )}
            </div>
            {error && (
              <p className="suggestion-error" role="alert">
                {error}
              </p>
            )}
          </div>
        </article>
      </div>
    </section>
    </SuggestionMenu>
  );
}
