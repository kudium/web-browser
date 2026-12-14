# Stable browser references (v1)

Canonical tab URI: `kudium://tab/<tabId>?group=<groupKey>&space=<spaceId>`.
Canonical group URI: `kudium://group/<groupKey>?space=<spaceId>`.
Identifiers are percent-encoded opaque values; the group key is the saved
session/group ID, not the editable display name, AI alias or shared cookie
profile. `space` defaults to `default` if omitted. Links contain no credentials,
page URLs, prompts or executable actions.

`packages/browser-reference/index.ts` owns strict URI parsing. The browser's
`tabReferences` adapter creates and resolves links against the existing tab
model. Unknown/duplicate parameters, credentials, ports, fragments, malformed
escapes and control characters are rejected. Matching requires the tab ID,
group and space together. Renaming a tab/group preserves a link; moving a tab
to another group invalidates it. Archived, missing and profile-mismatched tabs
are unavailable. There is no automatic URL fallback or recreation of a session.

The installed `kudium` protocol accepts startup, second-instance and macOS
`open-url` delivery. Startup requests wait until the workspace is ready.
Website navigation, redirects and `window.open` links are consumed by the same
navigation-only handler. An existing owning window is brought forward; unloaded
tabs use the normal selection/wake path. Group locks retain the normal human
unlock flow. Private windows are not registered as external deep-link targets
and their Copy tab/group link actions are disabled.

Address-bar Copy offers **Copy page URL** and **Copy for AI**.
Tab/group menus offer **Add to chat** and **Copy for AI**. Collection menus and
the native page Copy Link submenu use the same **Copy for AI** label. Native row
menus retain their existing lazy menu factories.
Opening a copy menu requires no network, permission change, or filesystem work.

Internal AI prompts recognize valid links outside code samples. AI Markdown
allows only these validated Kudium routes and dispatches navigation on a human
click. MCP `resolve_reference` handles both links and existing `@group/page`
aliases. `list_tabs` and `list_groups` include `deepLink`; use `resolve_reference` to obtain a stable `tabId` before calling other tools,
resolved only within the existing scope and unlocked groups.
No link changes AI scope, grants permissions, starts a task or changes history.

Web launch URL: `https://browser.kudium.com/open?link=<encoded canonical URI>`.
The public route uses the shared parser, does not look up browser metadata, and
offers an explicit app-open button plus a download fallback. It has no automatic
redirect or launch script, no analytics, no cache, and a no-referrer policy.
Website deployment and installer publication are separate from local source
verification; new web/native routes must be deployed/released to reach users.
