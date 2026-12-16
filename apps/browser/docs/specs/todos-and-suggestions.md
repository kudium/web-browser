# Tasks, Today and suggested actions

## One document, one date

A note is one Markdown document, and its checkboxes are tasks. There is no separate
to-do editor: **New To-do** opens a note that starts with a checkbox. Text,
headings, tables and tasks mix freely. `src/browser/noteDocument.ts` owns the model.

Each fact has one home. Stored Markdown keeps a task's place (`- [ ] task:ID`);
`todo.items` keeps its words, date and completion. `expandNote` builds the document
that the editor, Markdown view and AI read. `splitNote` turns an edit back into
places and records, matching tasks by words and then by position, so renaming or
moving a line keeps its ID. Only differences from what the writer was shown are
saved: a task completed or added elsewhere meanwhile is kept. Notes without tasks
are stored exactly as before, and older to-do notes open with active tasks first.
Beyond 500 tasks, a checkbox stays as text. Opening a note never saves it.

A task has at most one local day (`today`). There are no reminders, times or
repeats; the former timed Today reminders and their settings were removed, and a
saved `todoReminders` preference is ignored.

- A task written by hand is for today. It takes after the task beside it: next to
  an undated task it has no date, and next to a later day it joins that day.
- Checked, edited or previously stored checkboxes never gain a date. Neither do
  checkboxes in notes saved by AI or hooks, nor in locked notes.
- The date control after a task changes or removes its day. **Show tasks in Today**
  in Note options dates or clears every open task, for a plain list.
- `isForToday` is the single rule for Today, suggestions and AI: a task appears on
  its day and stays until it is done, moved or undated. Its original day remains
  visible. A task completed today stays under Completed until midnight.

Today is a permanent view, pinned by default, of every dated task. Later days appear
under Upcoming. Rows from a written note name that note and open it. Tasks added in
Today go to the shared Tasks note, or the selected group's. Locked notes and locked
groups are excluded. Rows can be reordered by drag or Alt + arrow keys; the encrypted
`todayOrder` rank is separate from the order inside each note. Focus, task and
group-lock events refresh the view. The encrypted title index holds the note type
and inbox marker, never task titles or completion.

The bottom sidebar hosts separate Today and Hooks queues, with one expanded card.
Today comes first unless the user selects Hooks. New entries append behind the
current action. Next rotates the current entry to the end of its session queue; it
never completes a task or removes it from Today. The queue count opens a compact
picker. Clicking a task opens its owning note and focuses that checkbox. Complete
persists the change and advances immediately without a completion card. Completed
tasks can be unchecked in their note. With one entry, Next is disabled. Discover
recommendations return when both action queues are empty.

Every suggestion has a context menu about itself. `SuggestionMenu` requires an
`actions` builder, so a new kind of suggestion must describe what can be done with
it; Hide Suggestions is appended for all of them. Builders run only when the menu
opens and must not load, save or connect. Tasks offer Complete, Open Note, Snooze,
Remove From Today, Copy (with the task's link, email or phone) and Delete. Snooze
for 1 Hour hides only the card, storing opaque IDs and times in
`src/utils/suggestionSnoozes.ts`; Until Tomorrow and Until Next Week move the task's
day. Hook suggestions offer Run, Snooze, Dismiss and Details; recommendations offer
their action, Not Now and Don't Suggest This Again.

Todo suggestions recognize website URLs, common bare domains, email addresses and
phone numbers in the task title. `My Email: me@example.com`, `Mobile: +1 (416)
555-0123`, and Markdown `[My inbox](https://mail.example.com)` keep their labels
on compact link actions inside the card. Two links are visible; further links go
in a small picker. Repeated destinations are deduplicated. Clicking a link does
not complete the task. Web links reuse the current group's shared navigation;
email and phone links use the existing external application route. Only the
visible task is parsed, with no network or filesystem lookup. Executable/local
file schemes and credential-bearing URLs never become actions.

Task queues subscribe to a content-free todos-changed event, rather than scanning
notes on every ordinary-note autosave. Reads load only todo note bodies and reuse
the encrypted store's content cache. Each list is bounded to 500 tasks; normal note
and backup limits still apply, with structured tasks counted in the backup size.
Queues cancel/ignore stale renderer responses on scope changes.

## Page hook API

Approved installed page hooks receive the following context APIs. They cannot read
or change unrelated notes. Task creation uses the existing scoped note save path,
with AI access off. Temporary suggestions belong to the originating window, group,
page and approved hook run, and disappear on navigation, hook cleanup, removal,
revocation or expiry. Opening the card/picker never invokes its action.

```js
context.suggestions.onAction('review', async () => {
  // Invoke the hook's own page behavior. Reject to keep the card for retry.
  await reviewCurrentPage();
});
await context.suggestions.upsert({
  key: 'review-page',
  title: 'Review this page',
  description: 'Check the items you highlighted.',
  actionId: 'review',
  expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
});
await context.suggestions.remove('review-page');

const saved = await context.todos.create({
  key: 'follow-up-page',
  title: 'Follow up on this page',
  today: true,
});
// saved.recordId, saved.taskId (on first creation), saved.deepLink
```

Register onAction before upsert. Keys/action IDs use 1–100 letters, digits,
underscores or hyphens. Suggestions accept titles up to 200 characters and
optional descriptions up to 500. Expiry defaults to one hour and must be within
24 hours. A page may hold at most 20 suggestions; the existing ten-output-per-minute
limit also applies. Reusing a key updates its entry without moving it in the queue.
Run revalidates the originating hook and resolves only a matching invocation
response. Failures remain queued. The UI waits at most ten seconds; after a timeout,
a duplicate run is blocked until the original invocation finishes or its source
is cleaned up. A late successful response resolves that original suggestion.

Saved tasks are separate from transient suggestions. Creation requires a key and a
title up to 500 characters; today is optional. Keys deduplicate within the hook,
origin and source scope across runs. They create a separate attributed todo note,
never append to an arbitrary user list. Repeating a key returns the existing note;
it does not overwrite user edits or recreate completed tasks. Saved tasks survive
hook removal. Keys are retained inside encrypted note content and backups.

## Declarative hook actions

Context-menu action scripts can create saved tasks through api.todos.create with
the same key/title/today shape. The portable capability name is todos.create.
Choosing the existing scoped hook action authorizes its output, consistent with
notes.create; previews never write tasks. Transient onAction callbacks belong to
live page hooks, not the short-lived context-menu action sandbox.


## AI creation

The `todos` AI family exposes `create_todo` to the assistant and external MCP
clients. User requests mentioning Today, todos, checklists or creating tasks load
it automatically. It creates one task per call through the same `addTodo` path as
the UI, defaulting to the current local date and group. `date:"YYYY-MM-DD"` picks
another day and `today:false` leaves the task undated, for plain lists; `destination:browser` explicitly chooses the shared inbox.
Optional `todoDetails` stores Markdown details. The response supplies the task ID,
owning note ID, selected date and note link without reading other task content.
It preserves existing task lists' AI-access settings and group locks. Creation
uses the normal saved-data action approval and cancels when scope, tab ownership
or permissions change during review. `create_task` remains a separate tool for
scheduled AI runs. Inbox/page content alone never authorizes todo creation.
