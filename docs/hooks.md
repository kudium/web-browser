# Using page hooks

## Live editing with AI

Keep the page selected and ask Kudium AI or a connected MCP assistant to preview
a change to a named site hook. For example, “Preview a quieter playlist with the
current episode highlighted. Keep playback running.” Approve the session in
Kudium. Use **Pick element** to point at a control, then describe the change.
**Original** and **Preview** compare the saved hook with the current draft.
Undo and redo retain up to 20 edits. A new edit after undo replaces the redo history.

CSS changes can keep the running script and player intact. The browser asks before
running changed JavaScript or styles that load resources. Use the isolated hook
test for before-load changes. Scripts should register cleanup with
`context.onCleanup`. Stop discards unsaved changes, but cannot reverse network
requests or arbitrary changes a script made to the page. Navigation, a scope
change or 30 minutes of inactivity ends the session. **Save** reviews the diff
and applies it to the site's shared login profile.

Capture a page with the camera or ask the assistant for a panel, combined view
or comparison. For a comparison, capture Original first, then restore Preview.
Review for private details before sharing. Ask for a crop, redaction or retake
as needed. The camera keeps images in memory for the session. An assistant
capture shares a smaller image only after approval.

Ask the assistant to prepare a listing after saving. Review the publisher,
source, license and images in Kudium. The default is your connected browser
account. To use another account, sign into the marketplace in this tab group
and specify its email. The browser checks that login separately. Confirm the
rights declaration and publication to send the package. A submission may still
be awaiting approval.

## Developer tools

Open a page’s Developer tools and choose **Presets** to enable an enhancement.
Each preset becomes its own named hook. Re-enabling it preserves any code edits.
Color presets accept a hex color; visual effects can vary by website.

**Save hooks** saves without executing. It stops the site’s previous executions
so outdated code cannot keep creating outputs. **Save & Run** saves first, then
reloads the page. Failed saves never start execution. Disabled hooks offer an
explicit Enable & Run confirmation. Page targets apply on document loads and
same-document navigation, including back/forward and SPA routes.

Before load runs only on a new document; its DOM may not exist yet. Route changes
clean up previous work, reapply matching CSS, and rerun matching after-load code.

Hook enable/disable switches save immediately; website editor switches also save
the current validated draft. There is no separate Save step for a switch. Use
Play to run an enabled hook on the current page without reloading. New marketplace
installs are enabled by default. Updating preserves the installed hook’s enabled
state and exclusions. A previously disabled global master switch stays disabled.
Exploring the marketplace closes the installer; a retained native editor is hidden
so a returning install link can open visibly in the browser or Preferences.

## Hook list order

The Developer page lists active hooks first, then the most recently edited hooks
within each section. The default hook follows this same order; it is not pinned. Opening the editor
without a specific hook target selects the first sorted hook. Explicit links
and subsequent manual selections are preserved. Global activity follows the current website's Auto settings,
exclusions and global switches. Saved code, name and rule changes update the edit
time; saving an untouched hook preserves it. The selected editor stays open when
its list position changes. Older hooks without an edit time keep their relative
order until edited.

## Duplicate and copy hooks

Local hook options include **Duplicate hook** and **Copy to global hooks**. Global
hook options include **Duplicate hook** and **Copy to local hooks**. Local copies
save immediately with the current validated draft and open in the editor. Copying
from local to global adds the copy to All groups; duplicating a global hook keeps
its original scope and Auto/website settings. Global master disable remains in
effect.

Copies get independent hook and action IDs and are enabled by default. Code,
page rules and actions are preserved, but marketplace update links and publication
identity are removed. Editing, deleting or updating the original cannot overwrite
the copy. Existing limits of 20 hooks per destination still apply.

## Global hooks and website exceptions

In a website’s Developer hook list, the switch beside a global hook enables or
disables it for that hostname only, across HTTP and HTTPS. The hook remains
installed, and excluded hooks stay visible so you can enable them here again.
Other websites keep their existing behavior. Exact hostname exclusions do not
include subdomains; manage wildcard exclusions in the global hook editor.

Use **Disable everywhere** in the hook’s options, or disable it in Global hooks,
to stop it throughout its installed scope. **Enable everywhere** restores the
global switch while preserving website exceptions. A website switch cannot
bypass a disabled global hook or the global master switch. Deleting the global
hook removes it throughout its scope, including its website exceptions. An
All groups hook covers every group; a narrower hook covers its session only.
Separately installed copies remain independent hooks.

## Work that stops cleanly

Timers created inside a hook with `setInterval` or `setTimeout` are owned by that
execution. They require function callbacks. Prefer `context.listen` for event
listeners. Register cleanup for DOM effects and observers:

```js
const badge = document.createElement('span');
badge.textContent = 'Hook active';
document.body.append(badge);
context.onCleanup(() => badge.remove());

context.listen(document, 'click', (event) => log(event.type));
context.setInterval(() => log('Still watching', context.url), 5000);

const observer = new MutationObserver(() => log('Page changed'));
observer.observe(document.body, { childList: true, subtree: true });
context.onCleanup(() => observer.disconnect());
```

`context.signal` is aborted when an execution stops. Use it with `fetch` and
check it before applying results after an asynchronous operation.
`context.runId` identifies the hook stage execution. Callbacks must finish their
initial setup within ten seconds; register ongoing work instead of awaiting an
endless loop. Cancellation does not forcibly interrupt arbitrary synchronous
JavaScript or reverse DOM mutations without registered cleanup.

## Errors, AI and recovery

Run output identifies the hook and stage. Runtime stack traces from hook code
offer **Go to line**; syntax problems are also marked by editor diagnostics.
**Fix with AI** opens the assistant with the selected source and recent errors.
**Ask AI** lets you describe an outcome, such as a price-change alert.

Both actions prepare a prompt; you submit it in the assistant. AI uses the
existing site customization tools. Changes require local review, with a diff
of source, enabled state and page targets. Approval saves the configuration;
generated code is not automatically run by these editor actions.

**History** previews previous versions and restores only the selected hook.
Restoration preserves its current enabled state and leaves other hooks alone.
History retains ten recent snapshots plus the latest successfully executed
snapshot for each hook, with a maximum of 31 snapshots per site. Successful
setup is not a guarantee that a long-running monitor will continue to work.

## Verification

Runtime, storage, editor and review tests live in `apps/browser/src/__tests__`.
The native smoke test exercises the actual Electron sandboxed preload against
an isolated local fixture:

```sh
cd apps/browser
npx electron .erb/scripts/hook-runtime-smoke.cjs
```

It uses a temporary profile and verifies route matching, back navigation,
owned timers, CSS removal and cleanup without touching the user’s browser data.

## Sidebar output and custom designs

Page hooks can publish structured output or sandboxed HTML through
`context.panel.show`, `update`, `close` and `onAction`. Reuse the existing Panels
sidebar and group picker. See [hook-panels.md](hook-panels.md) for the API,
permissions, lifecycle and limits. The hook developer Examples list includes
Markdown, link tables, JSON, status/actions and a custom HTML dashboard. These
APIs are implemented in the development build and require a future stable release.
