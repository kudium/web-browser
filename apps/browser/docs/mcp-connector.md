# npm MCP connector

Source: `packages/mcp` at the repository root. Public package name: `@kudiumbrowser/mcp`.

Enable external control before setup. The CLI requests approval through a loopback-only `/connect` endpoint. Website Origin headers and DNS aliases are rejected. The existing native dialog grants a shared connector credential, separate from personal-agent credentials. Setup is serialized and rate limited. Token rotation, disabling external control, or controller disposal prevents outstanding approval from granting access. Resetting the token revokes all npm connector clients.

Credentials live in a mode-0600 file under `~/.kudium` (mode 0700), outside projects. MCP configuration contains only the launch command. Codex uses user config; Claude Code, Cursor and VS Code use project configs. Malformed JSON stops setup; unrelated settings are preserved. Nested existing Codex Kudium settings require manual review.

External AI provides the setup command and an enabled-by-default Project browser instructions toggle. It gates linking and subsequent context refresh. Turning it off keeps existing documents. Unlink/relink cleanup removes Kudium-owned context for old associations. BROWSER.md includes connection steps and group metadata, with AGENTS.md referencing it; neither contains credentials.

Validation: package config tests, local MCP approval/initialization/revocation test, project-context/preferences tests, production main build, Electron settings fixtures at 360/900px in light/dark with hints and toggle. TypeScript reports existing SyncSettings.tsx provider comparisons. Published @kudiumbrowser/mcp@0.1.0 on npm, with latest pointing to 0.1.0. The free kudiumbrowser organization owns the scope. Verified the registry and the published npx --help command. An installed production-browser connection end-to-end run has not been performed.

## Access review and attention

In the current source, connection approval brings the browser forward, restores
it if minimized, and draws attention to its existing modal. CLI setup prints
`[Review access in Kudium Browser](kudium://mcp-approval)`. The installed app's
`kudium://mcp-approval` route activates the browser and its current review; opening
the link never approves, elevates permissions, or contains a credential.

External `request_access` returns immediately:

```json
{
  "status": "pending",
  "humanRequired": true,
  "requestId": "opaque-request-id",
  "deepLink": "kudium://mcp-approval",
  "approvalAction": {
    "label": "Review access in Kudium Browser",
    "url": "kudium://mcp-approval"
  }
}
```

The MCP response includes a Markdown review link for the AI to show. Wait for the
user, then call `get_access`; its `approval.status` is `pending`, `approved`,
`declined` or `cancelled`. Check `effectiveMode`, which still respects each
connector's ceiling. Requests expire after two minutes. Stop, credential changes,
window closure and authority/scope changes cancel pending reviews. Late answers
cannot grant access. A denied or cancelled request is not a successful grant.
Built-in AI requests retain their awaited human-confirmation behavior.

Unauthorized HTTP/stdio responses include a browser action link and reconnection
guidance. The link cannot silently pair a client: run the normal setup command
and approve its named connector to obtain a new credential.

## Notes and user todos

Notes and todo lists are Personal Data. The same storage, per-note **Allow AI
access**, global Personal Data AI setting and group boundaries apply to external
MCP and built-in AI. Password-vault locking does not make ordinary, opted-in
notes unreadable. Protected notes still use the existing authenticated read path.
No new default opt-in is granted, including for a newly created todo inbox.

- `list_notes({groupId?, tabId?, offset?, limit?})` discovers ordinary AI-enabled
  notes and todo-list references, using metadata without loading note bodies.
- `list_todos({groupId?, tabId?, today?, offset?, limit?})` reads AI-enabled user
  tasks. `today:true` selects incomplete tasks for today, including unfinished
  earlier ones;
  `today:false` selects incomplete unscheduled tasks; omit it for all tasks in
  scope, including completed tasks. Each entry includes `taskId`, `recordId`,
  title, completion/Today fields and bounded Markdown/details. Follow `nextOffset`
  until null. Default limit is 20; maximum is 100 and todo response content is
  limited to 20,000 characters, with truncated details labelled.
- `search_personal_data({query, groupId?, tabId?})` can match note titles and todo
  titles. Note matches remain metadata-only; read their content when needed.
- `read_personal_data({recordId, groupId?, tabId?, offset?})` returns a bounded
  passage of the note as its writer sees it: Markdown with every checkbox, its
  text and completion in place. Use `list_todos` for task IDs and dates.
- `create_todo({title, date?, today?, todoDetails?, destination?})` adds one task.
  Each task has at most one day: today by default, `date:"YYYY-MM-DD"` for another,
  or `today:false` for none. There are no separate reminders or times.

`groupId` is the opaque ID from `list_groups`, not a session name or storage key.
It must already be inside the controller's allowed scope. A `tabId` selects group
metadata even if that tab is asleep. None of these reads needs a live webpage,
activates a tab, or wakes it. They inherit shared browser data alongside the
selected group. For multiple groups, enumerate accessible group IDs and query
each. In Full access, a user-requested scope change needs no local prompt:
call `set_scope({groupId:null})` for All groups, or supply a `kudium://group`
link, `@group` alias or stable group ID. Resolve the requested reference again
after changing scope. Ask first and Standard still review changes beyond the
selected group; connector ceilings, locked groups and private-profile isolation
remain enforced. `request_access` still requires local confirmation to change
the access mode itself.
A `kudium://group` or `kudium://tab` link passed to `resolve_reference` follows the
same Group context setting as `set_scope`: switch, ask the user, or refuse.
When a group is selected, `list_groups` also returns `otherGroups` (names, IDs and
links) if switching is always allowed.

Some apps open a new MCP session for each request. Kudium remembers the group per
credential and app name for 30 minutes of use, in memory only, so those apps keep
their group. Under the ask and disallow settings an explicitly closed session is
forgotten. Changing the setting or disconnecting the app also clears it. Without a
remembered group, always-allow starts from the user's saved Chat group (All groups
by default), never from an unfinished task's checkpoint.
Scope normalization uses the existing live workspace metadata, with no network
or filesystem scan. Ambiguous raw IDs require the group link with its space;
missing, moved and archived groups never fall back to a different group.
Automatic scope changes retain page-data taint and private-disclosure safeguards.
Regression check: from `apps/browser`, run
`env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron .erb/scripts/ai-scope-remote-smoke.cjs`.
It uses an isolated profile and the official MCP client to verify prompt-free
Full changes, Standard approval/denial, group links and controller isolation.

After installing an app update, reconnect/reload the configured `kudiumbrowser`
MCP server (or restart the AI client session) to refresh its tool list. A client
that cached an old tool list cannot see newly added tools. Do not automatically
spawn a second direct server as a workaround for that client lifecycle problem.

AI downloads can use `download_file`, `get_download`, `read_download` and
`control_download` to save and manage their own outputs without a native Save
picker. This uses the selected tab's login session, existing action reviews and
a dedicated file workspace. See [AI-managed downloads](specs/download-library.md#ai-managed-downloads)
for supported formats and boundaries.

## Managed workspace files

Use `project_files` with a relative path and `fileRequest.workspace` set to
`current` for the active scope's Files folder, `group` with a specific tab ID for
that group's Files folder, or `shared` for Shared. Use `temporary` only within a
running built-in task for intermediate files. These expire on completion or Stop.
Omitting workspace retains the linked project route for an explicitly selected
project. Scope, group locks, relay permissions and file review still apply.
Managed folders expose file operations only. Terminal and script operations
require an externally linked project.

## Concurrent agents and page activity

Internal conversations and distinct authenticated MCP sessions can work on
different tabs concurrently. Each controller keeps its own selected group, permission
ceiling, consent, page observations, private-input bindings and pending questions.
Changing an external session's scope does not change the built-in Chat picker.
Use `list_groups` / `list_tabs` and explicit `tabId` arguments to target work.
Group hover details and the Developer project's copyable subtitle expose the
same stable `@group` alias used by the tools.

One request runs at a time within a session. A tab belongs to one active
controller at a time; another agent targeting it receives an error and can
choose another tab or retry after completion. Pending website dialogs retain
ownership until answered or stopped. These rules preserve the existing scope,
authentication and sensitive-action reviews. Browser-wide color-scheme emulation
still affects all tabs; resetting one controller restores the remaining
controller's setting before restoring the original theme.

Chat displays the number of distinct pages currently used by AI. Hover it, or
press Down while it has keyboard focus, to see agent names and navigate to a
page. Images reuse the existing profile-scoped page thumbnail cache; opening the
popup does not capture pages or make network requests. Locked and archived tabs
are omitted. Clicking Chat retains its normal sidebar action.

An internal activity carries its conversation ID. Selecting its page also opens
Chat and focuses that history through the existing conversation selector, keeping
drafts and attachments intact. Pages used by one internal run share its history.
Separate internal conversations have independent runs, streams, recovery and
message queues: New Chat opens a blank composer while earlier chats keep working,
and switching history does not restart or stop them. External
activities navigate to their pages without selecting an internal conversation.

The Chat composer’s Stop button stops its selected conversation. Human takeover
and external/global Stop cancel all active controllers. Explicit MCP session
termination (`DELETE`, or the SDK transport's `terminateSession()`), credential
revocation and window disposal release the affected work. A disconnected client
that never terminates its session remains subject to the existing request and
session deadlines. The engine retains at most 32 internal/external execution contexts in total and
evicts only idle contexts, never an active run, queued follow-up or pending UI
operation. Saved internal histories survive eviction; external sessions may need
to reselect scope after eviction.

Regression commands (from `apps/browser`):

```sh
env -u ELECTRON_RUN_AS_NODE electron .erb/scripts/mcp-smoke.cjs --concurrent-only
env -u ELECTRON_RUN_AS_NODE electron .erb/scripts/mcp-smoke.cjs --internal-chats-only
env -u ELECTRON_RUN_AS_NODE electron .erb/scripts/mcp-smoke.cjs --action-approval-only
node .erb/scripts/run-browser-ui-smoke.cjs --ai-activity-only
```

The UI fixture requires a current renderer build. These checks use disposable
profiles, local pages and synthetic agents; they do not contact an AI provider.

## Tab and group links

Copy a **Tab link for AI** from the address bar, or choose **Copy tab/group link
for external AI** in the tab/group **Add to AI** menu. These links identify saved
tabs by their stable tab ID, group key and space, rather than their website URL
or editable alias:

```text
kudium://tab/TAB_ID?group=GROUP_KEY&space=SPACE_ID
kudium://group/GROUP_KEY?space=SPACE_ID
```

`list_tabs` and `list_groups` include `deepLink`. Call `resolve_reference` with
the link, then pass its returned `tabId` or `groupId` to existing tools. A link
does not select MCP scope, grant access, unlock a group or start an AI action.
Moved, archived and out-of-scope targets are rejected; private tabs are excluded.
Internal AI prompts recognize the same links. A human opening a link navigates
to the existing tab through the normal group-unlock flow.

### Working in the background

AI work never moves the user off their tab or takes the keyboard. `new_tab` and
`create_group` open behind the current tab; `select_tab` loads a sleeping tab
without showing it and returns `{awake:true, focused}`. Hidden tabs have a real
size, so reading, clicking, typing and screenshots work normally. Pass `show:true`
only when the user asked to see the tab. `hand_off` and approvals still come
forward because they need the user. A ready file preview is offered with a toast.
Regression: `node .erb/scripts/run-browser-ui-smoke.cjs --ai-background-only`.

**Copy for AI** tab links also carry an encoded `fallback` HTTP(S) page URL.
If that tab has closed and its original group is still accessible,
`resolve_reference` returns `unavailable:true` and `recovery` with `new_tab`
arguments. Use those arguments to recover in that group when needed for the
user's task. Resolution itself does not create a tab, and normal action review
still applies. Never pass the closed tab ID or open the fallback in another group.

Websites can link directly to the custom URI, or use the explicit launch page
`https://browser.kudium.com/open?link=<URL-encoded Kudium URI>`. The latter offers
an Open in Kudium button and a download fallback without automatic navigation.
References resolve within the receiving browser profile; they do not transfer
tabs, cookies or sessions to another user.

See [the v1 specification](specs/tab-references.md). Regression commands:

```sh
env -u ELECTRON_RUN_AS_NODE electron .erb/scripts/mcp-smoke.cjs --tab-references-only
node .erb/scripts/run-browser-ui-smoke.cjs --tab-references-only
```
