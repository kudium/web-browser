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
  tasks. `today:true` selects incomplete tasks assigned to today's local date;
  `today:false` selects incomplete unscheduled tasks; omit it for all tasks in
  scope, including completed tasks. Each entry includes `taskId`, `recordId`,
  title, completion/Today fields and bounded Markdown/details. Follow `nextOffset`
  until null. Default limit is 20; maximum is 100 and todo response content is
  limited to 20,000 characters, with truncated details labelled.
- `search_personal_data({query, groupId?, tabId?})` can match note titles and todo
  titles. Note matches remain metadata-only; read their content when needed.
- `read_personal_data({recordId, groupId?, tabId?, offset?})` returns a bounded
  passage. Todo lists include checklist text, details, completion and Today dates
  rather than their otherwise-empty Markdown note body.

`groupId` is the opaque ID from `list_groups`, not a session name or storage key.
It must already be inside the controller's allowed scope. A `tabId` selects group
metadata even if that tab is asleep. None of these reads needs a live webpage,
activates a tab, or wakes it. They inherit shared browser data alongside the
selected group. For multiple groups, enumerate accessible group IDs and query
each; widening AI scope still requires the existing human confirmation.

After installing an app update, reconnect/reload the configured `kudiumbrowser`
MCP server (or restart the AI client session) to refresh its tool list. A client
that cached an old tool list cannot see newly added tools. Do not automatically
spawn a second direct server as a workaround for that client lifecycle problem.
