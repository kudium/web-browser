# Today task reminders

Activity → Settings → Today task reminders is opt-in. Defaults are hourly,
Monday–Friday, 09:00–17:00 inclusive in local time, paused while Kudium is inactive.
Users can change the interval, hours and days. No OS notification permission is
needed; reminders use the existing native browser toast.

The current sidebar task is preferred when it is still incomplete and scheduled
for Today. Otherwise, reminders rotate through accessible Today tasks across
ordinary todo lists. Empty Today lists stay quiet. Protected notes, locked groups
and private windows do not contribute reminder content. Allow AI access is unrelated
to these user-facing reminders.

Open uses the existing saved-note/task navigation. Done uses `changeTodo` and its
normal save path. Snooze delays the next reminder fifteen minutes within the
configured hours, then rejoins the regular schedule. Missed reminders after sleep,
blur or a late callback are skipped, never replayed. One toast ID prevents stacking.
Dismissal and automatic expiry do not complete or reschedule a task.

`ReminderSchedule`, `nextReminderAt` and `ReminderScheduler` are shared building
blocks for future reminder providers. The scheduler owns one timeout for the next
calendar deadline, with no intervals or polling. Configuration and native
focus/sleep/lock events replace or remove that timeout. Todo-change and group-lock
events invalidate the task cache and dismiss stale toasts; task bodies are loaded
only when a reminder is due, then reused until invalidated. Toast actions recheck
the current task and access before acting. Listener and timer cleanup runs on quit.

The sidebar reports only its selected task IDs through trusted, main-frame IPC.
Incoming reminder IDs select the matching Today task without remounting the queue.
That matching row emits the content-free `kudiumbrowser-suggestion-attention`
bubbling event; `SuggestionsWidget` owns a four-second, pointer-transparent aurora
border. It is absent at rest, removed on animation completion, and suppressed for
reduced motion. A reminder from another space does not animate an unrelated widget.

Verification: reminder scheduler and delivery tests cover deadlines, inactivity,
quiet hours, snooze, cache invalidation, stale actions, opt-in defaults and trusted
IPC. UI tests cover settings persistence and selected-task synchronization.
Run `node .erb/scripts/todo-reminder-ui-smoke.cjs` from `apps/browser` for actual
compact controls and aurora in both themes, and Electron's
`.erb/scripts/app-toast-smoke.cjs` for native actions and retained webpage state.
These fixtures use disposable profiles and fictional tasks, not personal data.
