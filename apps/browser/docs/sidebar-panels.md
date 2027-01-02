# Reusable sidebar panels

The right sidebar contains independent Chat, Notes, Activity, Tasks, Developer,
Email and registered-feature pages. Opening a page appends its column in opening
order; an already-open page keeps its position. Each page has its own close
control. Width, resize handles and left/right/top/bottom placement remain owned by the
workspace shell.

The Panels picker includes the built-in Recent tabs option, shown by default
when no native panel is selected. It reads the same live MRU history as the tab
switcher and footer, scoped to available tabs in the current space and favorites.
The existing group picker filters the list. Rows reuse `TabThumbnail` and the
workspace's cached preview subscription, including its website/profile identity
checks, without capturing pages or creating another history store. Hidden lists
pause their subscription. Selection uses the existing panel preference, native
views remain retained when switching to Recent tabs, and independent extensions
still open their own columns. Recent tabs uses `SidebarPanelHost` for pop-out,
docking and retained React content.
Right-click or Shift+F10 on a recent row opens the workspace's existing tab
context menu on demand, with the same current-tab and group-lock validation.
Keep the displayed order and new rows deferred while the pointer or keyboard focus
is inside Recent tabs. Apply the latest MRU list after both leave. Selection feedback
and metadata stay current; unavailable tabs are removed immediately. Group changes
and reopening refresh the list immediately. Continue listening to the shared MRU
events while visible, without timers or a second history store.

Switching pages in single-panel mode changes visibility while the shared
host retains the open pages. Keep visited React content mounted across picker
changes too. Use visibility to pause expensive or interactive work. Devices
uses the retained page list and floating host state to distinguish switching
from closing. Switching suspends previews and AI access. Closing the Devices tab or the host releases the connections.

Developer keeps the current linked project snapshot while its editor is
mounted. Hiding the panel pauses the project subscription. Showing it again
refreshes the link and discards the previous editor if the folder changed.
The main process still validates each file operation.

The Panels picker uses one searchable list. Page hooks are filtered against
the focused, unlocked website and matched to existing output by tab and
scoped hook ID. Selecting a runnable hook enables it for this hostname if
needed, runs it and reveals its first panel. Additional outputs stay accessible.
Workspace-only and context-menu-only hooks have no page code to run. Manage
those in Preferences. The global master switch and wildcard exclusions still
take precedence over a picker click.

## System library

Downloads, History and Archive share the left sidebar's library shell. Keep the
tab panel and its content as bounded flex columns with `min-height: 0`; only the
list scrolls, while navigation, counts and search remain visible. The standalone
Downloads window uses the same bounded list layout.

Reuse the shared compact rows, `library-row-primary` buttons and
`workspace-row-action` controls. Titles retain their full width and fade under
hover or keyboard actions. Primary buttons stay transparent so each row owns
one background. Download source filtering uses the existing `aiManaged` record
flag and does not create separate storage or permission rules.

The footer download button opens Recent downloads when completed downloads have
not yet been viewed in this window; otherwise it opens the full Downloads space.
Recent downloads reuses the Downloads component with five rows and a View all
downloads action. Opening the popover clears its badge without dismissing the
popover or switching to the full space. The popover uses the shared native-overlay
readiness path and a neutral panel surface.

Completed rows in both views start Electron native file drags. The renderer
sends only a download ID; the main process resolves its scoped record, validates
the file and rechecks its identity and requesting document after loading the
icon. Hover/focus prepares the icon without starting a drag. Thumbnail requests
are limited to four per mounted list, and filtering replaces queued work.

After building the production renderer, run
`node .erb/scripts/run-browser-ui-smoke.cjs --library-ui-only` from `apps/browser`.
It verifies native wheel scrolling with long lists, fixed headers, compact rows,
hover and keyboard actions, full-width titles, narrow/normal layouts in both
themes, and standalone Downloads scrolling using a disposable profile.

## React feature content

Autofill is built-in React content in `SidebarPanels`, alongside Recent tabs and
registered extensions in the Active picker. Selecting Autofill replaces content
inside the same panel area. It does not create another sidebar page or toolbar.
The existing `SidebarPanelHost` owns width, docking, floating windows and close.
`SidebarPanels` supplies the shared header and panel picker to the content;
Autofill adds the shared group picker and Personal Data action in that
same header row. The quiet Add new action opens the existing Personal Data editor
with the selected storage scope; it reuses authentication, validation and saving.
Its search stays mounted while another panel is selected,
metadata subscriptions pause, and native content stays retained and hidden.
Visible content refreshes on vault changes, lock events and window focus;
only failed loads offer an explicit retry, without a routine refresh button.
Selection uses `SIDEBAR_PANEL_SELECTION_KEY`, including restoration.
Extension pickers reveal the same React Panels host instead of adding an
Autofill sidebar column or making native extension window controls host React.

The panel browses existing Personal Data summaries, with current-page suggestions
before other saved items. Use quiet borderless group surfaces and inset separators
between rows. Other saved items start collapsed when page suggestions exist, stay
available through one disclosure, and expand during search. It does not read or cache passwords or saved field
values. All unlocked groups remain available, with current-group URL matches
first. The picker changes priority rather than eligibility; effective current-group
overrides and hidden records remain respected. Input suggestions, password
browsing and saved-value browsing share the same unlocked-source collection.
Ranking lives in `browser/autofillPriority.ts`: exact URL matches, related websites,
current group, previous selection, then browser data. The panel, input dropdown,
metadata availability and explicit browsing reuse this policy. Serialize its
self-contained comparator into the isolated preload with explicit dependencies.
Ranking never expands source eligibility or bypasses authentication.
The input popup uses a compact, borderless **Fill form** text action on row
hover or keyboard focus. Keep its label visible, preserve full-width account text
and fade beneath the trailing action without moving the row content.
Extensions with the `privacy` permission can control
`chrome.privacy.services.autofillAddressEnabled`, `autofillCreditCardEnabled`
and `passwordSavingEnabled` through `get`, `set`, `clear` and `onChange`.
The adapter persists overrides in the existing extension catalog. Global
installations apply across eligible loaded groups; selected installations affect
their selected profiles. The latest installed eligible controller takes precedence.
Disabled, unloaded or removed extensions stop controlling the setting, and clearing
an override restores the previous controller or default. User preferences and
manual Autofill remain intact. Address and card settings control automatic field
suggestions separately; password saving controls capture and automatic save prompts.
Incognito control is unsupported and rejected. Run
`.erb/scripts/extension-privacy-smoke.cjs` with Electron to verify real extension
callback/promise APIs, workers, change events, scope, persisted overrides,
automatic suggestions, manual filling and unload recovery with disposable data.
Other-site panel items can be explicitly reused, with the destination visible
in the panel and the saved origin unchanged. Selecting an item is the fill
confirmation; do not show a second confirmation dialog. Vault authentication
and target checks still run. Locked groups cannot load or fill
their data, including if they lock after selection. Filling goes through the existing native
authentication and main-frame form matcher, without submitting.
Selections bind to a browser-owned tab, window, document, URL and group before
authentication and are revalidated afterward before filling. Switching
tabs, navigating, replacing the document or locking its group invalidates the
target. Floating panels retain the same owning browser window checks.

Suggestion lists in the isolated page picker use readable compact borderless account rows, with
one secondary line for useful website/group identity, supplied by the existing
cached tab reference registry. Omit generic profile and Browser data labels.
Successful fills dismiss the picker without completion dialogs or toasts, even
when only some fields match. Close hides it until reload without another question;
website controls remain in Site Settings. Rows keep full-width labels, one background and the shared
26px form-fill action on hover and keyboard focus. Text and values remain
assigned with `textContent`; the website never receives the preload bridge.

Run `.erb/scripts/autofill-panel-smoke.cjs` with Electron from `apps/browser`
for production panel layouts at 368/260px in light/dark, search, picker,
hover/focus, loading/empty/error/disabled/pending and explicit filling of a disposable
Chromium login form, including explicit cross-site reuse from another group. Set `KUDIUM_AUTOFILL_PANEL_EVIDENCE` to save captures.
The fixture simulates native authentication and confirmation; it does not verify
personal credentials or OS authentication. Target-change checks have focused
regression tests in `autofillPanelTarget.test.ts`.
Run `.erb/scripts/autofill-picker-smoke.cjs` with Electron to verify picker and
content together in the shared host at 368/260px in light/dark. Set
`KUDIUM_AUTOFILL_PICKER_EVIDENCE` to retain captures.

`components/UI/SidebarPanelHost.tsx` supplies a stable portal container,
document/overlay contexts, and dock/undock lifecycle. Pass a stable `id`, `title`,
`active`, and React content. `onDock` and `onWindowClose` let a feature restore
its own selection rather than writing Assistant preferences. The
`AssistantPanelHost` wrapper preserves the existing built-in panels' saved
placement and behavior.

Generic floating names use `kudium-sidebar-<id>`; IDs must start with a lowercase
letter and contain only lowercase letters, digits, or hyphens (up to 64 chars).
These blank windows are permitted only by the trusted workspace host. Remote
navigation remains blocked.

Retained React pages use `AssistantPanelVisibilityContext` to pause work that
is only needed while visible. The host reports a docked page as visible while its own column is open;
floating pages remain visible. Keep
drafts mounted while pausing subscriptions and refreshes for hidden pages.

## Isolated native feature content

`main/sidebarPanels.ts` exposes `sidebarPanelsFor(window).register(provider)`.
A provider supplies `info` (`id`, `title`, `kind`), a `contentKey`, an optional
availability predicate and group ID, and a factory returning a
`WebContentsView`. Main-process features register providers; renderer IPC can
only select registered IDs and report their visible rectangle. It cannot
provide a URL, session, preload, or view factory.

Use `kind: 'hook'` for future hook result pages or `kind: 'feature'` for other
features. The provider owns its content/session security policy. Use sandboxed
views with context isolation and without Node integration for untrusted
content. A changed `contentKey` replaces stale content; hiding a panel keeps its
view available without remounting. Remove the provider when its feature ends.

Page-owned hook outputs include their owning tab's `sourceId`. These share the
existing Panels area rather than appending a column for every output. The shared
picker selects among the current page's panels; each tab retains its native views
and last selection. Switching tabs restores the cached view and the area's saved
width and dock, while unrelated extension and app columns keep their identities.
An explicit built-in selection (Devices, Autofill or Recent tabs) stays selected
when hooks publish or an extension opens another column. For page outputs, a
tab's own selection takes priority. On a new tab the last chosen matching hook
output can arrive late and replace the initial default without requesting focus.
Explicit picker choices and manual hook runs can still switch the selection.
Background page output may update its cache but cannot reveal or expand the area.
Closing or unloading a source tab releases its panels through the existing page
lifecycle.

During a matching navigation or route refresh, keep the old panel registration
and presentation while the approved hook republishes its output. Reject old page
actions and cancel pending requests immediately. Unmatched destinations, changed
permissions, group locks, explicit disposal and source destruction remove the
panel. Outputs not republished by hook completion are removed; a 30-second limit
also bounds stalled refreshes. Stable HTML templates update their data in the same
view through `kudiumHookPanel.onUpdate`, preserving local input and scroll state.
Changing the template, CSS or script creates a new isolated document.

Run `.erb/scripts/hook-panel-retention-smoke.cjs` with Electron from `apps/browser`
for real retained views, draft preservation, per-tab selection, blocked stale
actions and suppressed background reveal. Its unrelated theme and menu adapters
are stubbed, and it uses disposable local sources.

The shared registry handles selection, resize bounds, unavailable content,
view cleanup, error reporting, and hiding behind workspace dialogs and the tab
switcher. The `SidebarPanels` renderer component supplies the shared header,
selector, close action, pop-out action, and native content slot. Native panels
move their existing view into a sandboxed window with a Dock back control.
Docking or closing that window returns the same view without reloading its
content or changing its session. Closing the Panels sidebar page hides its
viewport and preserves the existing view and saved selection. Reopening restores
that selection without revealing another sidebar page. Provider-list metadata
refreshes must update geometry without sending an intermediate null layout. Profile changes and unloading still remove
unavailable content while it is floating.
Extension requests open only their owning window, without persisting a
cross-window Assistant pane change.

Authentication and other ordinary popup windows can share the extension's
profile without owning a sidebar host. Sidebar refresh skips those windows.
Extension pages retain their logical workspace owner when popped out:
`windows.getCurrent`, `tabs.query({currentWindow:true})`, and `tabs.create`
without an explicit window use that owner rather than an unrelated focused
authentication window. A worker without an owning tab resolves current-window
queries against the last focused workspace. A missing or conflicting window
scope returns no matches. The tab adapter refreshes the committed URL before
subresources finish loading and respects the host selection when an asynchronous
tab creation finishes. Native extension views are not added to browser tab
lists. `tabs.create` requests use regular Kudium tabs in the existing group,
including cross-site authentication pages. They retain the group's profile
and use normal navigation, history, and context menus. Extension-package
documents also use group tabs, validated against the loaded package in that
profile, with no workspace preload. New tabs clear the source tab's forced
default URL and stale restoration/customization state. The automatic popup
route and its separate lifecycle bookkeeping have been removed. Replacing an extension's
sidebar document with an authentication website is not the behavior of
`tabs.create`, and website embedding restrictions still apply.

Extension `windows.create({type: "popup", url})` supports one document from the
calling extension's loaded package. The native window uses the same isolated
profile and shared extension-page navigation/context-menu policy. Its tab
queries and new-tab actions retain the workspace owner, while `windows.getCurrent`
from the popup returns the popup's own ID so closing it cannot close the workspace.
Popups close when their owner closes or their extension unloads. Requests for
foreign packages, privileged or remote documents, private-profile changes, and
unsupported window types reject before window creation. Ordinary authentication
websites continue to use the existing regular-tab route.

## Chrome extension side panels

`main/extensionSidePanels.ts` adapts the existing authenticated extension router
to the generic registry. The reproducible preload patch runs during
postinstall, development startup, builds, and tests for extension frames and
classic/module service workers.

Supported APIs are `getOptions`, `setOptions`, `getPanelBehavior`,
`setPanelBehavior`, `open`, `close`, `getLayout`, `onOpened`, and `onClosed`.
Extensions must declare `sidePanel`. `side_panel.default_path` supplies the
initial resource. Panel options and toolbar behavior persist per profile;
tab-specific options are tied to live tab IDs and discarded on tab removal.

Bitwarden's installed package uses `popup/index.html?uilocation=sidebar` when
its manifest declares `sidePanel`, `sidepanel-disabled.html` and the matching
`popup/index.html` action. Match this vendor layout and extension identity,
not an exact release version: compatible package updates must keep the vault
panel available. Explicit toolbar popup choices still apply.

The signed-out package check verifies the panel’s active tab stays on a local
login form when another tab registers in the background, then follows explicit
switches. Run it with
`node .erb/scripts/background-electron.cjs bitwarden-panel-package-smoke.cjs /path/to/package`.
It uses an isolated profile and never fills credentials.

Only resources inside the loaded extension package may be panel documents.
Views use that extension's session, never the workspace renderer's session or
preload. Available panels follow the workspace's active profile and tab;
disabled, unloaded, and out-of-profile panels cannot open. HTTP(S) links open
as regular browser tabs, while privileged destinations and external redirects
are blocked. `open` requires a recent native user input or authenticated
toolbar click. Specify one `windowId` or `tabId`; tab targets must be active.

Muse from Meta 2.1.12 declares `panel/index.html` and uses `open` and
`setPanelBehavior`. Sidebar support does not imply support for every other
API it requests, such as `debugger` or `tabGroups`.
The browser API adapter supplies tab-group membership, group properties,
queries, and lifecycle events, plus tab-bound debugger attachment, commands,
targets, events, and detachment. Group state comes from the saved workspace.
There is no separate in-memory group engine. Without a workspace host,
queries are empty and mutations reject explicitly.
`main/extensionWorkspaceGroups.ts` projects saved Kudium groups into stable
Chrome IDs. `tabs.group` creates or joins a real Kudium group through the normal
workspace save path; title, color and collapse updates persist and appear in the
group sidebar. Moving tabs retains the login profile and checks both source and
destination group access. `tabs.ungroup` creates standalone Kudium groups while
reporting Chrome's ungrouped ID (`-1`). `tabGroups.move` reorders complete groups
inside their current window through the same saved workspace mutation. Cross-window
moves remain unavailable. Flattened worker and iframe debugger sessions are
tracked beneath an extension-owned tab. Unknown sessions and privileged child
targets are rejected; auto-attach filters exclude other target types.
Tab-level Runtime, Page, Input and Emulation commands and `Browser.getVersion`
are supported; browser-wide discovery and control remain unavailable. Privileged pages, foreign-profile
tabs, and attachments owned by another extension are rejected. Navigating an
attached tab into a privileged page detaches its debugger; removing a tab or
unloading its extension also cleans up attachments.

Run `npm run test:muse-compatibility` to download and validate the actual Muse
package in a temporary profile, start its worker, and verify its rendered
signed-out panel and pop-out path. This separate network check does not use the
user's sign-in or installed package. It also clicks the real Sign in button
with native mouse input and checks the account input in the authentication
tab, using the same profile. It is not proof of completed login, chat or task
execution; those require acceptance testing with a Muse account. The generic
release fixture checks group operations and a real CDP command on a disposable
HTTP page for both classic and module workers.

The panel header uses the shared sidebar toolbar and a full-width native content
slot. Its target defaults to **Auto · current group**. Picking a group keeps the
extension's active-tab context in that group's profile; an unloaded target is
selected so its native tab can start. The picker cannot install an extension or
grant access to another profile. Only approved extensions in the target profile
appear. Unavailable or locked targets fall back to Auto. Selection and target
preferences survive restarts, and native content remains alive when the sidebar
is hidden. Extensions remain responsible for persisting their own internal
conversation state across application restarts.

## Verification

### Extension context menus

Extensions declaring `contextMenus` use the existing extension menu registry
for page menus, toolbar action menus, and extension sidebar content. The
guarded `patch-extension-context-menus.cjs` dependency patch implements
create/update/remove/removeAll, visibility and title changes, scoped parent
trees, and checkbox/radio state with `checked` and `wasChecked` click data.
Menu IDs belong to their extension, so identical IDs cannot collide between
extensions. Use the shared `attachPanelContextMenu` to combine extension entries
with the shared browser page menu; do not create another menu registry.

Right-clicking native panel content uses `showBrowserContextMenu` against that
panel's WebContents and its current native window, including after undocking.
Navigation, editing, link/image actions and inspection target the panel.
HTTP(S) documents also offer page saving and printing. Privileged extension and
hook documents keep page exports disabled; native system sharing is omitted from
panel menus so its OS-owned actions cannot outlive panel authorization. New links use the
provider's existing group/profile route; new-group choices require a provider
that supports that operation. Panel selections do not invoke tab-bound AI or
vault workflows on the main page behind them. Form also offers **Generate password**:
it fills the clicked, editable password field or copies a password when no
eligible target is available. The shared field bridge captures only that target,
with an 8 ms scan budget and a 60 ms wait deadline, and rechecks it before filling.
Generation runs only on choice, uses cryptographic randomness, respects field
length limits (12 to 128 characters), and neither saves nor submits the password.
Trusted app fields retain the
smaller `shellContextMenu` editing menu.

Menus are built only on the native context-menu event. Choices, including nested
extension entries, recheck document revision, URL, availability and native
ownership. Navigation and destruction dismiss the menu; hidden views reject old
choices. Saving rechecks the document after the file picker returns. These paths
perform no authentication or network work while constructing menus. Only an
editable password target receives the bounded field-handle probe; it reads no value.

Run `node .erb/scripts/run-panel-context-menu-smoke.cjs` from `apps/browser` for
real native right-click events, page/link/image/edit menus, password filling,
clipboard destination, panel history,
docked/floating ownership and stale nested/extension/hidden-action rejection.
The disposable fixture substitutes cached browser search preferences and intercepts
clipboard writes to protect the user's clipboard. It
uses real WebContents and native menus; its parent removes the profile after
Electron exits. It does not sign in to a vault or exercise system print/save dialogs.

A validated native menu choice supplies the existing side-panel user gesture
gate before dispatching the extension worker's `onClicked` event. Page clicks
report the clicked tab; extension views without a browser tab do not fabricate
one. Disabled, hidden, unloaded and foreign-profile entries cannot dispatch.
Extensions still own their menu visibility and authentication behavior.

The installed-dependency CJS/ESM regressions run through the standard test gate.
The native side-panel fixture also reproduces Muse's hidden-item creation and
visible-item update through real classic/module workers, verifies the clicked
tab, opens the panel from the menu gesture, and checks action checkbox events.

Run TypeScript and the browser unit tests. The new registry and adapter tests
cover profile boundaries, resource paths, tab settings, visibility, IPC trust,
and cleanup. Run the real fixture separately from `apps/browser`:

```sh
npm run test:extension-side-panels
node .erb/scripts/run-extension-side-panel-smoke.cjs --ui
```

The fixture uses disposable profiles and verifies both worker types, native
extension content, permissions, user gestures, tab-scoped panels, lifecycle
events, profile switches, and unloading. It does not alter the user's installed
extensions or browsing profile.
The UI fixture bundles the actual shared header and stylesheet, checks the
full-width native viewport, switches content through layout IPC, preserves a
typed draft across hiding/reopening, and restores panel/target preferences after
a renderer restart.

Native viewport rectangles must use `clipSidebarPanelBounds` before placement.
A CSS slot can extend a few pixels beyond the window after sizing or inset
changes; rejecting the whole rectangle leaves an extension selected with no
content. Clip partially visible slots to the window, and hide only fully
offscreen or invalid slots. The registry regression preserves the reported
1514 × 684 window and 3-pixel bottom overflow that blanked Muse.

## Fast page switching

`SidebarPanelHost` stops passing parent renders to a page while it is hidden. The
page keeps its state and its own updates, and receives current props when it is
shown again. Do not rely on a parent render to reach a hidden page; use an event
or shared store for work that must continue there. Undocked pages always update.

Read the tab list with `tabSnapshot()` when rendering. It is shared and read-only.
`AppManager.getAll()` parses every saved tab, icons included, on each call; keep
it for changes. Never call either once per row. Activity draws 100 entries at a
time and memoizes its rows.

Measure with `node .erb/scripts/panel-switch-performance.cjs [label]` after a
production build. Results: [panel-switch.json](benchmarks/panel-switch.json).

## Reuse rules

Sidebar panels share the page frame and 36px header in
[panel-frames.md](specs/panel-frames.md). Native panel views use
`PANEL_INNER_RADIUS` so they sit inside the panel's hairline.

Use `GroupPicker` for tab-group selection and other searchable header choices;
the panel and tab-group pickers belong in the same `AssistantPageHeader` row.
Use `EmptyState` for sidebar placeholders, with feature-owned text, icon and an
optional action. Panels and Developer share it. Do not copy their markup, picker
search/keyboard logic, or styling into another feature.

`AssistantPageHeader` owns row height, vertical spacing, action sizes and picker
appearance for every sidebar page. Use `edgeToEdge` when a page's content extends
outside the sidebar inset; it restores the same header alignment without adding
padding to the content. Do not add page-specific header padding, height, borders,
or control sizing. Page classes may arrange feature actions and accommodate a
pinned history rail, but must preserve the common header design.
Headers must be the first element in each page's layout and occupy the shared
`--assistant-page-header-height` slot. Keep scrolling and pinned-history offsets
in the content below that slot, never on the header or its whole page container.
The native UI fixture switches between the retained Chat, Notes and Activity
layouts and checks their header rectangles, including scrolling Activity.
Use `assistant-page-body-wide` for content that needs the full sidebar width
with one compact gutter. Do not stack sidebar padding, body padding and list
padding; Developer uses this shared body layout for its project controls and
page/file content. Card padding belongs inside the card, not around the list.
Shared sidebar headers use this same compact 8px inset. Normal headers reclaim
the outer content padding; edge-to-edge headers already occupy the full width.
Keep this alignment in the shared header rules, never in page-specific offsets.
Use `ChromeIconButton` for header icon actions, including Radix popup triggers;
do not mix Radix ghost-button sizes with chrome controls. Shared picker icons
are 16px and header controls are 26px, including their flex basis. Page containers
must not clip the shared header's reclaimed inset; put overflow scrolling on
the body below it. Verify actual Developer, Notes and Activity components at
368px and 640px, including control dimensions and clipping, and visually inspect
the running app's headers instead of relying only on toolbar rectangles.
Full-width panel content may reclaim horizontal padding only. Let the shared
frame's flex layout own its height; never use negative bottom margins to extend
content past the border. Native panel views use the frame's inner corner radius
and must end inside its bottom border. The native UI fixture checks this edge;
window-bound clipping remains a fallback, not a substitute for frame sizing.

Extension adapters translate Chrome contracts into the existing Kudium model;
they must not create a second group store, save path, permission mechanism, or
popup navigation system. Workspace changes use `AppManager` and its existing
access checks. Native panel content is hidden while a shared picker is open so
its popover can receive input, then restored without recreating the content.
Global menus and dialogs use `useNativeOverlay` and the existing window layout
suspension for both website viewports and native sidebar content. Check overlap
separately for `.browser-viewport` and `.sidebar-feature-content`, and send the
results through `suspended` and `sidebarSuspended`. A menu covering only a website
must not hide an unrelated panel. Full-window dialogs still suspend both surfaces in that window. Before hiding
a docked native panel, capture and paint its pixels through the shared snapshot
presentation helper so its background does not disappear. Keep the existing
view alive, release the capture on resume, and reject late capture results after
dismissal, panel switches, or host disposal. Panel pickers use this same overlap
path rather than reporting a null layout when they open. An undocked
panel belongs to its child window and must remain visible during parent-window
popups. Recheck overlap when surfaces resize, scroll, appear or disappear. Include every
native surface in the shared overlap detection, including scoped portals that
overlap a panel; do not add separate menu-specific suspension state. The native
UI fixture opens Browser options and checks panel hiding and restoration.
Sidebar website links use the owner window's shared `protectWindowNavigation`
handler and `open-sidebar` tab request, including normal anchors, `window.open`
and the shell's native Open link context-menu action. Detached sidebar windows
inherit this handler from their owner. The renderer reuses `commandDestination`
to open or focus the URL in the current group and profile, without applying
external-link routing rules or launching the system browser. Do not add separate
navigation callbacks to each sidebar page. Keep remote documents out of the
trusted shell window and block redirects. Native regression coverage clicks
actual Activity items and anchors; unit coverage checks detached ownership,
context menus and existing current-group destination behavior.

Hook output providers reuse this registry and its native-view lifecycle. See
[hook panel API](../../../docs/hook-panels.md). The shared host tracks the focused
group alongside its session reference so Auto distinguishes groups sharing a
profile. Keep group storage and navigation in their existing adapters. Custom
hook documents have a separate minimal sandbox preload, not the trusted app
preload; bridge calls require the original enabled hook/frame/token and matching
group. Do not expose privileged shell or extension APIs to custom HTML.

Resize and drag state must not suspend native sidebar content. Send only the
sidebar surface’s actual overlay intersection through `sidebarSuspended`; the
main process must honor an explicit false even when website suspension or the
tab switcher is active.

During sidebar resizing, pointer movements coalesce to one width update per
animation frame and flush the final width on release. Hook-output updates must
not resend unchanged native bounds. The shared registry restores the current
slot when an active document changes, respecting suspension, so new HTML output
cannot depend on redundant renderer layout messages or flash over a resize drag.

## Managing a panel provider

Providers may supply a `manage` callback. The shared registry advertises
`canManage` and accepts a trusted owner-window `manage` request for an available
registered provider. GroupPicker renders its Manage button separately from the
selection button and closes the popover before dispatch. Management never
activates the provider or creates its view. Hook providers open their original
site/global editor and source scope; extension providers reuse `extensionMenu`
with their own profile. Do not infer ownership by parsing renderer panel labels
or maintain another extension management path.

## Panel selection history

The shared panel header has Previous panel and Next panel controls. Both are
hidden when no history is available. Once either direction is available, the pair
stays together with the unavailable direction disabled to keep picker sizing
stable during navigation. The native
registry retains up to 50 panel selections per window, including hook reveals.
Navigation reuses existing views and does not change the website or tab group.
Removed and unavailable providers are skipped. Choosing a new panel after going
back discards the forward branch. History survives closing/reopening the sidebar
for the current browser session; it does not retain old versions of a provider's
updated document.

## Portable project groups

Linking a folder from the Developer panel or dropping it on a group reads its
`kudium.workspace.json` before writing browser context. An existing manifest gets
the shared workspace diff review: group name and slug, layout, supported session
mode, URLs and tab pins, project scripts, site permissions, terminal definitions,
skills and named AI sessions. Existing tabs and scripts are retained. Script
commands are saved without execution; restored terminals stay stopped. AI trust
and browser access mode require a separate review through the existing permission
guards. `setup_project` retains its own approved link path and does not repeat the
native import review.

With **Keep browser context in linked projects** enabled, one main-process writer
updates the manifest after group, URL, project script, terminal or site-setting
changes. Saves coalesce for 500 ms; unchanged layouts do no filesystem work. The
file retains declared skills, named AI sessions and script shortcuts. Terminal
directories are relative to the project, so a teammate can clone the folder and
link it in their own browser. Local browser/group IDs, global scripts, terminal
output, live processes and account credentials remain outside the manifest.

Unlinking retains the portable JSON. Starting the browser leaves an existing
manifest intact. External edits are checked before subsequent writes; conflicting
changes use the existing project attention control for an in-place review.
On startup or first opening an already-linked project, missing JSON script
declarations are recovered into the shared script store without running commands.
Existing local edits are retained. Terminal requests similarly load missing named
definitions and safe relative directories, without starting shells or changing
existing terminal sessions. Recovery runs once per linked project in the session,
so deleting scripts or closing terminals does not immediately restore them again.
Later external configuration changes use Review changes in the existing project attention popover. Nonrecursive folder watchers coalesce JSON changes for 150 ms and ignore browser-owned saves. Project metadata refreshes immediately; runnable configuration remains pending until its native diff is approved. Invalid JSON and unsupported fields include their line and column, with Open JSON available from that same popover. Script commands use hover/focus tooltips, and terminal tabs show safe relative directories.
The AI's existing `get_workspace_config` tool reads this file, and the generated
AGENTS.md reference points project agents to it and the Kudium MCP bridge.

The manifest's `project.knowledge` references `.kudium/project.md` by default.
Linking creates missing Markdown notes and updates the managed agent reference;
opening older links adds the reference without replacing group settings. User
notes survive sync, rename and unlink. The workspace tool returns bounded notes
separately after Developer folder access checks, and new Chat requests include
the selected project's notes as reference data. See
[the workspace specification](specs/group-workspace-file.md) for limits and custom paths.

## Linking project folders

The Developer page presents Link Folder on its own centered row. Linking from
Developer or group settings selects Files; group settings opens the same
Developer panel using its existing navigation event. Both controls share the
saved group view through `browser/developerViews.ts`.

A drop on the Developer page validates a local directory and asks for
confirmation before changing the group's project link. Cancelling leaves the
link and current view untouched. Group access is checked again after the dialog.
A drop anywhere inside the terminal bypasses project linking and inserts safely
quoted filesystem paths into the selected terminal. It does not insert `cd`,
press Enter, open a new terminal, or execute the dropped path. Control characters
in filenames are rejected; terminal readiness and the selected tab are respected.

## Developer terminal restoration

The existing main-process `ProjectTerminals` store remembers each group's tabs,
names, selection, visibility, size, output and working directories in the private
`developer-terminals.json` file. Restoring a tab starts a fresh shell without
replaying previously executed commands.

Duplicate tab in the terminal tab or surface context menu creates a fresh shell
beside its source and selects it. It reuses the remembered project directory,
checks that the directory still resolves inside the linked project, and retains
the eight-terminal limit. Output, commands and running processes are not copied.

On macOS and Linux, shell directory changes are read from the owning process,
not from terminal text. Submitted input triggers a check; output checks wait for
a quiet interval. Checks coalesce and run at most once per second per shell;
macOS uses a PID-scoped lsof call with a 500 ms deadline. Saved commands do not
probe continuously while producing output. Late results are ignored after exit,
restart, removal, access changes or project replacement. Directories must resolve
inside the linked project, including through symlinks. If a restored subdirectory
was deleted, the tab opens at the project root. Windows retains the directory
chosen when creating a terminal. No live shell processes or commands are replayed
from disk.

## Shared panel docking

The workspace panel container supports independent left, right, top or bottom
placement for Chat, Notes, Activity, Tasks, Developer, Email and native panels.
All four areas can be open at the same time. Panel options uses the page’s dock
context, with `usePanelDock` as the legacy default; placement and each horizontal
area’s height are saved locally. Changing a page’s placement
moves its stable column portal container and keeps every existing
`SidebarPanelHost` portal and native provider mounted. The
existing `SidebarResizeHandle` supports horizontal and vertical movement. The
viewport and native-panel bounds observers remain the only layout reporters.

Page Developer Tools registers as a native feature provider when Dock in panel is
selected. The existing registry owns its picker, resize bounds, suspension,
retention and pop-out behavior. Its Manage control opens the native DevTools dock
menu. Closing the inspected tab removes its provider.

## Sidebar resizing

Manual resizing keeps native webpages live. `SidebarResizeHandle` updates the
workspace CSS dimension once per animation frame through `liveResize` and commits
the saved width on release or cancellation. Keyboard sizing still commits directly.
Handles show one short grip: quiet on hover, firmer while dragging and accent-coloured
for keyboard focus. Never fill the handle's strip, and a mouse drag takes no focus.
The viewport observer sends `geometryOnly` layouts with no app metadata; the main
process accepts bounds only for the owning window's existing visible tabs and checks
current group access. It updates native bounds without reconfiguring tabs or
publishing tab state. Dialogs and overlapping portals retain snapshot suspension.

Run `.erb/scripts/sidebar-resize-smoke.cjs` with Electron from `apps/browser` for
the native view fixture. It checks intermediate bounds and final viewport agreement
with synthetic pointer events; it does not simulate physical OS pointer routing.

Native panel slots follow position-only ancestor motion while it is active,
including intermediate frames, and stop tracking on completion or after 1.5 seconds
if an end event is lost. Unchanged rounded bounds and visibility do not cause native
view updates. Terminal sizing reuses the shared live resize handle; inspector sizing
uses its live callback for native geometry and publishes tab state only on commit.
Screenshot-area dragging batches image measurements and selection changes to a frame
and flushes the final pointer position before saving the crop.

## Space and group switching

Active-space and remembered-tab changes notify this window synchronously. They
do not broadcast shared metadata events or scan saved tabs. Shared edits still
use the existing space update and workspace persistence paths. Keep unaffected
space objects stable, and resolve the destination remembered tab on the first
render so native layout never briefly selects a neighboring tab in the old space.
Clicked spaces move 12 px over 120 ms; deliberate swipes keep their full-width
transition and reduced-motion behavior.

Native tab-state publication deduplicates identical payloads per renderer. Clear
that cache on renderer reload, tab removal and group-lock changes; new windows
receive their own first state. Native page visibility and bounds only update
when changed. This retains existing pages and does not bypass ownership checks.

After building the renderer, run `node .erb/scripts/run-browser-ui-smoke.cjs
--space-switching-only` from `apps/browser` for 40 consecutive UI-driven space
and group clicks against real WebContentsViews. The disposable local fixture
checks remembered tabs, retained page identities and intermediate native focus,
and writes latency samples and a screenshot. Its 10 ms observation interval and
warmed local pages do not establish performance for cold or remote pages.

The `--switching-stress-only` fixture covers 810 saved tabs in 10 spaces and
210 groups, delayed cold responses, three pages with 8,000 DOM cards and
recurring 15 ms JavaScript tasks, retained form drafts, and MDN, Wikipedia and
GitHub cold loads. It reports selected UI frame latency separately from native
view visibility, records renderer long tasks/frame gaps and writes a Chromium
CPU profile. Public-site failures are reported separately from local correctness
checks. Small-sample percentiles and profiler overhead are not whole-app latency
guarantees; inspect outliers and repeat with one benchmark process at a time.


## Popup presentation over native surfaces

The shared overlay observer marks intersecting popup content pending until the
owning native page and/or docked panel acknowledge the current suspension token.
Keep content mounted for Radix positioning, autofocus and dismissal; pending
content has zero opacity and no pointer interaction. Overlapping content skips
its opening animation, so it appears together after native views yield. Popups
outside native surfaces keep their normal presentation.

Popup capture and replacement-image presentation each have an 80 ms deadline;
a stalled capture yields without a snapshot. The page and panel prepare in
parallel. Dismissal invalidates pending tokens, and late captures cannot hide a
restored view or reveal an old popup. Other snapshot consumers keep their existing wait and capture fallback; native
page suspension is bounded even when a dialog requests it before mounting.

Run `.erb/scripts/popup-overlay-smoke.cjs` with Electron from `apps/browser` for
a disposable native-page fixture using the actual Browser options and GroupPicker
components. It checks delayed intermediate frames, cancellation, autofocus,
action selection and retained page state. Synthetic input and a local page do
not establish installed-app or remote-page latency.


Default item-aligned Select menus participate directly in overlap detection,
including when they have no Radix popper wrapper. Custom renderer popups opt in
with `data-native-overlay-content` and reuse the same readiness and suspension
path; assistant composer suggestions use this marker. Pending popup descendants
cannot receive pointer input.

Docked right/bottom page inspectors contribute their own snapshot frame at their
actual bounds. Inspector frames retain their owning tab ID and access checks, and
are keyed by surface so the page is never stretched over the inspector. Detached
inspectors and panels retain their separate-window lifecycle.

Compact folder-style tab groups render one icon stack and open the shared anchored
tab preview. They never render inline tab lists or change the saved expanded state;
returning to the full sidebar restores that state.


Compact collections use the shared anchored preview, including empty collections.
The rail shows one collection icon and active highlight, never nested groups or
inline creation controls. Click and ArrowRight/ArrowDown open its popup without
changing persisted collapse state. Popups provide New group and Manage collection
through the existing creation and settings handlers. Empty collections reuse
EmptyState and expose one creation action. A single Add menu in the compact rail
uses existing tab, group and collection actions; full-sidebar controls are retained.

The hidden sidebar reserves an 8px visual frame. Keep its renderer trigger at that
width; observe `before-mouse-event` on visible website and docked inspector views
to extend hover access to the first 16px of the window. Do not cancel page mouse
events or add a transparent native shield. Coalesce enter/leave notifications,
ignore drags and suspended views, and unsubscribe when the native view is destroyed.

## Independent sidebar page columns

`useSidebarPages` owns opening order and active-page focus. Session storage keeps
window-local ordering across renderer reloads; a local layout preference restores
the last saved IDs and focus in a new app session. Widths and individual docks
restore separately. Only available registered providers contribute native columns;
unavailable saved providers reserve no empty space. The old single-page layout
migrates on first use. Toolbar toggles and shared header Close controls remove only
their own page. Every request to open an existing page reveals its column, including when the
active page has been scrolled out, without reordering it.
`SidebarPageColumns` keeps the existing keyed hosts mounted, including closed
pages, so drafts, AI streams and terminal content retain their identity. Do not
render a second AISidebar or duplicate feature state for each column.

Right columns keep independent saved widths; their total area is bounded to
leave room for the website. Fit each displayed column to its available area without
overwriting the saved preference. Column hosts own committed widths; do not spread
page width variables onto the workspace, where they override fitted sizes. The
shared outer area handle clears its temporary page width after committing, including
zero-distance and cancelled drags. Side columns always fit their area:
`fittedSidebarPageWidths` shrinks them together, without changing saved widths,
and only a window too small for every 240px minimum scrolls. Use the same function
for the area and its columns, and pass the area's maximum rather than its live
measured width. Bottom
and top columns fill the center area’s full width, with the last column absorbing
remaining space. Left and right areas span the workspace body’s height. Opposite
side docks share the available width budget; opposite row docks share the height
budget so the webpage retains usable space. Top and bottom heights save
independently, preserving the existing bottom-height preference. They fit smaller rows down to the shared 240px minimum before scrolling.
Dividers redistribute the two neighboring widths, with animation-frame live CSS
updates and preference commits only on release. An outer side handle sizes the
whole dock: the panel nearest the website moves first, then pushes its neighbours
(`resizedSidebarPageWidths`). It stops where the website reaches its minimum.
Top/bottom edge handles control their own row height.
A docked header captures the primary pointer. Movement of at least 6 CSS pixels
activates the drag. For panels that support Open in window, releasing outside
the browser or in the central half of the website on both axes floats the panel.
The latter also works in full screen. The preview follows the pointer once per
animation frame. Release resolves the final coordinates directly. The existing
Open in window action moves the retained content into a window at the release
point, constrained to the nearest display’s work area.
Elsewhere, `panelDropSlot` chooses the nearest website edge or the nearer half
of another panel. `PanelDropLayer` shows a bar between panels or a frame on
an empty side and nothing where the panel would stay put. Columns then follow the saved order within each side, moving only the
ones out of place so scrolling is kept.
`useSidebarPageDocks` stores each page’s placement independently. Each shared
Panel options menu uses its column’s context, leaving other pages in place. All four
areas maintain opening order and their existing content identities. The selected column remains
visible when the area resizes. Native content rectangles are intersected with the
scrolling area before the existing registry receives them; fully scrolled-out
native content is hidden. Column-order changes update geometry without an
intermediate null layout. Dock/undock callbacks open or close their own page and
never replace other columns. The shared AssistantPageHeader supplies each built-in
page's close action. Mixed docking on all four sides reuses the same hosts and order.

One Panel options button combines dock position, Open in window / Dock panel
back, layout mode and arrangement. Close stays separate. The options button also
supports Alt+Left/Right movement. The entire docked header, including its title
and empty space, supports dragging. Buttons, pickers and inputs keep their
ordinary interactions. Left, right, top and bottom docking hints appear only during a drag,
including when that dock is empty. Dropping on another panel reorders it and
adopts that panel’s dock; dropping on an edge hint changes only the dragged
panel’s dock. Escape, loss of pointer capture, window blur or closing the source clears the
hints without changing preferences. Hosts and native documents stay retained while the
overlaid drop surface temporarily hides native content.

All floating panels use one 36px title bar. Both hosts share the window
options in `panelWindowBounds.ts`. Drag the title or empty space to move
the independent window. Drag the six-dot grip onto the original browser to
dock, or activate Dock panel back to restore the previous location.
Returning panels use the same edge and insertion previews. Release over the
floating window or outside the owner leaves the panel floating. Portal panels
capture pointer events in their current window and use the owner’s coordinates
for placement. Native panels forward only the trusted shell header’s drag to
the owner. The registry checks the panel and window IDs before moving the
existing view. The extension document has no access to the drag channel.

Clicking Panel options constructs the native
menu on demand, including movement, Balance panel widths and Reset panel layout. Reset restores standard ordering, widths,
right docking and standard top/bottom heights while preserving open content.

The same header menu includes Panel layout with Single panel and Multiple panels.
Multiple panels is the default. Single panel shows the most recently opened page;
opening another page replaces its content within the same saved dock, width and
height while keeping other hosts and
their drafts, streams, terminal sessions and native registrations retained.
`useSidebarLayout` supplies the common Single panel frame to the workspace,
headers, drag targets and resize handles. Its first use adopts the active page’s
settings; subsequent switches and restarts reuse the saved single-panel frame.
Moving or resizing in Single panel mode leaves individual preferences intact.
Returning to Multiple panels restores open pages in their saved order, widths
and docks.
The mode is saved with the existing sidebar layout, and Reset panel layout restores
Multiple panels. Hidden pages can be reopened from their toolbar buttons.

The main registry creates independent lanes using its existing native lifecycle
for each activated logical panel. Tab-specific documents of the same extension
follow its existing provider selection; unrelated extensions and hook outputs
remain open together. Explicit close, dock, pop-out, content replacement
and geometry affect only that provider. Closed views remain cached for reopening;
provider removal and unloading dispose them. Profile and availability checks remain
in the shared registry and extension adapter.

Run `.erb/scripts/sidebar-native-pages-smoke.cjs` with Electron from `apps/browser`
for concurrent real native extension/hook views, retained drafts after close/reopen,
independent pop-out/dock, overlay suspension and cleanup. It uses disposable local
providers and does not establish compatibility with every extension.

Run `.erb/scripts/sidebar-pages-smoke.cjs` with Electron from `apps/browser` for
actual Developer, Email and Chat columns against a live local native web page.
It checks order, independent close/reopen, retained input, narrow-window scrolling,
independent placement, full-width bottom rows, divider dragging in both dock
areas, repeated reveal requests and complete layout restoration in a fresh window
session. Its fixture has no signed-in accounts and does not verify
remote email or AI operations.

## Responsive panel headers

Empty frame margins and floating title bars are native window drag regions. Docked panel headers and floating grips use pointer capture for panel placement. Header
controls, content surfaces and popup overlays remain excluded. HorizontalTabList
keeps one viewport-wide exclusion for scrolling controls, then restores only
visible empty rectangles through tabStripDragRegions. Reuse its animation-frame
measurement for resize and scroll updates; individual offscreen tab exclusions
can otherwise disable dragging in neighboring headers.

The shared header keeps Panel options and Close outside the flexible picker and
action area. In floating windows, the system owns Close and the header shows
the grip and Dock panel back instead. Allow 82px for the macOS traffic lights
and reserve the caption overlay on Windows and Linux. The minimum built-in
window width is 320px on macOS and 400px with the wider caption controls.
Docked feature panels supply `closeAction` to reuse the shared Close slot.
Picker labels share the remaining width with zero flex basis and truncate before
reaching the controls; compact headers reduce their minimum width. Header overflow
continues to retain popup anchors and route secondary actions through the same menu.

AssistantPageHeader measures its own controls with resize and mutation
observers bound to the current panel document. Secondary page buttons collapse
into Panel options when controls overlap or the row overflows, and return
when it widens. Dock position and window actions always
live in that menu. Keep titles, placement controls and picker or popup anchors
in the header. Data-header-essential marks any
feature-specific control that must remain visible. Overflow controls stay mounted;
Panel options builds native menu metadata only on click and dispatches the existing action
or select change. Recheck disabled state, connection and header visibility after
selection so stale menu choices cannot operate on closed pages.

Run `node .erb/scripts/background-electron.cjs sidebar-pages-smoke.cjs --titlebars-only`
from `apps/browser` to exercise the built-in windows in both themes.

The sidebar page Electron fixture checks narrow Chat and Activity headers, button
bounds and independent docking from Panel options. It uses local disposable data.


## Left-space HTML widgets

Space decoration HTML reuses `HookPanelContent`, `validateHookPanel`, `hookHTMLPresentation` and the shared native `clipSidebarPanelBounds` primitive. Its owning visual registry and existing source authorization govern lifetime; it does not create a second workspace, group model or saved settings path. Interactive space widgets use `HookDecorationView` in their owner's content view, while passive visual decorations remain mouse-transparent child windows. The widget receives only local scene APIs; panel app actions, remote-image access and navigation are not exposed. Browser-owned restoration controls stay outside its viewport. See `hook-appearance.md` for the public API and fixture.

## Undocked panels free their column

Undocking app panels removes only their page from the docked layout through
`SidebarPanelHost.onUndock`. The stable portal container, drafts and active work
remain in the floating window. No Show window/Dock back placeholder occupies the
sidebar. Opening a floating app panel focuses its window; Dock back reopens its
column with its saved width and dock side, beside any other open pages. Closing
the floating window closes that panel instead of briefly reopening its column.

Native extension and hook panels use independent top-level windows so the
browser can move in front of them. The registry keeps the original workspace,
view and lane, and closes the window on profile change or workspace shutdown.
The script-free shell and native view share `PANEL_HEADER_HEIGHT`. Only the
grip starts a docking gesture. The rest of the bar supports system window
dragging and the dock control has its own hit target.
Their state closes only the corresponding renderer column; a floating-to-docked
transition reopens it. Reopening an already-floating panel focuses its window.
Explicit Dock back restores its column, while closing its window hides the panel.

## Developer Git and project links

The existing Developer project rail owns Pages, Files, Git, and Pull requests selection.
Links opens the main-process project's cached named-link catalog.
The Links menu includes existing `kudium.workspace.json` and referenced project
knowledge files, followed by the root repository and other repositories already
found by shared Git discovery. File links use `DeveloperFiles`' existing preview
and editor request; custom knowledge paths are supported. Discovered repositories
are labeled with their relative folder paths, and selected remotes are revalidated
before opening. Missing files and unsafe paths are omitted. Opening the menu
starts no scan, metadata request or network call. Git catalog events refresh only
the affected active project's links. Long labels truncate with full tooltips;
many repositories use the existing Radix menu scroll area.

Git reuses
the same linked-folder authorization and retained panel rather than adding a
second repository or picker. See [Developer Git changes](specs/developer-git.md)
for staging, diffs, commit/push behavior, limits, and verification.
Pull requests keeps its list mounted when a PR detail view opens. Description,
review state and checks load asynchronously, with failed GitHub Actions logs
requested only after selecting a failed check. Back restores the list and search;
hosted PR/check links reuse the source group's normal tab creation and save path.
# Developer tool navigation

Developer's project actions are rendered once into the panel's vertical tool
rail using a React portal. Keep the shared group picker in `AssistantPageHeader`.
The rail changes the existing saved Developer view; it does not create another
workspace, file store, terminal or Git controller. Settings-only project cards
retain their inline controls. Git Jump to Source passes a selection request to
`DeveloperFiles`, which reuses its preview, draft and editor paths.

The Terminal rail button opens the built-in terminal immediately. Project options
owns Open system terminal; opening that menu performs no process or filesystem
work. New-group forms prefix generated AI aliases with the selected collection
name, separated by a hyphen. Editing an existing or explicitly entered alias does
not regenerate it when the group/collection name changes.

Developer Files reuses `SidebarResizeHandle` for its directory/editor split.
The separator saves the editor proportion on release and supports arrow keys,
Shift for larger steps, and Enter or double-click to reset. Widths above 580px
show adjacent panes; narrower panels stack the directory above the editor.
Both panes stay mounted during resizing, preserving tree selection and unsaved
editor text. Layout observation and live drag updates are coalesced to animation
frames. Preview-only Git editors retain their full-width layout.
Run `.erb/scripts/developer-files-resize-smoke.cjs` with Electron from
`apps/browser` for a disposable production-component check of both orientations,
keyboard resizing, reset, saved proportions and retained editor/tree state.

## Chat activity drawer

Chat's Activity log button toggles a compact drawer below the composer. It uses
`SidebarResizeHandle`, saves its height, and reserves at least 40% of the page for
Chat. Hiding it preserves the conversation and draft. The drawer subscribes only
while open, merges its initial snapshot with live events, and ignores stale
responses after closing. Internal and external actions share the main-process
execution boundary, including nested tools, approval answers and scope tools.

Diagnostics retain the latest 500 entries in memory for this browser window;
restarting starts a new log. The list renders the latest 100 matching entries.
Copy log includes all matching retained entries as JSON lines. Filters select
Internal, External or Errors. Entries include the agent, conversation/group/tab
IDs, timestamp, tool and execution outcome/duration. Upload filenames and download
IDs, filenames and progress are allowlisted. Tool completion means the tool
returned, it does not mean an asynchronous download finished. Use get_download
activity's transfer state to verify download completion. Raw arguments, results,
page/file contents, credentials and full local file paths are excluded by default.
The Activity toolbar's Debug capture control explicitly enables redacted inputs
for this window, held only in memory. Expand a row's Captured inputs to inspect
them; Copy log includes the redacted captures. Turning capture off removes them
from every retained row, and Clear log removes both metadata and captures.
Free-text values, credentials and file data are withheld. Evaluate script
structure is captured with literals and comments removed; invalid or oversized
source is withheld rather than logged raw. Arguments are bounded to 8 KiB,
scripts to 32 KiB, with the same 500-entry retention limit. Review before copying.
The AI-readable activity tool and the existing run audit retain metadata only.
Evaluate intent, frame ID and the original source hash are recorded independently
of debug capture. Existing
run-audit export remains available separately in External AI settings.

Internal chat requests and each response round are also logged, with the model,
duration and requested tool names/count. A response with no tool calls is labeled
explicitly; it is not evidence of an action. Streaming text and raw user prompts
remain excluded. Catalog discovery and working-memory tool calls use the same
metadata-only log. Inference errors and cancellation update their running entry.

Activity entries show a muted group and tab subtitle captured from in-scope cached
metadata when the action starts. Names remain available after a rename or close;
global tools are not attributed to the focused tab. No page probe runs to render a row.

Clear log removes all retained diagnostic entries for this window, regardless of
the active filter. It keeps chat history and running AI tasks intact. Monotonic IDs
and a clear boundary prevent delayed snapshots and old completions from restoring
cleared entries; new activity continues live.

Git operation errors stay visible until dismissed or another explicit action starts;
background status refreshes cannot clear them. A failed push after a saved commit
keeps the commit receipt and allows Push to retry without creating another commit.
Git commit and push have no wall timeout. Their footer shows the live phase with
an X Stop control on the right. Stop cancels the owned Git process and hooks,
preserves staged changes or any commit already saved, and permits a Push retry.
The commit splitter retains the draft and diff while resizing from a compact
88px section up to 90% of the available height. Its header and footer use
22px and 24px controls; amend guidance remains scrollable at small sizes.
Local reads retain a 30-second limit. Finder-launched processes include common
developer-tool paths without loading shell profiles or bypassing repository hooks.


## Working-page controls

Working-page indicators and background activity updates must preserve the user's
page and keyboard focus. Closing an activity popover never requests focus:
prevent Radix's default restoration and do not explicitly focus its trigger,
including on keyboard dismissal and in floating panel documents. Selecting a working page is
an explicit user action; updating or finishing activity never selects it.

The Chat toolbar hover card and composer badge share `AIWorkingTabsBadge` and
one workspace-owned Stop callback. Each row exposes Stop on hover or keyboard
focus, with a persistent touch target. Stop uses the displayed controller IDs
and current ownership rather than the selected chat or focused tab, so stale
rows cannot stop a different agent. It aborts that controller's browser action,
dismisses owned dialogs and settles pointer/debugger cleanup before releasing
its pages. External sessions remain paused until the user chooses Resume in
External AI or confirms `resume_control`; other controllers continue working.
This controls browser access, not the separate external model process.

External request completion and failure share an idle cleanup callback for
claims and activity views. Pending website dialogs retain ownership until
handled or stopped. A disconnected request cannot claim pages or clear a
replacement session's ownership when its delayed work finishes. Terminal
activity events also remove the matching renderer entry as a fallback.

## Installation scope and extension account state

Installation defaults to **All groups**, which shares the extension's account,
settings and native unlock session across approved groups. **This group** keeps
extension data in that login profile. Website cookies and browsing storage remain
separate in both modes. Shared storage uses the installed extension's identity and
the existing catalog's access policy; disabling or excluding a profile prevents it
from reading or receiving shared changes. Native content-script storage mirrors
retain Chrome's access-level checks, and managed policy storage is separate.

The native adapter supplies `runtime.getContexts` for its registered panel and
popup documents, extension tabs and running workers. It validates filters, keeps
context IDs stable within a document, rotates them on navigation, and removes
closed documents. Offscreen storage helpers are not user extension contexts and
are omitted. This prevents providers from relying on Chromium's incomplete
classification of embedded Kudium views.


## Additional Chromium adapters

Downloads use the existing download model, history, actions and publication events.
`download`, `search`, pause/resume/cancel, open/show, erase, removeFile and getFileIcon
route into that model with profile isolation. Open requires `downloads.open`.
Only relative filenames inside the configured download folder are accepted, with
symlink checks and uniquified names. Erase removes history, never the file.
The Chrome shelf and dangerous-download approval APIs reject explicitly because
Kudium does not provide those underlying services. Filename determination events
are not implemented; callers can supply a filename in download options.
Run `.erb/scripts/extension-downloads-smoke.cjs` with Electron for native MV3,
worker, event, nested-path, completion and cross-profile checks.

Ordinary extension events implement hasListener/hasListeners and idempotent
registration/removal. Declarative rule engines are separate APIs and are not
represented by inert methods on every event. Top sites come from actual browsing
history in the extension's profile and are ranked by visits and recency.

`storage.sync` is distinct from `local`, including in shared extension hosts,
and survives restarts. Its native Chromium storage area is mirrored across
eligible groups. This does not provide cross-device sync: Kudium does not have a
Chrome account sync service, and extension storage is not uploaded with browser
preferences or vault data. Syncing extension data across computers remains a
separate encrypted account integration.

The privacy adapter applies webRTCIPHandlingPolicy to existing and newly configured
pages, persists extension ownership and restores the user's setting when control
is cleared. Network prediction and hyperlink auditing reject unsupported operations
instead of silently reporting successful changes. The current runtime does not
expose equivalent per-session controls.

`browser/chromiumAutofillBridge.ts` provides an MV3 runtime transport for the same
isolated Autofill UI, matching and ranking code. A future extension must supply
its privileged vault backend and validate runtime sender/frame/site access before
returning data. Chrome does not expose its built-in password database to extensions.
This transport is not a published Chromium extension or a replacement vault.

Autofill display lists share `deduplicateAutofill`, applied after eligibility and
ranking and before list limits. Complete fill data gets a keyed identity in the
main process, including protected values and field mappings but excluding source
scope, ID and title. Identical copies show once, retaining the highest ranked
source (current group first among identical website matches). Different data is
kept, and stored records and selection authorization remain unchanged. The panel
uses opaque summary identities, including effective group overrides. Legacy
metadata gains identities on normal authenticated unlock; missing identities
are never guessed from public fields or masked passwords.

Input pickers must remain at least 4px outside their target input. The shared
placement helper chooses an available side and limits scrollable height before
allowing overlap; if no usable region exists, no popup is shown. Remembered and
dragged positions use the same constraint. While a field picker is visible, one
animation-frame guard checks the target and actual panel bounds, repositions on
layout/transform changes, and dismisses unsafe placement. It does no IPC or value
loading. Close/disposal cancels the guard; viewport scrolling/resizing also closes
the field picker, including visual-viewport changes from zoom or keyboards.

## Engine project context in Chat

Every chat engine uses `AIEngineProjectNotice` and `developerProjectStore` for a
small folder breadcrumb just above the composer. Keep it to one muted text
line, without a badge, card or a row inside the typing area. Show the linked
folder or **Link folder** for every engine and while replying to AI questions. Clicking it opens
the existing scope dropdown, whose compact header owns link/change actions.
Use the existing scope GroupPicker for All groups, then the existing Developer
folder picker. The action must remain available when no group is selected.
Project status uses the shared store’s event subscription, not polling or a
separate link model. Retain the draft and existing panel while linking. Ignore
stale picker results after the source changes. Send requires an available linked
folder for OpenCode and T3; Direct API can send without a linked folder. Replies
to provider questions retain their existing behavior.


## Full-height native hook backgrounds

Hook panel documents keep the root at least the viewport height and the body at
least 100dvh (with a 100vh fallback). Appearance backgrounds applied to the body
must cover empty space beneath short content, while long content scrolls naturally.
Do not stretch the content itself to fill the panel. Verify docked-size and tall
window layouts with `.erb/scripts/hook-panel-height-smoke.cjs`; set
KUDIUM_HOOK_PANEL_HEIGHT_EVIDENCE to retain light/dark captures at 760/360px.

## Pinned panel pages

Pin available pages with the quiet Pin control in the existing Active picker.
In Single panel mode, `SidebarPageTabs` combines the open pages and saved pins
in one horizontal strip above the active header. Keep the strip mounted in the
shared dock. Switch open pages on primary mouse press and leave hidden columns
attached in place. Touch and keyboard activation use the normal button path.
Use the open page list for
built-in and independent native pages. Devices, Autofill, Recent tabs and
page hooks share one host and report their selection through the existing picker.
Pinned tabs appear first and only once. Close removes the open page and keeps
its pin. Right-click a tab to pin or unpin it. Multiple panels and floating
feature windows keep their own pin strip beneath the picker.

Tabs sit in one compact segmented strip, with a subtle selected surface,
full-title tooltips and long labels truncated only above 220px. Newly pinned pages appear first and scroll into view. The 24 px single-panel tabs reserve a fixed 20 px action slot. The active tab keeps its Close control visible. Other tabs reveal Close or Unpin on hover or keyboard focus. Labels and controls stay in place throughout.
Group targeting stays in that header. Left/Right, Home and End move
between tabs, with visible keyboard focus. Right-click or Shift+F10 offers Unpin
and Move left/right through the shared lazy native menu. No work runs when a
menu opens. Pinning does not activate a panel or load its values.

Stable catalog keys and order are saved in `kudium-sidebar-panel-pins`, shared
across retained and floating hosts. Unavailable page-owned panels are omitted
from the strip without erasing their pins. Selection uses the existing panel
path, including independent extension columns. Autofill and Recent tabs retain
React content while hidden and pause subscriptions; native views remain retained.
Extension columns expose both Autofill and Recent tabs in the same picker and
pinned strip. Selecting either reveals the retained shared Panels area; a Recent
tabs request replaces Autofill there without detaching the extension's view.
Run `node .erb/scripts/run-browser-ui-smoke.cjs --recent-panel-native-only` for
the full production workspace check, including extension picker pinning and
restoring Recent tabs after Autofill in normal/narrow light/dark layouts.
Run `.erb/scripts/pinned-panel-tabs-smoke.cjs` with Electron for production-style
light/dark and narrow-layout review, setting `KUDIUM_PANEL_PINS_EVIDENCE` to retain
screenshots. Full extension startup and live providers require separate testing.

## Popups inside a panel

Use `PanelPopoverContent` and its siblings: they portal into the panel's
`.ai-overlay-layer`, which covers the whole panel including its side padding, and
keep 12px from its edges. Panels are transformed, so `position: fixed` with
window coordinates lands in the wrong place. To open a popup beside something
React does not render, such as a control inside the note editor, pass
`Popover.Anchor` a `virtualRef` that measures the live element. Review popups in
the real panel markup with the panel starting mid-window
(`.erb/scripts/notes-document-review.cjs`).
