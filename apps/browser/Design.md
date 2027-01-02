# Preferences design

All UI work must be intentionally re-reviewed in rendered production styles.
Low-effort design is unacceptable. Prefer Apple-inspired restraint: clear hierarchy,
quiet secondary controls, consistent spacing and progressive disclosure. Remove
visual overload and competing primary actions before reporting completion.

## Sharing collections with AI

Use Copy for AI consistently in tab, group, collection, address-bar and page
menus. Keep regular page-URL copy actions distinct and preserve lazy menus.
Successful copies use the shared native Copied for AI toast and its three-second
countdown ring. Repeated copies replace that toast. Show no success feedback
until the clipboard write completes, and do not repeat it inside collection rows.

Keep Copy for AI directly accessible in the lazy collection context menu. Copy
only the stable collection and workspace identity. A connected AI resolves the
link through the existing Group context policy and reads current member groups
and tabs on demand. Never add a second picker, duplicate approval system or
automatic page-content export. Preserve locked-group and private-window rules.
Moved and archived tabs leave the scope immediately; a missing collection must
never fall back to All groups. Empty collections have no shareable tab scope.

Show the selected collection in the existing AI scope and external-session
pickers, using the familiar collection icon. Limit long option titles to two
lines and retain their full accessible name and tooltip. Keep secondary aliases
on one line. Verify production renders in light/dark at normal/narrow widths,
including keyboard focus, copy errors and disabled empty collections, with
`.erb/scripts/run-browser-ui-smoke.cjs --collection-ai-only`. Verify the real
MCP transport and built-in chat with `collection-ai-scope-smoke.cjs`; its native
review responses and AI provider are simulated with disposable data.

## Panel frames and notices

Pages, splits, sidebar panels, notices and Find are equal panels on one canvas:
`--panel-radius`, `--panel-gap`, `--panel-header-height` and `--panel-edge`.
Separate them with the gap, not lines. Put messages above a page in
`BrowserNotice`: one short sentence and at most one action besides dismiss.
Read [docs/specs/panel-frames.md](docs/specs/panel-frames.md) before changing them.

## List rows and hover actions

Space search filters group names, aliases and collection names inline by default.
Keep the existing group rows and collection hierarchy, retain the field and query after blur,
and never reopen a suggestions popup on focus, typing or window activation.
Arrow Down explicitly opens tab and group navigation suggestions; Tab completes
a group only while those suggestions are open. Escape dismisses suggestions first.
A Groups | Tabs switch with a result count sits directly below the open field, above
Favorites. Tabs lists every open tab of the space inline, page-name matches first,
without a popup: Arrow Down enters the list, Enter opens the marked first match.
The choice is remembered. Draw 60 rows at a time and keep unchanged rows memoized.
Hide the switch while one group is selected. With no
matching groups, offer **Search tabs instead**.
Use one quiet heading surface and a transparent input with a short Filter groups
placeholder. Preserve header geometry, keyboard focus and the native drag handle.

The space name, its menu and search share one row (`SpaceHeading`). It sits beside the
window buttons, portalled into `.space-title-slot`, with the sidebar button at its
right edge. When the address bar is in the sidebar its buttons use that row, so the
heading stays above the groups. When the sidebar is hidden its button returns to the
tab row. The name opens one lazy native menu: other spaces first, then space actions,
including New Tab and Create Group. Search opens in place and its suggestions span the
sidebar. Space headers and unused window chrome are native drag surfaces: keep at least
16px of empty row draggable. In narrow sidebars hide Focus, then the name's chevron, so
the name stays
readable. Exclude each sidebar content viewport once and clear descendant region
metadata: Electron does not
clip scrolled descendant exclusions, which can otherwise block an unrelated
header. Exempt nested space headers and their descendants from that reset so
Favorites layout wrappers cannot override search controls or header dragging.
Preserve draggable blank header space outside the search and actions. Preserve DOM group
drag/drop targets. Run `node .erb/scripts/run-window-drag-region-smoke.cjs`
and use `--os-mouse` on macOS to verify actual window movement after scrolling.

Favorite-item thumbnail and group previews for icon tiles open beside the sidebar,
level with the tile (`favoriteTilePreviewPlacement`), never below it: a popup under a
tile covers neighbouring favorites and the group list the pointer is moving toward,
and swallows those clicks. Use the opposite sidebar edge when the window side lacks
room, and fall back below the tile only when neither side fits. In the vertical
Favorites list, open beside the row toward the current-space column, using shared
popup collision handling and falling back below when there is insufficient room.
Regular sidebar previews retain side placement. Favorite name tooltips are labels
only: not hoverable and click-through (`.favorite-tooltip`).

Tab tooltips and hover previews say where a tab belongs: the tab name first, then a
secondary line with its group name and the group's AI alias (`Atlas Studio ·
@atlas-studio`). Build this with `tabTooltip`/`tabGroupLabel` everywhere (sidebar
tabs, horizontal tabs, favorite tiles and thumbnail previews) instead of formatting
it per component; locked favorites keep only “Locked group”.

Icon tiles share the column width, so their edges line up with the groups. A favorite
group draws up to four page icons in a two-by-two grid. Tiles that draw the same icon
get a small initial, or a number when initials match (`favoriteMarkers`); locked
favorites never do. List names start on one edge whatever icon the row draws.

Single-tab favorites are shortcuts to the existing tab, independent of group
favorites. Reuse the favorite tile, tab icon, native tab menu and saved workspace
model. Preserve tab identity, login session and collection/group membership.
Preferences → Appearance → Sidebar layout sets the browser default
`favoritesLayout` (Automatic, Icons, List or Group View). Favorites options,
the space heading and the footer space context menu offer the same lazy
Sidebar Layout submenu. Overrides are local to each space in
`kudium-space-layouts`. Use Preferences clears an override.
Group View reuses the existing collection tree on the left and the selected
group's nested tab rows on the right. Expanding a folder, browsing a group or
switching spaces keeps the current page or split visible. A remembered tab can
guide the sidebar without loading a page. Favorites and Quick Tabs are navigation
choices only. In Group View, both use the same inline heading search as the
browsed group. Keep the heading fixed while the results scroll. Quick tabs
use the shared collapsible link branches when nesting is enabled. Search shows
matching children without changing the saved expansion state. Opening a favorite tab keeps the Favorites list mounted. Show tab
in group reveals its parent group instead. Keep the full search and focus views and preserve the underlying
group display modes. Both the expanded Groups column and every Favorites list
honor each group’s Folder or Stack setting. In Favorites, folders expand inline
with the usual tab rows and keyboard controls. Stacks remain shortcuts.
Only icon tiles and the collapsed Groups rail force stacks. Sidebar stacks use the Favorites
grid with up to four distinct tab icons, a centered single icon and precedence
for custom group images or emoji. Below 336px of available space use an icon rail. Wider
layouts have a per-space collapse button. Check with
`node .erb/scripts/background-electron.cjs browser-ui-smoke.cjs --space-sidebar-only --group-view`.
Keep group numbers in the shared shortcut hint overlay so row labels retain
their full width. Reserve 0 for Favorites and 1 for Quick Tabs. Fill 2 through
9, then Shift plus letters in sidebar order after applying the space's explicit
assignments. Skip P, Q and T for existing commands. Center each hint on its
row, aligned to the trailing edge or centered in the icon rail. Filtering and
collapsing collections must keep these assignments stable.

Unread appears below Quick Tabs in every space layout while the space has
unread tabs. Automatic, Icons and List expand the collection inline. Group View
shows the same collection in its tab column. Option+U (Alt+U) opens it without
changing the layout, sidebar width or group slots. Verify with
`node .erb/scripts/background-electron.cjs browser-ui-smoke.cjs --space-sidebar-only --unread-layouts`.
The count tracks individual tabs. Group them under collapsible
headings in order of latest activity and search across collapsed sections.
A blue dot uses the tab icon's activity slot after AI finishes. Explicit
Mark as unread and Mark as read belong on tab menus only. The row checkmark
clears a reminder without opening or closing its tab. Mark all as read clears
the whole collection for this space, even during search.

The browser-preferences.json file and the reviewed
AI get_preferences/set_preferences tools use that same field. Import the legacy
renderer layout only when no file preference exists; retain search and tab identity.
Run `.erb/scripts/favorites-preferences-smoke.cjs` with Electron for the production
Appearance selector, shared config, live menu changes and pending/error recovery
at 1000px and 480px in light/dark. The native Favorites checks also exercise saved
layout, keyboard resizing, search retention and column/stacked layouts.
Automatic is the default: icons until both columns fit (400px available), then the
list, returning to icons below 380px so dragging the edge never flickers. A saved
`icons` from before Automatic existed was only the old default, so it becomes
`auto` once (`favoritesLayoutVersion`). When Automatic settles on
another layout for 600ms, the native toast says so with Undo, which saves the previous
layout as the fixed choice. Stay quiet for restarts, menu choices, hidden or compact
sidebars, drags that return, and an empty Favorites. Automatic never resizes the sidebar; choosing List explicitly still widens it. List reuses those same items with single-line titles,
placing Favorites beside the current space above a 400px available sidebar width
and stacking it above the current space at narrower widths. Keep a quiet resizable
divider, independent scroll areas, a fixed Favorites heading and saved layout/width.
In columns, both headings use the same 38px row, aligned top edges and label
typography. Scroll the favorite items beneath the transparent heading rather than
painting a second material block over the workspace background. Keyboard users can open
the area menu with Shift+F10 or the list heading options button, and resize with
the shared separator. Retain search inputs and drafts across layout changes.
Locked shortcuts show only Locked group. The entire Favorites column accepts tab
drops without moving their groups.
Favorites shares one saved order for groups and individual tabs. Drag an item
before or after another item, or use Alt with an arrow key on a focused favorite.
Keep the source's tab and login identity unchanged. Use a thin insertion line,
vertical in Icons and horizontal in List, without shifting rows or adding cards.
Canceling a drag leaves the saved order untouched; reloads and continuity sync
retain the order independently of the underlying tabs and groups.
In List, each unlocked favorite has a shared minus action on hover or keyboard
focus. Remove only its favorite flag, keeping its tabs, group and login session.
Overlay the action on the row without changing text width; mask the trailing
text on hover/focus. Keep one row background and restore focus to a neighboring
favorite after removal. Icons retains the existing context menu.
Individual favorites also show the same Show tab in group action as search
results, beside the minus button. Reuse the reveal path to expand and focus the
owning group without removing the shortcut. If the whole group is a favorite,
open its existing group preview. Keep both actions hidden on locked items.
While Favorites is the drag target, replace the new-group drop zone with
noninteractive Drop to add to Favorites feedback. Restore the new-group target
when the pointer leaves Favorites; feedback must never intercept the drop.
Verify production light/dark, wide/narrow, hover/focus, persistence, locks and blank-area drops with
`.erb/scripts/run-browser-ui-smoke.cjs --favorites-list-only`.
The tab menu adds or removes its shortcut directly; opening it must stay lazy.
Capture tab drops at the Favorites section before child group tiles handle them.
An empty Favorites area uses a temporary hint over the existing space heading,
preserving search content and header geometry. Tab drops favorite only the tab;
group drops keep their existing group behavior.
Group favorites and individual shortcuts have different targets; preserve direct
access to each selected tab when its group is also favorited. Copies
and newly opened pages do not inherit a shortcut. Locked tabs show only a lock
and use existing authentication. Hover previews follow the favorite layout, keyboard
focus remains visible, and active-tab locators stay hidden for Favorites.

This contract applies to tabs, nested tabs, groups, collections, search results,
recent tabs and working-page lists. Use the existing tab/group/collection pattern
before inventing a new row layout.

- The row owns its background and hover/selected state. Its primary button stays
  transparent during hover, pointer focus, keyboard focus and activation. Never
  create a second rounded surface inside the row. Check global focus rules too.
- Keep the title and secondary text at full row width. Position actions absolutely
  at the trailing edge, centered vertically. Do not reserve a flex column or add
  padding that shortens the label when adding an action. Fade text beneath the
  overlay while actions or working indicators are visible, without reflowing it.
- Reveal actions on row hover and `:focus-within`. Hidden actions use opacity zero
  and no pointer events but remain reachable by keyboard. Touch devices show the
  controls, and a pending action stays visible and disabled until it settles.
- Reuse `chrome-icon-button` and `workspace-row-action` for new standalone row
  actions. The latter shares the collection controls' 26px size, 4px corner radius,
  transparent gray material and 14px icon with 2.5 stroke weight. Sidebar-specific
  controls use the same shared style rule. Do not add a prominent filled button.
- A loading indicator and its Stop control occupy the same overlay position.
  Replace the indicator on hover/focus, keeping the row geometry unchanged.
- Keep the primary row action and secondary action as sibling buttons, never
  nested buttons. Give the action an accessible name and tooltip; stopping work
  must not also open the tab. Keep keyboard focus visible on the row or control.

Inspect production-component Electron renders at normal and narrow widths in
light and dark appearance, including long titles, default, hover, pointer focus,
keyboard focus and pending/disabled states. Compare label bounds before and after
hover and check the transparent primary button. Functional tests alone cannot
detect a nested focus background or a shortened label. See `AIWorkingTabsBadge`
and the shared row-action rules in `src/renderer/index.css` for the current pattern.

Task suggestions show Complete over the task icon and Snooze over the end of the title
on hover or keyboard focus, without moving the title. Snooze opens the same native
options as the card's context menu, built only when pressed.
The space Suggestions widget owns one native no-drag boundary on its visible
surface. Its layout-only native menu wrapper cannot provide that boundary.
Preserve this exclusion when resetting descendant drag metadata, and keep the
Complete overlay visible and disabled while a save is pending. Verify native
hover, mouse and keyboard completion, save-error recovery and narrow/light/dark
layouts with `.erb/scripts/suggestions-widget-interaction-smoke.cjs --os-mouse`.

The stable/beta release gate runs `node .erb/scripts/run-ai-working-tabs-layout-smoke.cjs`
from `apps/browser`. It checks production markup and CSS for full-width labels,
transparent pointer focus, hover/keyboard controls and disabled Stop behavior at
760/360px in light/dark. Set `KUDIUM_WORKING_PAGES_EVIDENCE` to a directory to save
screenshots for inspection. The fixture uses disposable data and a mocked Stop
callback; session cancellation is covered by the controller tests.

Expanded folder groups end their tab list with a quiet Add tab row. Reuse
`openGroupTab` so the destination is that group and the existing URL input gets
focus. Match tab-row height, inset and gap; keep the action inside the collapsed
container's inert boundary. Locked, compact and favorite groups do not show it.

Do not show the active-tab locator for Favorites, including other tabs in a
favorite group. Favorites has its own navigation outside the space list. Stop
tracking immediately when the active tab moves into Favorites.
Show active tab resolves the current tab model and switches to its owning space
before expanding the collection/group and centering the exact row. Retain the
reveal request through the destination's selection and tab-list refresh; cancel
it when the user chooses another tab or space. Preserve tab identity and URLs.
Run `browser-ui-smoke.cjs --active-tab-space-only` with Electron in a fresh profile;
`--narrow` and `--dark` cover the other production layouts.

When the active tab is outside the group-list viewport, show one compact
favicon-and-chevron pill at the hidden edge. Place the chevron beside the icon
in a compact 44px-wide, 26px-high control; its direction indicates above or below.
Keep its 16px icon container and
image/SVG content the same size with object-fit:contain; never let AppIcon's
shared 28px image crop inside it. Keep the pill borderless with a translucent neutral-black glass surface with light glyphs and blur,
including hover/pointer focus. Remove the
fallback letter icon's inner background/shadow so it has one clean surface.
Preserve keyboard focus indication. Reuse TabIcon and the search-result
reveal path to expand collections/groups/nested tabs, clear filtering and focus
the row. Reveal smoothly with vertical centering, respecting reduced-motion
preferences. Observe only the selected row and list, coalesce scroll/resize/expansion
updates to animation frames, and disconnect on selection/list changes. Hide it
for visible tabs, compact mode and inaccessible or other-space tabs.

## Space header and Favorites

- Opening space search uses the full header width and hides the other header
  controls. On Mac the drag strip is dropped while it is open.
- Favorites stacked above tab groups as a list end with one `--gray-a4` hairline
  with 8px on each side. Icons need no divider.
- Ctrl+Tab cards have no badges or borders: preview, page name, then group in
  `--gray-11`. One highlight marks the choice, for keyboard and pointer alike.
- A toast that reports an automatic layout change offers **Undo**.

## Sidebar folder hierarchy

Expanded sidebar lists use a 6px outer inset and 4px row inset. Reuse
`--sidebar-nesting-step` (8px) for collection contents and group tab lists, and
`--sidebar-tab-nesting-step` (12px) for parent/child tabs. Position the child guide
from the same tab nesting token so it follows changes to indentation. Group and
collection icons share an 18px identity column. Keep 34px rows, stronger folder titles and regular-weight
tab titles. Reuse `SidebarFolderLabel` for a quiet, always-visible disclosure
beside the title; truncate long names while preserving the disclosure slot.
Compact mode keeps its existing icon-only layout.

An expanded group or collection has one subtle rounded surface. Groups inside an
expanded collection remain transparent. Hover/focus belongs to the row; its
primary button stays transparent. Overlay actions at the trailing edge and fade
titles beneath them without changing label geometry. Apply title masks only to
text spans, never to the adjacent `.app-icon` favicon or emoji. Group and collection
fades use the shared action-size tokens and the controls actually present, and
remain off for rows without actions. Preserve native menus,
custom colors, locks, keyboard expansion and the shared Add tab path.

Run `env -u ELECTRON_RUN_AS_NODE npx electron .erb/scripts/sidebar-list-design-smoke.cjs`
from `apps/browser` after building the production renderer. The disposable desktop
fixture checks 300/240px sidebars in light/dark, collapsed/expanded folders,
collections, long titles, hover, pointer/keyboard focus, keyboard expansion,
selected items, scrolling and compact mode.

Hover backgrounds animate on the visible row surface, including group rows and
individual tabs, using the shared 200ms interaction curve. Tab close and nested
tab actions share the same opacity transition. Do not animate row geometry or
move focus while the pointer crosses tabs. A retained mouse focus does not paint
a second group/collection hover background; keyboard focus remains visible.
Preview lists reveal the initial selection and explicit keyboard navigation, but
never scroll to a row merely because the pointer enters it. Check clipped first
and last visible rows with
`env -u ELECTRON_RUN_AS_NODE npx electron .erb/scripts/sidebar-preview-pointer-smoke.cjs`.

Command+W unloads a top-level tab and closes a live nested tab. Preserve
unsaved-change cancellation before removing a child. Promote its direct children
to its parent without changing their Chromium openers. Command+Shift+T reopens
the closed tab under its original parent while that parent is available.

Nested tab headers own hover and keyboard focus across the title, Close, Add and
Collapse controls, while retaining one background on the tab row. Size the title
fade for every available control and keep favicons visible. Child hover must not
reveal the parent's actions. Touch devices expose the controls without hover.
Keep the shallow visual indentation and preserve the underlying opener hierarchy.
Verify nested collections, groups and tabs with
`env -u ELECTRON_RUN_AS_NODE npx electron .erb/scripts/sidebar-nested-design-smoke.cjs`.
The production fixture checks both widths and themes, parent controls, child
isolation, collapse, scroll-edge pointer movement and retained parent metadata.

Open containers use one soft fill so the selected tab is the strongest row. Every page on
screen is marked with `data-shown`; the focused page keeps the stronger fill. Folder
groups show their chevron on hover or focus, because the folder icon already shows open
or closed; collections and groups with custom icons keep it. Sidebar rows and the tab
strip use the same short names, with the full title in the tooltip. Keep Add tab at the
end of each open group. Check with `run-browser-ui-smoke.cjs --space-sidebar-only`.

## Quick tabs

Quick tabs are short-lived tabs for a search or a quick look. Each space shows one
quiet **Quick tabs** heading above its groups. The whole heading is one button that
opens a new quick tab; on hover or keyboard focus it highlights and shows + and,
when there are quick tabs, an icon-only Close all (broom) overlaid left of +.
Close all closes the space's quick tabs at once and keeps their login. Empty, the
section is that single row, and an empty space's Get started sits close under it,
aligned with its label. Rows reuse the group tab row: Keep and Close overlay
the trailing edge on hover or keyboard focus, and the title fills the row so the
fade starts at the actions. Compact sidebars, space search and focus hide the
section; quick tabs stay reachable from the tab strip.

- **+**, ⌥⇧⌘T, File › New Quick Tab and the link menu's Open Link in Quick Tab
  open them. + and the shortcut open the same command bar as a group's new tab,
  with Quick tabs prefilled like a group. Back (or Backspace in the empty field)
  clears it to pick another group, and typing "quick" lists Quick tabs as a
  group. No blank tab is made. With nothing typed, the bar suggests up to three
  recent searches and six frequently visited websites from the user's unlocked
  groups; typed suggestions draw on the same history. Once quick tabs are open,
  the bar lists them first like any group's tabs. The shared command dialog keeps its
  height while typing, clearing and loading suggestions. Reserve 456px or the
  available viewport height less 48px, whichever is smaller. Scroll the results
  between the fixed field and footer. The heading text starts at the row icons, and its
  + lines up with the row actions.
- Each space's quick tabs behave like one group. They are kept on this Mac in
  their own `kudiumbrowser-quick-tabs` list (`src/utils/quickTabs.ts`, merged by
  `AppManager`) and come back after a reload or restart, but are never synced,
  archived or listed as a group. Closing a top-level Quick Tab removes it without Undo.
  Nested Quick Tabs can be reopened with Command+Shift+T in the same window
  while their parent remains open. Keep this history in memory and clear it
  when closing all Quick Tabs in the space.
- They share one lasting `quick-<space>` login, like a group's, kept after the
  last quick tab closes and after quitting. Private and temporary windows keep
  quick tabs in memory with a `disposable:quick-…` login per window load instead;
  closing the last one wipes its cookies, storage, cache and site permissions.
- Keep reuses the guarded Move to Group transfer and its confirmation; a new group
  is named after the page. At most 10 per space; unused ones close after the
  **Close quick tabs** preference, never while on screen: 1 hour, 12 hours (the
  default), 1 day, 1 week, a custom 1–720 hours, or Never. The old "Only when I
  quit" choice becomes Never. Keep, and Move/Copy to Group from the tab menu,
  open the searchable group picker.

Verify with `node .erb/scripts/run-browser-ui-smoke.cjs --quick-tabs-only` after
`npm run build`. It checks the empty heading, + and the shortcut, the shared
lasting login, quick tabs coming back after reloads, overlay actions on hover and
keyboard focus, light/dark at 320/240px, Keep, closing without Undo while keeping
the login, and the Move to Group picker.

## Native group destination menus

Keep Move to Group… and Copy to Group… together in the shared tab context menu.
Each opens the searchable `TabGroupPicker` (built on `GroupPicker`) where the menu
was shown, instead of a native submenu. Build the destination list only when the
picker opens. Deduplicate open groups and exclude the source group and locked
groups. Show the group name with its `@alias` as secondary detail. Move also
offers New group; Copy does not. Reuse this same picker for quick tabs' Keep.

Copy keeps the original tab intact and creates a detached tab in the destination
group. Reuse the guarded site-session transfer, including confirmation, deadlines,
stale-target checks and preservation of the destination's existing site session.
The copy inherits destination group identity and trust settings, not source group
permissions. Native popup windows require native-menu verification; renderer page
screenshots alone do not capture them.

If site-session copying fails, use the shared native confirmation to offer Move
or Copy without session data. Explain that sign-in may be required and that the
original group's storage is kept. Cancellation leaves the tab in place. A
confirmed fallback must revalidate native ownership, locks and availability,
and stale or unauthorized requests must never offer this fallback. Show safe
user-facing errors without Electron IPC prefixes or native storage values.

Session copying should reuse a loaded source tab through an isolated JavaScript
world only when both its native session and origin match. Keep destination writes
in the sandboxed origin probe. Cancellation and deadlines must close only the
auxiliary probes, never the user's tab. Preserve fixed diagnostic messages for
the failing cookie/storage step; do not display native errors containing values.

Copying or moving into a group that already has the site's session offers three choices in
one native dialog: Cancel (initial focus), Replace session (secondary) and Use
existing session (primary). Replacement is explicit only, never a default or an
automatic retry. Read both sessions in full before removing anything, restore the
destination's previous session if a write fails, then reload every
open page of that origin in the destination login, including pop-ups. Moving never changes the original group's session.
Replace applies only to the website named in the dialog; reject it if the source
tab has since gone elsewhere. A moved or copied tab takes the destination's lock
and AI access settings, never the original group's. New groups start untrusted,
however they are created.

## Chat message actions

User messages expose Edit and completed assistant replies expose Reply to.
Reuse icon-only ChromeIconButton and workspace-row-action, with accessible labels
and shared tooltips. Use a compact neutral rounded background and visible focus state.
Place Edit below the right text edge and Reply to below the left text edge,
with a 4px gap below the message and a stable 38px inter-message margin.
Keep text width, padding and message height unchanged; revealing an action must
never reflow the conversation or straddle a bubble border. Show it on message hover or keyboard
focus, and keep it visible on touch devices. Streaming replies have no action.
Edit appends the original user text to the draft. Reply to quotes the original
assistant response above the existing draft. Both focus the composer and require
explicit Send; they never change the chat, group scope or permissions.

Completed saved AI replies also expose Helpful, Missed the mark and Loved it
reactions beside Reply to, using the same compact chrome controls and focus
highlight. Allow one reaction per response; selecting it again clears it. Keep
the selected footer visible and preserve text width and the 38px message gap.
Save reactions by stable response ID in encrypted chat history. Include them as
user feedback after the original response in subsequent chat context. New reactions
send a feedback turn through the existing chat/queue path immediately; clearing
a reaction only updates saved feedback. Show a short reaction caption in the chat
and keep the quoted response context in the provider request. Keep drafts and
attachments intact. Pending sends disable the reaction controls and failures
offer a concise retry message. Streaming and external controller messages do
not offer reactions.
For an active, explicit yes/no question, show labeled Go ahead and Revise controls
with the footer always visible. Answer that exact pending request through the
existing feedback API, preserving native action reviews. Hide the duplicate binary
choice list while retaining free-form replies. Other questions keep their existing
choices. A Helpful reaction on an ordinary reply is appreciation, not approval.
The latest finished reply may also offer these controls when it ends with a clear
request to proceed. Bind that continuation to the current saved proposal and reject
it after another chat event or reply changes the context. Show concise Go ahead
or Revise captions, and retain the full quoted context for the model.
Run `ai-reply-layout-smoke.cjs --reactions-only` with Electron and
`KUDIUM_REPLY_LAYOUT_EVIDENCE` for 260px/640px light/dark hover, focus, selected,
pending and error captures. Persistence and context tests use disposable storage;
the UI fixture simulates saved chat operations and does not contact a provider.

The browser header always exposes Toggle sidebar panels, including when no
extension panels are installed. Recent tabs and default custom panels remain
accessible through the same shared panel host.

## Dropdown spacing

Browser-owned single-selects, GroupPicker and Radix Select triggers share the
app-select-inset token (12px). Native selects use one shared 14px chevron,
12px from the trailing edge, with 10px between the text area and the icon.
Keep native selection, keyboard navigation, labels and disabled behavior.
Do not add a second arrow or custom popup to a native select. Multiple/list
selects retain native presentation; forced-colors mode restores its native arrow.
Use logical padding and flip the caret in RTL layouts. Preserve existing control
heights, colors and surfaces. Check long values, focus, hover and disabled states
in both themes at narrow widths before adding dropdown-specific overrides.

## Settings helper text

Keep helper copy short and place it below the related label in a padded
preference row. Standalone help, errors and loading paragraphs directly inside
preference-card share a 12px vertical inset and the preference-inset horizontal
spacing. Use preference-card-note for a standalone disclosure. Never put helper
text against a card border or remove its insets to make a section compact.
Retain detailed requirements inside a disclosure and preserve meaningful errors.

## Automatic clearing

Privacy & security lists four matching selects: history, downloads and archive;
activity; AI logs; and notes. Every list ends with Never. Notes start at Never
because they are the user's own writing and deletion is permanent. Choosing a
period that would delete notes now asks first and states how many; other changes
save without a prompt. Show a saved custom period as its own option. Check with
`.erb/scripts/data-retention-review.cjs`.

## AI engine settings

The chat model options end with a quiet AI preferences shortcut, using the shared
icon button and the existing openPreferences route. Close the popover when selected;
keep the draft, chat and group context intact.

The main Model settings page and chat picker share AIProviderSelect, AI_ENGINES
and selectAIEngine. Engine changes validate connected models before saving through
the existing AI settings bridge. Preserve direct endpoints, models and keys when
selecting a harness. Show only the selected engine's provider/model dropdowns;
harnesses use their own sign-in and never ask for another API key. Keep the model
control aligned with Engine and Provider, with bounded dropdowns at narrow widths.
Place engine help below its label with a 6px gap inside the padded preference row.
Never insert a bare helper paragraph directly into a card against its edges.

## Rich AI chat responses

Chat keeps Markdown for ordinary answers, code and user messages. Optional
`openui-lang` fences use the lazy OpenUI renderer and the shared catalog in
`src/browser/aiRichCatalog.ts`. Model instructions accompany the `chat_ui` family
or `read_chat_ui` as trusted request-only guidance. Explicit rich UI requests
preload this guide before generation, so models never need to guess the component
language. Other requests discover it only when needed. Rich responses defaults on in the model picker. An explicit
opt-out persists, removes its system hint and discovery catalog from new requests,
and leaves older rich responses readable. Do not preload a large component catalog on every request.

Use the browser's typography, theme variables and shared `AIReplyChoices`
selector. Each question has one set of options, never repeated as follow-up
metadata. A changed selection replaces its previous draft answer while preserving
user edits. Required feedback choices live in the compact composer; the question
stays in the conversation. Hide inactive model/scope/attachment controls while
replying. Permissions has its own control on the same composer footer row as the
group and model pickers, never nested inside the group picker. Show the selected
access mode when space allows and a shield with the current-mode tooltip in
narrow panels. The model trigger fits its content and sits beside Send; truncate
long model names without reserving empty space after its chevron. Link cards reuse the current chat group's new-tab path; table regions
remain keyboard-scrollable and support sorting without altering supplied facts.
Details uses a collapsed native disclosure for supporting prose. Choices fill the composer, preserve its draft and
require the user to send. Old, busy and streaming choices are disabled. Use the
existing `request_user_feedback` flow when the agent must wait for an answer.

Active AI uses a compact labeled pill centered across the composer's top
edge, mostly in the conversation with its lower edge overlapping the input.
Position it absolutely so
it adds no row or composer height. Preserve its animated aurora border and
reduced-motion behavior. Keep its accessible label and tooltip, and reuse the
shared working-pages popover with hover/focus Stop actions. Keep the overlapping
button visible and clickable, including narrow panels and attached context.
The popup ends with one compact View Activity log action that closes the popup
and opens the existing AI Activity Log. Reuse this action from the toolbar and
composer; never create a separate log viewer or fetch logs while opening the popup.

The model settings popup has compact Provider and Model dropdown rows. Reuse
`AIProviderSelect` from AI Settings and `GroupPicker` for searchable models,
including its 100-result cap and custom model IDs. Mount the model list only in
its dropdown, never as a permanent list above the settings. Switching providers
restores their saved models and endpoint-scoped credentials through the shared
settings API. Keep keys in the main process and the existing OS-encrypted key
field; renderer metadata contains availability flags only. Session-only keys
must remain session-only, and provider changes must never reuse another
endpoint's credential. Unconfigured cloud providers require setup in AI Settings.

Generated UI is static, bounded presentation data. Allow only the registered
components; never enable generated HTML, scripts, remote embeds, expressions,
state, Query/Mutation tools or automatic actions. Task summaries are neither
saved todos nor proof that work completed. Preserve plain Markdown and original
source on invalid output. Before a final built-in chat response, malformed static
syntax first uses the shared bounded data normalizer. It also recovers saved
replies locally: named or literal-object props, a single component root, nested
Stacks and scalar table cells become validated canonical catalog calls. No
evaluation, new facts or network requests are involved. Invalid siblings leave
valid components visible with a concise recovery notice and the original source.
Never pass unvalidated partial prop types into the renderer. Keep completed safe
siblings visible while the next component streams, with all links and choices
disabled until the entire assistant reply finishes, even after a closed fence.
An empty final Stack must show recovery rather than silently rendering nothing.
After local normalization, remaining malformed static
blocks may receive one tool-free formatting correction with a 30-second deadline.
Accept it only when every replacement passes the catalog and uses original string
values without additions or duplication. Valid output and ordinary Markdown need
no correction request. Active language, unknown components and oversized output
never enter this path. Cancellation stops the correction with the run. If it fails,
a malformed sibling may be omitted while valid blocks and original source remain.

Verify complete/partial output, question choices, safe links, keyboard focus,
long text, table scrolling and text fallback with production styles at normal
and narrow widths in light/dark. The focused rich-response tests cover catalog
discovery, schema limits, streaming, inert unsafe output and choice callbacks.
Run `electron .erb/scripts/ai-rich-responses-smoke.cjs` from `apps/browser` for
native keyboard/pointer verification with the production stylesheet.
`electron .erb/scripts/ai-reply-layout-smoke.cjs` verifies the production composer,
model setting, required reply selection and explicit submission. Set
`KUDIUM_RICH_RESPONSE_EVIDENCE` to save captures for visual inspection.
Both fixtures run through `run-ai-chat-ui-smoke.cjs` before signed releases.

## Remembered website actions

Reserve **Always allow this action** for explicit website decisions that can
be saved across launches. The review identifies who shares the decision and
where to revoke it. Temporary grants name their lifetime. Connection-wide
Full access and group context remain separate controls.

Settings → AI Assistant shows the saved count with Manage. Expand in place
to review the site, action, requester and group, using the shared
`ExternalAIClientRow` revoke control. Revoke all stays within the expanded list.
Keep credential identifiers, scripts, typed values and comparison keys out of
the renderer. The group context UI fixture covers normal and narrow layouts,
both appearances, hover, keyboard focus, pending, error and empty states.

## AI group context permissions

Reuse `AIGroupContextControl` in AI preferences and the model picker's existing
settings rows. Keep one compact label and selector, with supporting session
details in its tooltip. The four choices are Ask per AI session, Always allow (default), Disallow
and Ask every time. Reuse `AI_GROUP_CONTEXT_DEFAULT` for every unset setting;
preserve explicit saved policies. Keep this policy independent of website action
permissions and context-window settings. Saving must preserve unsaved provider
form edits, retain the previous value on failure and show an actionable error.

All AI-driven scope changes use the same main-process permission check, including
`set_scope`, run group switches and automatic scope changes after group creation.
Session approval covers available groups for one chat or external AI connection,
including later turns. Grants stay in memory, never in saved history, and end on
session disposal, browser restart, Stop or a change to the Group context policy.
Human group selections and website access-mode changes keep the session decision.
They invalidate pending reviews, not completed approvals or refusals. Selecting
the current group is a no-op. Keep the native approval compact: agent name in the
title, one short session/safeguard sentence, and Allow for session or Keep context.
New chats and reconnected external clients ask independently. A declined session
request must not repeat. Disallow leaves context intact and tells the AI to ask
the user in chat to select a group or change the setting. No policy bypasses group
locks, connector ceilings, declared-run restrictions or website action review.

Verify native approval counts, cancellation and connection/chat isolation using
`ai-scope-remote-smoke.cjs`. `ai-group-context-ui-smoke.cjs` checks the settings row
with production CSS at normal/narrow widths in light/dark, including keyboard
focus, saving and failure. `ai-reply-layout-smoke.cjs` checks the same control in
the model picker. Set `KUDIUM_GROUP_CONTEXT_EVIDENCE` to save settings captures.

External AI settings also shows each live external session's group with the shared
`GroupPicker`, separate from paired-client permission ceilings and the chat scope.
Reuse the compact preference label/value rows and `EmptyState`. Long names truncate
with their full tooltip. Group connections by the server-derived authenticated
client identity, never by display name. Multiple connections use one collapsed AI
row with a connection count and activity summary. Expanded connections show a
stable short ID, last tool, target title and last-used time, with timestamps in
the tooltip. Reuse `ExternalAIClientRow` for the hover/focus Disconnect action.
Disconnect affects only that connection, cancels its work and removes it. Display
grouping never shares controllers, session consent, taint or group context.
Transport close and idle expiry remove ended connections, while an active request
prevents idle expiry. Label retained idle connections Idle, not active or Ready. Show the
current group separately only while a different selection is pending, avoiding
repeating the picker value on every row.

Human selections target one existing authenticated controller. They apply
immediately when idle, or after its current request and owned dialogs settle.
Never change an in-flight action's target, create a session from an unknown ID,
resume a stopped agent or raise its permission ceiling. Revalidate groups when
applying queued selections; reject unavailable or locked targets. Selecting the
current group cancels a pending switch. Stop cancels pending selections, and ended
connections disappear. Keep this state in memory and use events rather than polling.
Refresh cached group metadata on initial load, focus and scope changes; validate
against current browser data when acting. Opening a picker must do no IPC loading.
`ai-scope-remote-smoke.cjs` checks real MCP isolation and request boundaries;
`ai-external-sessions-ui-smoke.cjs` verifies production styles and pending feedback
at normal/narrow widths in both appearances. `KUDIUM_EXTERNAL_SESSIONS_EVIDENCE`
saves its captures.

## Intent
Preferences should feel like a calm desktop utility: clear labels, restrained color, familiar controls, and predictable spacing. Use Apple’s hierarchy and progressive disclosure as inspiration while retaining Kudium Browser’s existing behavior.

## Window and navigation
- Keep the sidebar and main content independently scrollable. The sidebar uses 34px navigation rows and a quiet selected state.
- Reserve the top 36px for native window dragging, clear of all interactive controls and the macOS traffic lights.
- Use a 220px sidebar, 32px content inset, and a maximum 860px reading width. At smaller window widths reduce the sidebar and allow controls to wrap.
- Show automatic saving status quietly above the page. Errors remain visible and actionable.

## Shared hierarchy
- Page titles: 24px, medium weight, with 20px separation from the first group.
- Setting labels: 14px. Supporting content: 12–13px. Maintain a 16px vertical and 20px horizontal row inset.
- Group related settings in a single rounded surface with subtle dividers. Avoid nesting decorative containers.
- Move explanatory descriptions into an adjacent information button. Its popover supports click, keyboard activation, Escape dismissal, and focus return. Keep meaningful values, save failures, and destructive consequences visible.
- Use neutral secondary buttons and a single emphasized action where needed. Reserve red for destructive actions. Focus outlines must stay visible and unclipped.
- Reuse `GroupPicker` and `GroupIcon` wherever users select a group, including settings that target its shared login profile. Show the same group identity in the selected trigger and results. Include Browser defaults as a clearly labeled option when applicable. Explain when a setting affects other groups sharing a login profile; avoid an unexplained “Scope” label or a separate text-only selector.

## Keyboard shortcuts
- Give the import/export/reset toolbar and search field their own insets.
- Align action names with shortcut bindings and editing controls. Wrap into two lines when space is limited.
- Keep Change explicit. Represent alternate and reset actions with small icons, accessible names, and hover titles. Retain shortcut capture, conflict validation, import review, and unassignment behavior.

## Spaces
- Open space creation in a focused dialog: name, icon, color, Create and Cancel. Disable Create until a nonempty name is entered.
- Present space names in a quiet list and show the selected space’s details and controls. Keep app count, active state, switching, ordering, and deletion easy to identify.
- Open icon selection, emoji entry, and image selection only on demand using the shared `IconPicker` dialog. Keep color customization in its anchored popover. Do not repeat expanded customization palettes in the list.
- Keep rename persistence on blur. Preserve existing icons, custom colors, apps, groups, and confirmation before deletion.

## Verification
Check narrow and standard window sizes, light and dark appearance, focused fields, help and picker popovers, keyboard navigation, shortcut capture, and Space creation/rename/reordering. Native dragging requires verification in Electron because browser previews do not implement app regions.

### Required review for every UI change
These requirements apply throughout Kudium Browser, including Preferences, group settings, dialogs, tabs, and menus. A UI change is complete only after reviewing the actual changed interaction in the rendered app. TypeScript, lint, and functional tests do not establish visual correctness.

- Exercise every affected state: collapsed and expanded, hover, keyboard focus, selected, disabled, loading, empty, and error where applicable. Open every changed disclosure, menu, and popover; reviewing its closed state is insufficient.
- Inspect standard and narrow window sizes in both light and dark appearance. Check the dialog and its portaled controls as well as the surrounding page. Use disposable fixture data for private-information surfaces.
- Check matching input font families, sizes, line heights, heights, padding, and baselines. Reuse shared controls instead of introducing native inputs with different styling. Multiline fields must align with neighboring controls in their initial state.
- Check visible clearance around toggles, labels, helper text, inputs, and actions in every state. Expanded options must preserve the field/action spacing contract. For native disclosure elements such as `details`, put related controls in an explicit content wrapper and verify that its gaps apply in the browser.
- Check focus outlines, clipping, wrapping, scrolling, and access to footer actions at narrow sizes. Inspect screenshots of the affected states from Electron; browser previews can supplement checks but cannot verify native behavior.
- When a visual defect is found, add a focused layout check when it can reliably detect the defect, such as matching input typography or minimum clearance between controls. Avoid duplicating implementation details in tests; retain visual inspection for qualities automated checks cannot establish.
- Before reporting completion, state which states and sizes were actually inspected and disclose any verification that could not be performed. Never imply that an unreviewed state passed.

## Implementation validation
- TypeScript check and ESLint on changed components passed.
- Nine focused tests passed, including on-demand picker disclosure, emoji/color updates, Escape dismissal, preference saving, and shortcut workflows.
- Browser preview reviewed at standard and 760 × 600 sizes, with dark/light appearance, focused fields, and icon/color/help popovers. Preview uses isolated sample data.
- Evidence: `docs/evidence/preferences/spaces.png` and `docs/evidence/preferences/shortcuts-light.png`.
- The drag strip exposes Electron’s native `-webkit-app-region: drag`. Native window movement has not been exercised in the browser preview.

## Password Manager item editor
Adding and editing saved items opens a centered modal above the library. Focus starts in Name and returns to the initiating button on dismissal. Keep Save and Cancel in a fixed footer; scroll the fields within the dialog on smaller windows. Escape and Cancel discard the draft. Outside clicks do not discard entered credentials, and dismissal is blocked during saving. Save errors remain inside the popup with the draft intact. Collapse additional fields for logins and reveal field-name guidance only on demand. Autofill profiles open their fields section immediately.

Validated with two editor regression tests covering focus, cancellation, draft clearing, editing, failed saves, and successful saves; reviewed the popup in an isolated browser preview.

## Container spacing contract
A page may contain several groups, status surfaces, and notes. The page wrapper provides a 16px vertical gap; each bordered group contains padded setting rows. Status callouts sit between groups, not flush against an enclosing border. If a callout is nested in a group, it receives 16px vertical and 20px horizontal clearance. Group headings and notes align with row text using the same 20px inset.

List pages own their layout instead of inheriting an extra decorative outer card. Groups, Spaces, and Archive use consistent list and empty-state insets. Field/action stacks keep 12px gaps, and narrow layouts wrap controls before they overflow. Ghost buttons and icon buttons have no negative margins inside Preferences: their visual bounds must respect the gaps between controls. Preserve space around focus outlines, notices, retry controls, and dialog actions. Save failures belong inside the active editor.

## Full preferences audit
Reviewed all 16 sections at the standard preview size and at 760 × 600: Password Manager, AI assistant, Sync, Keyboard shortcuts, Performance, Search engine, Appearance, Privacy & security, Languages, Downloads, Groups, Spaces, Extensions, Archive, Developer, and About Kudium Browser. No horizontal main-content overflow was found at either size. Additional checks cover Sync off/setup states, light appearance, focused provider controls, and External AI running/error states. Fixtures use isolated sample data.

27 focused tests across eight suites, targeted ESLint, and TypeScript pass. Screenshots are recorded in `docs/evidence/preferences/all-sections.png`, `all-sections-narrow.png`, and `sync-off.png`.

## Other desktop UI surfaces
Apply the spacing contract to utilities as well as Preferences. Group settings uses an internal scrolling content region and fixed actions when presented in a dialog. Library headers, download/history row actions, and site-dialog close controls reset ghost-button negative margins. Confirmation panels use a 12px content inset and a 12px gap after their prompt. Site settings permits footer wrapping at narrow widths. AI task forms separate their actions with a padded divider, and the AI composer leaves clearance after its textarea.

Electron previews reviewed Group settings with advanced options open, Site settings, website creation, History confirmation, Downloads confirmation, and AI task creation at 680 × 600. All six had no horizontal document overflow. Nine regression tests covering utility forms, site settings, AI tasks, and download recovery pass. Evidence: `docs/evidence/utility-ui/audit.png`.
The six utility previews also passed a 400 × 500 narrow-window check without horizontal overflow. Group dialogs reserve 32px above and below the surface so their actions remain inside small windows.

## Address destination
The address dialog presents Current group and New group as separate suggestions for the same typed address or search. Include the current group name in its result; explain New group with the compact hint “Separate cookies and login”. Both choices retain the query and honor their destination. Empty-query tab browsing continues to switch to the selected tab. When no current group exists, offer only New group. The New group shortcut places the isolated destination first.

Eleven navigation tests across two suites, targeted ESLint, and TypeScript pass. Both destination states were reviewed in an isolated Electron preview. Evidence: `docs/evidence/utility-ui/command-current.png` and `command-new.png`.

## Advanced preferences spacing
Network, Compatibility, Website behavior, and Startup share a layout for padded tool actions, notes, diagnostic output, and a separated save footer. Keep these elements aligned with the 20px row inset; never render bare action buttons or paragraphs flush against the card. Website exception inputs and their Add action belong in one wrapping control group. Site-specific rows use dividers within the existing card instead of nested decorative cards.

Footer actions use 12px gaps and explicit vertical button padding. At narrow widths, Save occupies a full row above Discard and Reset. All buttons must remain reachable by scrolling, and multiline labels must retain clearance from their button edges.

Reviewed all four pages in isolated Electron profiles at 1080px and 480px, in light and dark appearance, including custom DNS/proxy fields, group-profile overrides, startup pages, website exceptions, error feedback, focused controls, and open select pickers. Native layout checks cover card insets, control gaps, horizontal overflow, and footer reachability; persistence checks exercise the real Preferences IPC. Evidence: `docs/evidence/preferences/advanced-layout-light-audit.png`, `advanced-layout-dark-audit.png`, and the individual expanded/footer/picker screenshots. Loading and disabled states were not part of this visual audit.

## Group icon editing
Place one icon picker button before the Group name input, aligned with the input’s vertical center. Reuse `GroupIcon` for the button and automatic tab-icon preview. Do not repeat the group name in a separate preview or expose emoji/image controls in the main form. Groups and Spaces share `IconPicker` for suggested emojis, custom emoji entry, OS emoji selection, and the existing native image chooser. Keep choice rows separated with explicit gaps, use neutral secondary actions, and return focus to the trigger on dismissal.

Verified the production components in disposable Electron fixtures at 800px and 400px, light and dark, with closed/open pickers, selected emoji, image preview, disabled/loading controls, image selection errors, cancellation, advanced settings, and footer reachability. Regression checks cover icon/name alignment, picker bounds and spacing, emoji/image/reset behavior, and saved group identity. The native image chooser and OS emoji panel were stubbed in this fixture; their existing adapters were reused.

Group settings places Personal Data after placement controls and immediately before Advanced. Keep the Advanced heading concise; field labels are Home page, Login, and AI reference, with longer explanations available on hover. Saving an optional Home page registers it as the first horizontal tab in the group, reusing an existing matching tab or restoring an archived match. The Group home shortcut in the new-tab picker remains available. Changing or clearing the setting preserves open pages. Archived groups remain archived when edited.

Reviewed collapsed/expanded group settings and the home shortcut in isolated Electron fixtures at 800px and 400px in light/dark appearance. Tests cover home persistence, clearing, invalid input, same-group opening, and reuse of an existing home tab. Evidence: `docs/evidence/group-settings/`.

Home-tab registration verified in the production Electron app with disposable storage and local test pages: reuse of an existing page, creation of a missing home, repeated saving without duplicates, navigation in the same group, and clearing without closing pages. Horizontal order reviewed at 1080px and 480px in light/dark appearance. The same ordering helper drives the strip and close-tab neighbor selection. Evidence: `docs/evidence/group-home/home-first-strip-audit.png`.

## Closing saved groups
Unload Group and the group’s first close-button click unload its resident browser pages while retaining the group and all saved tab metadata. A second click while the group is unloaded opens removal confirmation. Reuse the tab-sleeping lifecycle and navigation-history restoration. Selecting a saved tab wakes that tab only. Closing the active group selects another available group; closing the last group shows the resting browser without recreating its pages. Unload, Archive, and Remove retain distinct behavior. Keep normal unsaved-page confirmation on explicit unloading.

Verified native menu actions, resident WebContents destruction, retained tab IDs/URLs/cookies, lazy reopening, cancelled and approved unsaved changes, all groups closed, other-group isolation (including shared login profiles), and automatic sleeping with disposable Electron profiles and local websites. Closed/reopened app surfaces reviewed in light/dark appearance at 1080px and 480px; native menus are asserted through Electron templates because page screenshots omit native popup windows. Evidence: `docs/evidence/group-close/`.

## AI composer
Use a plain, neutral composer with a compact thumbnail strip above the prompt and one footer toolbar for Attach, access, group, model, and Send/Stop. Keep meaningful access/group icons and reuse `GroupPicker` and `GroupIcon`. Shorten labels only as needed; preserve the full value on hover. Wrap the context controls into a second row only when the sidebar is smaller than roughly 300px. Send/Stop and Attach share a baseline and remain visible in short windows. Thumbnail previews stay in one horizontally scrolling row, with filenames and sizes on hover and individually named remove buttons. Compact thumbnails when vertical room is limited. Keep errors in the scrolling conversation region so lengthy feedback cannot push the footer outside the panel.

Attachments have image previews or compact file-type tiles, full filename hover labels, and individually labeled remove actions. Support the native chooser, file drops, and image/file paste. Preserve the draft after rejected sends. Save human-selected access, group, and model defaults independently of API-key retention; temporary task grants must not change these defaults.

Reviewed the production composer in disposable Electron fixtures at 240px, 320px, 368px, and 480px in light/dark appearance, with empty/focused drafts, selected group icons, all open pickers, attachments, import loading/disabled controls, working/Stop, errors, and a 440px-high narrow window. Layout assertions cover horizontal bounds, button alignment, popup bounds, and footer reachability. Native chooser selections/cancellation were simulated with local files; actual OS dialog appearance was not reviewed. Real IPC/provider checks cover drop/paste, PNG payloads, local document extraction, permission isolation, attachment IDs, retained selected defaults, and untrusted callers. Evidence: `docs/evidence/ai-composer/`.

## AI activity cursor and popup
Show a subtle virtual cursor only for trusted AI pointer actions, with short click feedback and idle fading. Keep it separate from website markup, honor reduced motion, translate iframe and page-zoom coordinates, and clear stale positions when activity changes tabs or ends. Keep the movable activity popup above the cursor. Provide an explicit drag grip with keyboard arrow movement and Home reset; preserve its placement during the window lifetime and clamp it after resizing. Moving the popup must never interrupt AI work.

Reviewed the production activity layer in disposable Electron fixtures at 700px, 400px, 320px, and 240px in light/dark views, including dragging, keyboard focus/movement/reset, click feedback, idle fading, narrow resize bounds, reduced motion, and takeover/resume. Protocol/frame tests cover cursor-source isolation and translated embedded-frame coordinates. Physical OS pointer routing and a zoomed-frame full-app visual scenario were not exercised. Evidence: `docs/evidence/ai-pointer/`.

## Open in

For web links from other apps, honor saved Link routing rules first. Open directly when one unlocked saved group is the only group with the exact hostname. Otherwise use the command dialog surface with the hostname, a focused search field, a scrollable list and a fixed footer. Keep full paths and query strings out of the picker. Show the current group and Quick tabs once, followed by exact and related sites and other recent groups. Group names, aliases and space names distinguish destinations. Related domains only inform suggestions. Reveal no site matches for locked groups and request authentication only after selection.

Label the opt-in checkbox **Always open in [group name]**. Use the highlighted destination, limit the rule to the displayed hostname and save only after the link opens successfully. Disable it for Quick tabs. Keep the full label available on hover when a long name truncates.

Use the same site index for the Link routing preview. Render results in batches of 40. Arrow keys move the selection, Enter opens the link, and Escape skips just the current request. Check the production renderer with the background Electron wrapper and `browser-ui-smoke.cjs --external-links-only`.

## Default browser banner
Place a quiet default-browser banner above Preferences content when Kudium Browser is not the OS default for HTTP and HTTPS. Reuse the existing registration action and refresh the actual OS status when Preferences regains focus. Keep one supporting line, replacing it with actionable registration feedback when needed. Wrap the action below the text at narrow widths, preserve icon/text clearance, and hide the banner only after confirmed default status.

Reviewed the banner in production Electron fixtures at 1080px and 480px in light/dark, with focused controls, confirmation feedback, and confirmed-state removal. Native checks cover banner/action bounds, unique hostname routing, the Open in picker and queued links with an empty workspace. OS registration and detection were stubbed; actual system confirmation and external-app launch delivery were not exercised. Evidence: `docs/evidence/default-browser/`.


The compact composer update verifies one-row footer controls at 320px, 368px, and 480px, with a two-row fallback at 240px. Two and eight attachments remain in a fixed-height thumbnail strip above the prompt. Native layout checks cover control baselines, long group labels, scrolling, open pickers, loading, Stop, and short-window errors; 13 sidebar recovery/context tests pass. Evidence: `docs/evidence/ai-composer/`.

## AI browser context drops
Horizontal tab and sidebar group drags can copy references into the Assistant's shared thumbnail strip. Reuse AppIcon/GroupIcon, preserve names/counts on hover and individual remove actions, and avoid changing tab membership. Dropping on the Assistant reveals its composer. Ignore duplicate references and replace covered individual tabs when their group is attached. Scope changes remain explicit; attaching context must not grant broader tool access. Validate live membership again at send time and retain failed drafts.

Keep context acquisition lazy: do not wake tabs or collect page snapshots/screenshots on drop. Send at most eight references and a 4,000-character metadata index, with group counts and a few representative pages. Use existing tab tools for further discovery and page reading. Reviewed context thumbnails at 240/368px in light/dark and production full-app drag sources at 1160/800px. Synthetic drag events verify copy behavior and an actual local AI tab-selection/page-read sequence; physical pointer dragging was not exercised. Evidence: `docs/evidence/ai-context/` and `docs/evidence/ai-composer/*browser-context.png`.

## Page capture and export
Keep user capture actions in Site settings as one compact Capture menu and Save PDF action. Area, visible-page and full-page images share one preview and native export service. Keep heading/action gaps explicit, contain the image inside a scrolling region, and reserve the footer for dimensions, selection, Copy, Save and cancellation. Wrap actions before they overflow in narrow windows. Selection works on a frozen image, with pointer and keyboard controls; use image-pixel coordinates so zoom and Retina scaling cannot shift the crop. Never inject selection controls into website markup.

Reviewed production capture menus and selected previews at 1160px/480px in light/dark, plus full-page/zoomed images, loading and save errors. Native checks cover real mouse selection, actual webpage pixels, clipboard copy, canceled/failed saves, unchanged page scroll, and PDF print-layout text. The native save chooser is stubbed; its OS appearance is unverified. Evidence: `docs/evidence/page-capture/`.

Native clipboard tests must reconstruct and validate a restorable snapshot before modifying the system clipboard. Electron 45 items returned by `clipboard.read()` cannot be passed directly to `clipboard.write()`; resolve their MIME payloads and construct new ClipboardItem instances first. Keep the snapshot in memory and restore it in finally. Do not log or persist private clipboard contents.

## Address and action command dialog
Keep explicit navigation separate from existing-tab suggestions. Use one primary navigation action, including inside a scoped group: Visit for a domain or URL, Search with the default engine for other text. Do not show a separate web-search action for a detected URL. Visit creates a new tab without changing the selected group or login profile, even when the same URL is open. Keep Switch to tab as a separate choice for reusing an existing page. Matching tabs and history must not push these actions below the initial visible results.

Share `CommandDialog` with Open in. Keep search providers, command execution and link routing in their respective callers. Use a restrained rounded surface with one search header, an inset scrolling list, and a fixed keyboard footer. Give results consistent 32px icon tiles, medium-weight titles, secondary context, and a reserved trailing shortcut column so selection does not shift text. Use a quiet neutral selected state and a distinct keyboard focus outline. Keep full addresses available in the input while truncating result text within its available width. Constrain the dialog independently of long input content and keep footer actions visible in short windows.

Provide an explicitly labeled close button. Scoped search uses a compact removable engine chip and the short hint “Backspace to search everywhere”. The footer shows only shortcuts applicable to available results. Preserve the existing arrow/Enter navigation, Tab engine selection, Escape behavior, group isolation, and inline actionable errors.

Reviewed production components in disposable Electron fixtures at 800 × 500 and 400 × 500, light and dark: empty query, hovered/selected results, long address with both group destinations, scoped search with empty/filled queries, close-button keyboard focus, and extension-store errors. Layout checks assert dialog bounds and footer reachability and caught a long-address overflow before it was corrected. There are no new loading/disabled controls or menus in this change; native drag behavior was not changed or reviewed. Twelve navigation tests, targeted lint, and TypeScript pass. Evidence: `docs/evidence/command-dialog/`.

Address-bar suggestions use the same domain detection and action labels. The single primary action navigates the current tab for a URL, or searches using the configured default engine for other text. Existing tabs remain separate Switch to tab results. Neither match suppresses direct navigation or web search.

### Known websites and live searches
Both fields complete a website inline (`gith` → `github.com`, the added part selected) when it has been visited more than once, or when a typed dot shows an address is intended. The first row then says Visit, and Search for “…” follows it. Deleting, pasting, composing or leaving the first row declines the completion; Right Arrow or End keeps it. A finished address is never extended. In the command bar, a group, collection, space or command whose name starts with the text wins over a website. Common sites from `popularSites.ts` appear as rows only.

The address list is at most 640px wide. In a wide bar it starts under the typed text; narrow bars use their full width. Only its rows scroll, so New group and More actions stay visible. Unnamed blank tabs are not suggested.

Search suggestions are one-line rows below open tabs and websites and above history, with the added words emphasized. They come from the engine in use, through the main process, without cookies. `suggestableQuery` keeps addresses, emails, long numbers, paths and key-like text on the device; private windows and the Search suggestions setting send nothing. A highlighted row keeps its highlight by id when later rows arrive, and only real pointer movement changes it. Failed or slow replies (1.5 s) show nothing.

`addressDetection.ts` is the single rule for address versus search. Spaces before the first slash, version numbers and file names such as `node.js` are searches. Local servers open over HTTP. Review: `.erb/scripts/search-suggestions-review.cjs`.

## Address-bar site settings dialog
Lead with the website hostname and a quiet Site settings subtitle. Place connection status first, revealing its explanation and origin on demand inside an explicitly spaced disclosure wrapper. Keep Capture and Save PDF together as neutral secondary actions. Group permissions in one rounded surface with subtle row dividers, aligned icons/labels, and shared select controls. Place Reset permissions beside the section heading. Give Sound its own group, and retain Reload in a fixed footer above the window edge. Preserve generous clearance around the blocked-permissions notice and allow long hostnames to wrap.

Reviewed the production dialog in disposable Electron fixtures at 800 × 600 and 400 × 600 in light/dark: collapsed/expanded connection details, secure/insecure origins, long hostname, open capture and permission menus, saved selected permissions, muted sound, loading capture actions, blocked permissions, missing-site disabled controls, and scrolling to the final controls. The reusable `.erb/scripts/site-settings-ui-smoke.cjs` checks 36 states for dialog/popup bounds, footer reachability, and disclosure spacing. Five dialog/capture tests and targeted component lint pass. The full TypeScript check currently fails in unrelated AI sidebar and MCP files. Fixtures simulate permission and capture commands; actual OS permission prompts, exports, and network error responses were not exercised by this layout audit. Evidence: `docs/evidence/site-settings/`.

## AI references and reusable originals
Use readable group names and the shared GroupIcon in mention suggestions. Groups appear first; a slash drills into that group's pages. Keep exact counts visible, cap result lists, and truncate labels without losing full names on hover. References in Markdown drafts and messages open the same searchable group/tab picker. Reuse the group-picker search field and visual row spacing; nested row buttons must explicitly inherit the shared button/input typography, icon dimensions, insets and focus states.

Keep file actions compact: Save to Personal Data on document tiles and a small reusable-files disclosure after sending. Saving offers an explicit destination and document AI-access choice. Show save success as neutral status, errors in the conversation region, and disabled controls during saving. Leave the composer footer reachable at narrow widths. Native uploads preserve original bytes until the destination page commits navigation; adding a file never submits a form.

Reviewed production components at 480px and 240px sidebar widths in light/dark appearance: mention suggestions, Markdown preview, open group/tab pickers, focused search, filtered results, reusable-file controls, saving and save-error states. Production native-menu actions were also exercised in a disposable full-browser fixture. Native approval responses were stubbed. Evidence and verification details: `docs/evidence/ai-reference-files/`.

## Site developer hooks
The address-bar settings dialog opens Developer through a feature introduction and a button. Keep connection, permissions, capture, and sound in site settings. The independent Developer page provides Manage this site, execution status, Before load / After load / CSS stages, and a resizable Code / Activity workspace. Imported files become editable callback bodies or stylesheets; importing never enables or runs code automatically. Preserve drafts while changing stages, resizing, following breadcrumbs and receiving activity updates. Save hooks and Run remain in the fixed footer; Run reloads the original source tab. Disable Run while changes are unsaved.

Persist opt-in hooks for an exact HTTP(S) origin and the group's login profile. Each page load runs its own hooks on the top-level document only. Before load runs in the sandboxed isolated preload before website scripts; HTML may still be empty. After load runs after the window load event and completion of the before callback. Async callbacks support await without blocking website loading. The callback receives url, document, an HTML snapshot named content, log, and page.reload/back/forward/stop controls. It can change the DOM but cannot access website JavaScript globals or Node.js. CSS uses Electron's document stylesheet injection, including sites with restrictive style CSPs. Do not weaken website security policies or expose a privileged bridge to website code.

Show a small badge on the site-settings button only when management is enabled. Amber means waiting/running, green means callback completion, and red means errors. Match the badge with a readable status in Developer and the button's accessible name. Show timestamped, wrapping logs in a bounded scrolling area. Retain at most 100 log entries per tab/origin in memory; never persist captured page content or logs. Callback errors and save errors appear in Activity. Report async callbacks that exceed ten seconds, limit excessive logging, and pause rapid page-control loops. Unsaved or failed saves must not become active hooks.

Validated the production UI in disposable Electron fixtures at 800 × 600 and 400 × 600, light/dark, including disabled/empty, waiting/running/success/error, all editors, expanded API help, keyboard focus, Import hover, imported code and rejected imports, scrolling logs, and badge colors. Checks cover dialog/editor bounds, helper clearance, scrolling, and footer reachability. Native lifecycle checks cover before-script timing, async URL/HTML access, CSS with restrictive CSP, top-frame/profile/origin isolation, absence of Node.js/page bridge exposure, forged-token rejection, callback errors, reload-loop protection, disabling, and clearing logs. Import selections are simulated with local File objects; the OS chooser's appearance and synchronous non-terminating JavaScript were not exercised. Evidence: `docs/evidence/site-developer/`; reusable fixtures: `.erb/scripts/site-developer-ui-smoke.cjs` and `.erb/scripts/site-developer-smoke.cjs`.

## Site Developer page
Site Developer opens as an independent native window, leaving the main browser usable. Keep it movable and resizable with an Expand/restore action. Bind its Save, Run and Clear actions in the main process to the original tab contents, exact origin and login profile. Switching the selected browser tab must not retarget the editor. Navigation, profile changes, tab closure or replacement disable its actions while retaining the draft. Groups sharing a login share hooks for the same site.

Place Manage this site, its switch, an icon-only API hint and execution status in one wrapping row. Reuse `PreferenceHint` for API documentation and the sharing explanation. Use the shared CodeMirror 6 editor for JavaScript and CSS, with line numbers, syntax highlighting, completion, bracket matching and keyboard indentation. Keep stages separate so switching languages does not transfer code between them.

Reserve 12px gaps between editor controls, code and stage hints, and 16px before Activity. In short windows, the content must scroll instead of shrinking editor sections into overlapping content; keep the action footer visible. Check imported-code errors and unavailable-tab notices together at minimum window height, since both add content above the editor.

Verified the production page, preload and native window service in an isolated Electron profile at 820px and 400px widths in light/dark, and 400 × 480 with unavailable/error content. Checks cover JS/CSS highlighting and stage drafts, native keyboard editing, save/import/rejected import, status and error states, focus, API hints, move/resize/expand/restore, reuse, browser usability, main-frame/action restrictions, origin/profile/tab-content changes, returning to the original site and IPC cleanup. Existing native hook lifecycle checks remain applicable. Evidence: `docs/evidence/site-developer-editor/`; fixture: `.erb/scripts/site-developer-window-smoke.cjs`.

The site-settings entry for Developer is a button with an external-window icon, not a tab. The Developer page uses Group / Page breadcrumbs with keyboard focus and hover affordances. Breadcrumbs focus existing browser context through main-owned tab/group bindings; they must not launch a duplicate website or retarget editing. Group navigation reuses the sidebar's most-recent-tab selection. Both links are verified through the production preload in the native Developer fixture; site settings is rendered at wide/narrow sizes in both themes.

Breadcrumb navigation keeps the Developer window open and its unsaved draft intact. After selecting the browser context, keep the editor visible so it does not appear to have closed behind the main window. Do not make the editor permanently always-on-top. The native fixture checks both breadcrumbs with unsaved code and window visibility.

## Resizable Developer workspace
Use `react-resizable-panels` for Code / Activity, sharing the available page height. At 720px and above, show code on the left and activity on the right; below that, stack them. The divider supports pointer dragging, arrow keys, Home/End limits, Enter and double-click reset. Remember horizontal and vertical ratios independently in local settings, without storing code or logs.

Keep both panes present, with independent scrolling and minimum sizes. Error content must scroll inside the code pane rather than overlapping Activity. The page may scroll at short heights while its footer stays visible. Resizing or changing orientation must preserve unsaved code and the selected stage. Native verification covers both orientations and themes, actual dragging and keyboard resizing, reset, minimum bounds, persistence after page reopening, scrolling logs, unavailable/error states and minimum-height footer reachability. Evidence: `docs/evidence/site-developer-editor/`.

## Site hooks introduction
Present the Developer entry as a compact feature introduction: “Do more with site hooks” followed by one sentence describing testing, debugging, page-data extraction and JavaScript/CSS customization. Keep a neutral Developer launch button alongside it when space permits, wrapping beneath the copy at narrow widths. Maintain explicit gaps and insets; avoid large promotional cards or promising a separate crawler.

## Group locks and hover references

Show the group name and a secondary `@slug` on hover. Keep the slug on one line with ellipsis; it must never widen the popup or obscure actions. Preserve the full reference in the preview label's hover title. Native tooltips use a short reference when no tab preview is available.

Reuse one access gate for group pages and group editing. Keep explicit spacing between the lock icon, group name, short explanation, unlock action, and authentication feedback. Check both light/dark appearance and narrow layouts. A locked group retains its name/icon/reference, but hides tab contents and disables changes. Locking during editing must remove the editor immediately.

Group protection is persisted by stable group ID. OS authentication grants access to that group for the running browser process, including across window/renderer reloads. Restart, OS lock, sleep, or **Lock now** revoke grants. Removing protection requires authentication. Reuse the Personal Data OS-authentication adapter without granting access to saved Personal Data secrets. Windows open before secure storage is ready, so check support again once it starts; never cache an early failure. Unsupported devices must clearly disable protection rather than simulate a secure lock.

Enforce access in the main process as well as the UI: unload locked pages and popups, reject commands/forged layouts, and exclude locked tabs from AI/MCP page access. Verify cancellation and in-flight authentication revocation. This is browser access protection; it does not encrypt group cookies/history or erase earlier chat/history records.

## Assistant Developer tab

Use one compact row of Assistant, Tasks, and Developer tabs. Keep labels on one line at the 240px sidebar minimum; never wrap individual words. Group names and page URLs truncate with ellipsis, with full values in hover titles. Preserve the assistant draft when switching panels. Developer follows the focused browser group.

The Developer tab reuses `GroupPicker`/`GroupIcon` and the independent Developer editor. Show a searchable page list and saved hook status: active, disabled, or absent. Load metadata only for the selected group; refresh after script changes and relevant page activity, and pause subscriptions while the panel is hidden. Do not load dormant pages merely to view or edit their saved hooks. Respect group locks in both the UI and main-process library/editor access. Hooks remain scoped to the site's login profile, so same-site pages sharing that profile share their scripts.

Verify single-line tab/picker labels, keyboard navigation, compact page rows, long URL truncation, and independent scrolling in narrow light/dark layouts. Evidence: `docs/evidence/developer-sidebar/`; the disposable browser fixture exercises the real picker, saved hooks, offline editing/saving, group isolation, draft retention, and lock denial.

## AI site hooks and selected Personal Data
Reuse the Developer editor, Personal Data vault and shared trusted review dialog. The Assistant and MCP use the same hook tools and main-owned target-tab scope. Setup always requires local review, even under Full access. Present the website, group, requested monitoring and exact saved field names; keep complete source in a scrollable “Review script” disclosure. Cancel starts focused, actions remain fixed, and Stop dismisses the proposal without saving it. Never expose saved endpoint values in summaries, code or tool receipts.

Notification permissions appear below the Developer workspace with the approved key, saved record label, destination host and session status. Use explicit 12px action gaps and reset ghost-button margins. Allow is disabled for unsaved source; Revoke remains available. Approval authorizes only the exact code, group, website and selected webhook/recipient fields. Reuse the existing OS authentication and master-password fallback. Changes to code or destination, OS lock/suspend, group lock or Personal Data revocation cancel the grant and pending deliveries.

Page hooks run only while their page is loaded. Do not imply monitoring continues after unloading the group or closing the browser. Setup never sends a test notification. Generic HTTPS webhooks receive `{text}`; Telegram sendMessage destinations also use a selected saved chat ID. Notifications are bounded and throttled, return acceptance only and do not reveal destination responses. A notification permission does not grant general AI access to secrets.

Reviewed the actual Developer permission rows at 1040 × 680 in light/dark, 400 × 640 in light, and 400 × 480 in dark, including Allow/Revoke and inactive/active states. Shared approval reviewed at 440 × 640 in light/dark and 400 × 480 in dark with long source closed/open, source scrolling, safe initial focus and cancellation. Fixtures use disposable profiles and fake data. Evidence: `docs/evidence/hook-notifications/`. OS authentication is mocked in the end-to-end setup fixture; no real Telegram alerts were sent.

## Horizontal tab add button
Keep the plus button outside the scrolling tab list and anchored to the tab strip's padded right edge, even with only one tab. In split view, anchor it to each pane's right edge; the pane-close control precedes it in both visual and keyboard order. Tabs retain their current sizing and scroll independently of the add button.

Reviewed one-tab, overflowing and split-pane strips in disposable Electron fixtures at 800 × 500 and 400 × 500 in light/dark, including scrolling, focused plus controls and the add action. Sixteen strip layout checks verify right-edge alignment and no overlap. The fixture uses production styles and chrome controls with sample tab markup; full-app navigation was not exercised. Evidence: `docs/evidence/horizontal-tab-add/`.

## Assistant header
Use a single toolbar row. Assistant, Tasks and Developer belong in one neutral segmented control; avoid repeating the selected section as a separate title or adding a decorative brand tile. Place session-control and connection-settings icons beside the picker, centered on the same baseline. Use a quiet raised selection, with a lighter selected surface in dark appearance. Keep action gaps explicit and keyboard focus visible.

At narrow sidebar widths, switch all three segments to consistently sized icons with accessible names and hover titles before text loses its horizontal padding. Preserve arrow-key, Home/End navigation and focus. Review every selected section in both appearances, including the extra Resume/Take control action. Check label clearance within each segment, not just overall overflow.

Verified the rendered Electron toolbar at sidebar widths 600, 368, 300 and 240px, covering all three selections, light/dark and paused external controls. Native checks cover vertical alignment, single-row bounds, text padding and keyboard selection. Existing sidebar context/recovery/Developer tests pass (17 tests); lint, TypeScript and production build pass. Evidence: `docs/evidence/ai-header/`.


## Two-step group close
The sidebar group close button first unloads the group's tabs, retaining their metadata, login session, and data. Disable the second action while unloading is pending. Once unloaded, change its accessible label and hover title to Remove. A second click opens the shared main-owned confirmation dialog with the group name, tab count, concrete deletion consequences, Cancel focused initially, and a red Remove Group & Data action. Cancel leaves the group unloaded and all data intact; selecting its row wakes saved tabs as before. The Unload Group menu continues to unload only.

Confirmation deletes the saved group and all its tabs in that space, its group-local Personal Data (with the existing authentication gate), and the unshared login profile's cookies, website storage, cache, HTTP authentication, browsing history, and saved site permissions/hooks. Retain session data when any other saved group, including archived groups, references the same profile. Retain group-scoped Personal Data when the same group still exists in another space. Explain shared-data retention in the confirmation. Browser-wide Personal Data originals and other groups are preserved. Never allow removal while the group has live pages or a popup that cancelled closing; check the trusted main frame, group lock, and loaded state again after confirmation/authentication. On cleanup failure keep the saved group available for retry.

Verified the actual production sidebar and shared confirmation in disposable Electron profiles at 800 × 600 and 400 × 600 in light/dark. The native confirmation is its own 440px window. Native checks cover first-click unload, second-click confirmation, cancellation, retained metadata, shared-profile cookies/storage/settings, final-owner cookie/storage/settings/history cleanup, and unaffected groups. Existing checks still cover waking a saved tab and cancelled unsaved-page warnings. Focus, content overflow, and footer reachability were inspected in the native dialog. Unit checks cover forged requests, locks/loaded-state validation, cleanup failure, and Personal Data authentication/deletion/cancellation; OS authentication and encrypted Personal Data removal were mocked rather than exercised on real credentials. Evidence: `docs/evidence/group-close-removal/`; repeat with `.erb/scripts/group-close-removal-smoke.cjs`.


## Context menus in the AI sidebar
- Right-click actions must describe the clicked element. Developer pages, tab references, and group references reuse the browser’s tab and group menus; never maintain separate copies of their actions.
- Messages offer Copy message, with Copy selection, Copy code, or Open/Copy link when applicable. Attachments offer their existing save/remove actions. Tasks reuse their existing run, stop, schedule, and delete actions, including disabled states.
- Keep native editing actions in text fields. Background actions belong to the sidebar itself. Child menus must prevent bubbling so that a second unrelated menu does not appear.
- Support keyboard context-menu access on focusable tab and group controls. Opening a menu must preserve selection and must not load an unloaded page. Recheck group access before applying a delegated selection.
- Keep Inspect Element in development/debug fallback menus. It must not replace the actual element’s actions.

## Tab links and human checks in AI replies
When the AI needs the user in a tab (hand_off, request_user_feedback with tabId, a waiting human check), its result carries `tabLink` and the reply shows it as a Markdown link. In the Kudium chat, `kudium://tab` links render as a quiet inline chip: the tab's site icon (a globe when unknown), the label `Open “<title>” in Kudium`, a gray-a3 fill that steps to a4 on hover and a5 on keyboard focus, no underline. Locked groups never show page titles; the label becomes “Open the tab in Kudium”. Clicking opens the tab; nothing opens on render.

The AI never clicks or solves CAPTCHA, Turnstile or hCaptcha checks, even when the user asks. On a hand-off for a check, Kudium brings the tab forward, moves keyboard focus to the check (Tab, then Space answers it; puzzles keep the provider's audio option), and resumes the AI by itself once two consecutive reads find the check gone, for up to 10 minutes.

While the AI waits for the person, that tab shows a small accent hand instead of its icon in horizontal tabs, and its group row shows a 6px accent dot after the name (hover actions may cover it). Both clear when the person resumes, answers or the check clears. ⌥⌘J (“Go to the tab where AI needs you”, customizable) selects that tab. Locked groups show no marker. Links to tabs that were closed since reopen them from Archive. `tabLink.where` gives “Group › Tab” in plain words for chat apps that cannot open `kudium://` links. A notification is shown only when Kudium is not the frontmost app and activity notifications are on.

Reviewed the chip and markers with the production stylesheet in light and dark (hidden Electron window). Hover was not captured in a screenshot. The end-to-end flow (detect on load and click, no-change note, hand-off focus, attention marker, automatic resume) is covered by `.erb/scripts/ai-human-check-smoke.cjs`, run with `background-electron.cjs`.

## Invalid website certificates
A page whose HTTPS certificate fails verification does not load. The warning page reuses the shared page-status layout: “This connection isn’t private”, the host, one plain sentence of risk, **Go back** as the primary action and **Try again** as a soft secondary. “Visit this website anyway” stays inside Details as a small ghost button, below a note that saved logins, autofill and site permissions stay off. The exception covers only the certificate shown, for that origin, until Kudium quits; addresses the browser chose itself (HTTPS upgrades) never get one. Reviewed in light and dark with production styles; `.erb/scripts/website-certificate-smoke.cjs` covers rejection, the exception and Electron 45’s deferred callback.

## AI follow-ups and the Activity page

- **Follow-ups are offers.** When finished work needs checking later, the AI ends
  its reply with one quiet "Add to todo" chip (`kudium://todo/new?title=&date=&tab=`,
  parsed by `src/browser/aiFollowUps.ts`). Clicking it is the consent: the todo is
  added to the tab's group with the tab link as its details, and the row shows
  "Open tab". At most one chip per reply; never a primary button.
- **Closing the loop.** `update_todo` completes, reopens or reschedules only
  AI-enabled todos. Ask first asks; other modes act and record it in the AI
  activity log. It never deletes todos.
- **Idle time.** With **Follow-ups and Today** on (Settings › AI), the assistant
  gets today's due titles, as data, and may mention one it could help with. External
  AIs get the same rule through MCP instructions and `list_todos.followUps`.
- **Activity is for outcomes.** Activity entries must say what happened and what
  to do next. Never add entries for steps, progress or what the chat reply already
  says: run receipts live in the AI activity log and audit log. A question alert
  names the question and disappears once answered.

## AI activity log: visibility instead of prompts
Fewer prompts are acceptable only when what the AI did stays easy to review. Each entry is one readable line (“Clicked “Pay””, “Opened shop.example”) built from tool names, visible control labels and host names, never typed text, scripts, commands or values. Details list who acted, how it was allowed (Automatic: Full access or trusted group, Approved by you, Earlier approval, No approval needed) and the result; raw JSON moves under “Technical details”. Sensitive actions that ran without asking carry a quiet gray “Auto” badge and have their own filter, “Done without asking”. Search covers summaries, agents, groups, tabs and sites; day headings stick while scrolling. The log is kept across restarts in an encrypted file (OS key, metadata only, no debug captures, latest 500 within the audit retention setting) and never written in private windows; Clear removes the file. Reviewed in light and dark with production styles.

## AI takeover visibility
Show Take control only while an AI task/tool is busy. An enabled, listening external AI server means it is ready for requests, not that AI is working, and must not display takeover by itself. Keep Resume external AI available when that listening server is explicitly paused. Completed work hides takeover again without hiding connection settings or changing the selected panel.

Verified the production sidebar in disposable Electron fixtures at 240px and 400px sidebar widths, light/dark, with idle external server, active external work, completed work, paused external control and focused actions. Sixteen visibility/layout checks confirm control presence and header bounds; fifteen sidebar recovery tests pass, including takeover/resume dispatch and removal after completion. Activity and MCP status updates are simulated; native takeover behavior is unchanged. Evidence: `docs/evidence/ai-takeover/`.

## Personal agent connections
- Put Hermes and OpenClaw quick setup first in AI Preferences → External AI. Users connect their existing local agent from one action; custom locations use a native file picker.
- Keep ports, transport selection, and configuration JSON behind an explicit manual-setup disclosure. Load the private configuration only while that disclosure is open, and clear it when closed.
- Reuse preferences cards, native-sized buttons, and `PreferenceHint`. Agent rows retain space between identity, status, help, and actions; move actions onto a second row only when the content area is extremely narrow.
- Distinguish configured settings from a verified running agent. Say “Configured,” give the reload/new-chat step, and never imply that the vendor agent was launched or authenticated just because its file was written.
- Preserve other agent settings and comments. Write private backups and atomic changes; replacing an unknown or user-edited Kudium Browser entry requires concrete native review. Show failures outside collapsed advanced settings.
- Use separate credentials per agent. Disconnect revokes that agent's browser access and cancels its active requests, while the remaining agents retain their grants. Existing browser permissions, group access and Take control apply to every agent.

## Assistant chat history
Place the chat-history toggle at the left of the Assistant/Tasks/Developer tab row. Open searchable history as a full-height sidebar at the left of the Assistant page, with New chat, Pin, and Close controls in its heading. Selecting or creating a chat closes history by default; pinning keeps it open across selections. Unpin restores automatic dismissal. Escape and Close hide history and return focus to its toggle. At narrow widths, overlay history to preserve composer width; at sidebar widths above 540px, pinned history docks beside the transcript. Remember pinning, history visibility, and selected page across reloads and browser restarts. Keep selected styling quiet, titles truncated with full hover text, keyboard focus visible, and delete actions separate from selection. Show a useful empty search state. Deletion uses the shared confirmation dialog and retains saved tasks and browser groups.

Each chat owns its transcript, text draft, browser-group scope, paused recovery checkpoint, and attachment associations. A new chat starts with clean model history. Allow history search during work, but require the current browser-control task to finish or Stop before creating, switching, or deleting chats. Keep history readable when its group has disappeared; retain the restricted scope and require choosing an available group before browser actions. Expired checkpoints cannot resume.

Encrypt local transcripts, drafts, and checkpoints using the OS-backed Electron storage service. If secure storage is unavailable or saving fails, keep chats in memory and show the storage notice. Preserve damaged saved history for recovery. Limit history to 30 chats and 100 transcript events per chat. Attachments share the existing eight-file/30MB runtime pool and remain associated with their chat; originals must be reattached after restarting the browser. Do not imply files persist with encrypted text history.

Reviewed the production sidebar and real main/preload IPC in a disposable Electron profile at sidebar widths 240px and 400px in light/dark. Twenty-four layout checks cover closed/open history, search, no matches, focused search, and busy controls. Inspected open, selected, search, empty, busy, and focused drawer screenshots, including narrow light/dark layouts. A deterministic local provider verifies isolated model history, retained drafts, blocked switching during work, and paused checkpoint switching/resume. Store and composer checks cover encrypted restoration, unavailable storage, write failures, corrupt-history recovery, deletion, and attachment catalog isolation. External-agent activity and actual OS authentication are not exercised by this fixture. Evidence: `docs/evidence/ai-conversations/`; repeat with `.erb/scripts/ai-conversations-smoke.cjs`.

Chat-history sidebar revision: verified selection/New chat auto-dismiss, pin retention, unpin auto-dismiss, and Escape dismissal in the production Electron fixture. Thirty-six layouts cover 240px, 400px, and 600px sidebar widths in light/dark, closed/open, search, no matches, focused search, and busy states. Reviewed narrow open light/dark and wide pinned appearance. Sixteen existing sidebar context/recovery tests, TypeScript, and targeted lint pass.

### Chat rows and naming
Place the history drawer flush with the AI panel’s inner leading edge; it must not inherit the surrounding composer’s 18px inset. Use an 8px horizontal history inset and 8px row inset so the title has room. Let the selection surface span the row. Hide Rename/Delete actions until row hover or keyboard focus; reveal them over the row's trailing edge with enough title clearance. Keep actions visible on touch devices. Keep long titles on one line with ellipsis and a full hover title.

Rename inline using the shared text field, Save and Cancel controls. Enter saves, Escape cancels editing without closing history. Names contain 1–70 characters and persist with encrypted history. Renaming does not switch chats or close the sidebar and remains available while a task runs. Generate a concise initial title from the first request using the configured Assistant model, without tools or page content. Bound naming to eight seconds and keep the prompt-based fallback when it fails. A generated title or user rename survives later requests; a late generation response cannot replace a user rename. External-only chats retain the prompt-based fallback when no built-in Assistant model runs.

Verified real inline rename persistence and initial-title generation with a deterministic local provider, plus narrow/wide hover action visibility. Reviewed 240px/600px hover and rename screenshots in light/dark alongside the 36 existing sidebar states. Store checks cover generated-title retention, user-rename precedence, restart persistence, and invalid names. Twenty-one store/sidebar tests, TypeScript, and targeted lint pass. The naming provider is simulated; real provider quality and touch-device rendering were not tested. Evidence remains in `docs/evidence/ai-conversations/`.


### Personal agent discovery guidance
Keep connection feedback brief and muted: “Configured” describes the saved setup; a short notice explains expected automatic discovery without claiming a verified agent connection. Explain gateway auto-discovery and conditional troubleshooting in the existing `PreferenceHint`, using shared agent metadata. Avoid restart-first instructions. Disconnect feedback should confirm immediate revocation without asking users to reload or restart.

Chat order is newest-created first and stays fixed when selecting, typing, receiving messages, or renaming. A new chat inserts at the top; deleting removes only its row. Store checks verify stable order across selection, draft saving, renaming, and encrypted restart. The rendered Electron fixture verifies pinned selection preserves the visible row order; the existing 36 light/dark, narrow/wide sidebar checks pass. Reviewed the wide pinned selected state after this change.

### Manual order, wider workspace, and temporary attachments
Double-click or double-tap a chat row to rename it inline; F2 provides the same keyboard action. Activate chats immediately on the first click. Delay only unpinned history dismissal for the double-click window; keyboard activation dismisses immediately. A second click must not repeat selection. Drag a row above/below another row to change order; Alt+Up/Down offers a keyboard alternative. Persist manual order and keep selection, messages, and renaming from changing it. Disable reordering while AI controls the browser or a search filters the list. New chats still insert at the top.

Raise the AI resize cap from 600px to 1,200px, retaining the 240px minimum and available-window constraint that leaves 248px for the browser. Preserve the saved width within the new cap. Pinned history continues to dock beside the transcript on wide layouts.

Keep context and attachment chips inside their originating user message, with bounded labels and wrapping at narrow widths. Context chips reuse reference handling. Store only file IDs/names/kinds and context IDs/names/kinds with encrypted transcript history; do not store original file bytes or image previews in these records. Originals stay in the bounded memory pool, expire after 24 hours (cleanup pauses during active AI work), and disappear when the browser process ends. Refresh expiry when a file is submitted again. Show this lifetime within the temporary-file disclosure and in the file chip's hover title. Labels remain as historical receipts after originals expire; reattachment is required to reuse expired files. Deleting a chat removes its transcript, context/file metadata, paused checkpoint, drafts, and associated original bytes. Explicitly saved Personal Data and browser groups remain independent.

Validated native mouse double-click renaming without unwanted selection/closure, rendered drag/drop handlers, order persistence, context/file receipts after renderer reload, deletion confirmation and loss of access to deleted originals, and 24-hour expiry. Thirty-one focused store/composer/sidebar/resize tests pass, along with TypeScript and lint. The Electron fixture covers 48 existing sidebar states at widths 240/400/600/1200 in light/dark, plus message asset chips and expanded temporary-file notices. Reviewed narrow and wide asset layouts. Drag/drop uses DOM DragEvents in the fixture; physical trackpad/touch reordering and full-browser window resizing were not exercised. Evidence: `docs/evidence/ai-conversations/`.
Expanded temporary-file disclosures retain their bounded scroll area. Verified and reviewed narrow scrolling to the Forget files action, including its full bounds, so the lifetime notice does not make cleanup controls unreachable.

### Remembered AI page layout
Persist panel open/closed state, chat-history open/closed state, pinning, selected Assistant/Tasks/Developer page, and prompt preview. Keep width persistence within the new resize limits. Restore an open AI panel with its sidebar mounted immediately, avoiding an empty open slot. Closing pinned history retains the pin preference but restores history closed; reopening shows its pinned state. New installations default to the panel/history closed and Assistant selected. Invalid or inaccessible preference storage falls back safely and does not stop chatting. Only layout flags go into this preference storage; sensitive chat data stays in encrypted main-process storage.

Verified history visibility, pin retention, explicit-close restoration, and selected Tasks page after real Electron renderer reloads, and reviewed the restored wide pinned layout. Eighteen preference/sidebar checks and TypeScript/lint pass; the existing 48 Electron layout checks pass. Panel visibility is covered by the shared preference hook remount test and production Main initialization; full-app restart was not exercised in this fixture. Evidence: `docs/evidence/ai-conversations/600-dark-restored-pinned.png`.

### Horizontal tab defaults
Keep the default URL action in the shared native tab context menu, next to Pin/Unpin, with no extra chrome controls or explanatory rows. Pinning captures the current URL; unpinning retains the saved default. Disable “Set current URL as default” when it already matches. Default URLs belong to individual horizontal tabs and must not be inherited by newly opened pages. On wake, defaults take priority over the last location. Unload Group clears navigation histories after successful unload, including already sleeping tabs; cancelling an unsaved-changes prompt preserves the live page and its history. Preserve cookies and browser-wide browsing history.

### Developer focus and hook freshness
The Developer group follows the focused browser tab, including when opening Developer after AI work, switching groups, and restoring the AI page. Pass focus from the browser page rather than retaining an independent group selection. Choosing a group in the Developer picker focuses that group through the existing browser selection flow. Clear page search when the group changes. Keep lock gates intact and never fetch locked or missing groups.

Fetch current saved hooks each time Developer becomes active. Broadcast site-settings changes from the shared main-process settings service to all matching profile libraries, so AI/MCP saves and edits in another browser window refresh the visible list. Hidden panels stop subscribing and fetch fresh metadata when reopened; stale requests cannot replace the current group's results.

Six Developer/sidebar-library tests and the disposable production Electron fixture pass. The fixture exercises saving hooks while hidden, reopening, changing focused groups, and saving while Developer is visible, with actual main/preload settings IPC. Reviewed 240px light and 600px dark list states; captures include both appearances at both widths. TypeScript and targeted lint pass. The fixture saves through the same site-settings service used by AI, rather than making a live model request. Evidence: `docs/evidence/developer-focus/`; repeat with `.erb/scripts/developer-focus-smoke.cjs`.

### Guided AI feedback and private input (November 2026)

When intent is ambiguous or an action needs user feedback, AI opens a focused dialog with up to five suggested answers and an editable answer. Choosing a suggestion populates the answer; Continue confirms it. Cancel ends that branch. Both built-in Assistant and external MCP clients use `request_user_feedback`. This is ordinary feedback, not a place for passwords.

For missing private inputs, `request_personal_data` opens a separate sandboxed local form. The current HTTPS website origin is prefilled and fixed. Requested names must match unique visible editable inputs; models cannot supply field values. The form explains the local filling boundary and offers an unchecked “Save in Personal Data for reuse” option. Models receive only an opaque record ID for `fill_personal_data`, never values. Temporary data stays in memory for at most 15 minutes and is removed after filling, Stop, chat changes/deletion, or window disposal. Filling is bound to the tab, exact URL and Personal Data scope. Explicitly saved data uses the existing encrypted vault and authentication flow. Filling never submits. Values entered through this route are treated as private and masked in website inputs.

The request UI uses native movable modal windows with system typography, clear labels, one primary action and restrained spacing. Pending requests are cancellable through Stop. Explanations identify the requesting task and website; ordinary chat and tool results contain no private form values. Feedback answers can return to the model; private forms cannot.

### Multiple page-filtered hooks

Keep legacy default code as “Default · All pages” so existing websites continue to work. Add up to 20 named hooks with an enable switch, path filter and Before load / After load / CSS editor. Only the selected hook is edited. Keep selection, page targeting, enable and settings in a compact wrapping toolbar. Rename and removal appear in Hook settings; page rules appear in an anchored Run on popover. Reuse shared Radix controls and typography.

Filters match same-origin URL pathnames, for example `/account/*` or `/checkout`; `*` matches any characters. Query and hash are ignored. Matching occurs on document load; single-page app route changes need a script listener. Default code runs first, followed by matching enabled hooks in saved order. Logs identify each named hook and stage. AI schemas and MCP guidance describe these rules. Review shows every hook and filter; notification grants bind to all sources and filters, so changes require renewed permission. Unloaded pages do not monitor.

Validation: `.erb/scripts/ai-input-hooks-smoke.cjs` renders production hook editor and private-input windows in a disposable Electron profile. Evidence in `docs/evidence/ai-input-hooks/` covers narrow/wide light/dark layouts, suggestion selection, secure field masking, Cancel and Stop. Reviewed narrow light and wide dark screenshots. Focused tests cover legacy config compatibility, anchored pathname matching, bounds, duplicate IDs, tool schemas and permission fingerprints. This fixture does not exercise a real provider-driven login or OS vault authentication.

### Calm hook targeting controls

Use progressive disclosure instead of a permanently expanded Name / Pages form. The hook selector carries identity, with a neutral plus action beside it. Show a compact page summary and a labeled enable switch; place rename/removal in Hook settings. Controls fit one row at standard widths and two rows on narrow windows, leaving code as the primary workspace.

New hooks target All pages. Opening Run on offers All pages or Selected pages. Selected pages start from the current page pathname and reveal Path is exactly / Path starts with plus a Page path field. Translate prefix matching to the stored wildcard internally; users see a website-and-path preview rather than needing to write wildcard syntax. Existing custom patterns remain editable. Invalid paths show an inline error and disable Save; never display a malformed URL preview. Use matching shared Select/TextField sizes and 12px gaps, preserve focus clearance, and keep explanations short.

Reviewed the production editor in disposable Electron fixtures at 360px and 820px, light/dark: collapsed toolbar, hook selector, open targeting and settings popovers, all-pages disclosure, exact/prefix rule menu, invalid/focused path, and pending-save footer. Checked page-mode conversion and defaulting to the focused page pathname. Existing Developer tests, TypeScript, lint and diff checks pass. Native window movement and real website hook execution were not re-tested for this layout change. Evidence: `docs/evidence/ai-input-hooks/`.

### Chat drawer leading edge

History uses the full AI panel leading edge rather than stacking composer padding, drawer padding and row padding. Keep the drawer at a 1px border inset and chat titles within 18px of that edge. Align the heading with the search field. Pinned history reserves its actual width plus a 12px composer gap; overlay history keeps a small trailing reveal. Preserve internal control/focus clearance and hover-only row actions.

The production Electron conversation fixture checks drawer/title offsets in its narrow/wide, light/dark layouts and covers empty/search/focus/busy, pinned and overlay states. Native screenshots are saved under `docs/evidence/ai-conversations/`.

### Immediate chat activation

Chat selection starts in the first click handler, with no gesture timer before activation. Use the double-click window only to delay unpinned drawer dismissal. A double click cancels dismissal and opens Rename without sending another selection; pinning or opening rename also cancels pending dismissal, including while the selection response is in flight. Keep rows available for double-click during a pending switch, while guarding additional selection requests. Selecting the already active chat is a no-op. Use the selected chat snapshot for paused state instead of a second status IPC request. Preserve drafts, attachments, history order and busy guards.

27 focused tests cover immediate selection, duplicate-click prevention, pending-response rename, pinning, keyboard dismissal, recovery and conversation persistence. Production Electron fixture measured first-click selected-state activation at 10.2ms with a deterministic local provider and small sample histories; this is not a latency guarantee for every machine/history size. The fixture also passed native double-click rename, draft/checkpoint switching, pinned/overlay history and 48 layouts in both themes at 240/400/600/1200px. Reviewed narrow/wide open and rename screenshots. TypeScript, targeted lint and whitespace checks pass. Evidence: `docs/evidence/ai-conversations/selection-latency.json`. Physical touch double-tap was not re-tested.


### Integrated browser header

Keep horizontal tabs above the location row on the shared window material. Use a 40px tab row and quiet selected fill, without an inset border. Place the add action after the tabs. In header placement, navigation sits before the address field; utilities and disclosed extensions follow it. The address field fills the available space with a faint neutral fill, system typography, and a left-aligned domain at rest. Focus reveals the full editable URL with a visible focus outline. Sidebar address placement retains its existing navigation.

Reviewed the running dark Electron app with extensions open, and disposable production AddressBar fixtures at 1000px and 400px in light/dark appearance. Twenty fixture checks cover default, focused full URL, expanded extensions, loading, empty/disabled, tab/add alignment and horizontal overflow. TypeScript and targeted ESLint pass. The fixture uses sample tabs and extension controls; native reload menus, site-settings dialogs, actual extension popovers, hover and native window dragging were not re-tested. Evidence: `docs/evidence/browser-header/`; repeat with `.erb/scripts/browser-header-review.cjs`.

### Three sidebar layouts

The main header owns the sidebar toggle so it remains accessible with expanded, compact, and hidden layouts. Clicking hides or restores the last visible layout; the native context menu and Shift+F10 offer all three choices. Store hidden visibility separately from the remembered expanded/compact mode. Opening sidebar utilities restores expanded layout. Hidden sidebar placement temporarily moves the address field into the header, retaining the user's normal placement preference. Keep an 8px left frame inset when hidden, matching the right side, and reserve macOS traffic-light space in the tab row.

Reviewed the running dark Electron app with sidebar hidden and compact, native three-choice menu, reopening compact layout, toggle alignment, traffic-light clearance and the hidden frame inset. TypeScript and targeted lint pass. Light/narrow appearance, app restart persistence and native window dragging were not exercised for this change.

In compact and hidden layouts, show a quiet group icon/name badge before the URL. Reuse GroupIcon, truncate long names and expose the full group name in its hover title and accessible label. Preserve the URL editing interaction. The badge updates from the focused group and disappears with expanded sidebar layout. Reviewed the running dark collapsed app and narrow light expanded-extension fixture. The 20 production address fixture states, TypeScript and targeted lint pass.

Compact footer controls use one centered vertical stack: System spaces, custom spaces and Create space share the rail center, with no asymmetric padding. URL group badges stay on a single line with ellipsis. Whitespace checks pass; live visual verification of this footer change was unavailable because the Electron screenshot call timed out. Light/narrow footer states were not reviewed.

### Group project linking

Developer offers one project folder per group and space, beneath the existing group selector. Start with a quiet Project folder prompt and Link folder action. Once linked, show the folder name and a truncated path with its full value on hover. Keep Terminal, Editor, and Repository as compact neutral actions; show Repository only when the local Git origin resolves to a web URL. Project options discloses Show folder, Change folder, and Unlink project. Unlink removes the association while preserving local files. Terminal opens the system terminal in the selected directory; Editor opens Visual Studio Code. Unavailable folders retain their identity and offer recovery through Change folder.

Folder selection uses the native chooser. Store links locally by group and space, separately from browser login profiles. Restrict IPC to registered browser hosts and their main frames; recheck group availability and lock access after asynchronous operations. Infer repository URLs without exposing embedded credentials. Avoid automatic command execution or server startup on linking.

Reviewed the production project component in an isolated Electron fixture at 240px and 420px, light/dark, with empty/linked, open menu, hover, keyboard focus, loading, pending link, unavailable-folder, absent-repository and error states. All 40 layout checks pass without horizontal overflow or clipped action controls. Twelve focused tests cover persistence, isolation, remote detection, cancellation, unavailable folders, unlink preservation, errors, stale group responses, host-frame validation and locked groups. TypeScript and targeted ESLint pass. The fixture uses sample group/page rows and simulated chooser/launch responses; actual OS folder selection, terminal/editor launching, and Windows/Linux behavior were not exercised. Evidence: `docs/evidence/developer-project/`; repeat with `.erb/scripts/developer-project-review.cjs`.

### Editor choices and embedded terminal

The project Editor action opens a compact menu of installed editors, marks the remembered choice, and offers Choose application for installations outside the detected locations. Detect known macOS application bundles in system/user Applications folders; Windows and Linux use standard installation locations and executable search paths. Launch the selected application directly with the linked directory, avoiding assumptions about VS Code or command-line launchers. Keep discovery/loading, empty and failure states inside the existing project section.

Terminal offers Open here and Open system terminal. Open here reveals a resizable bottom panel while the project/pages region scrolls independently above it. Use a native PTY with xterm for interactive input, ANSI output, Ctrl+C and resizing. Keep terminal sessions in the main process, separate from the renderer and browser-window lifetime. Hiding the panel, changing group, renderer navigation and closing a browser window retain sessions while Kudium Browser remains running. Stop ends a session, and Restart begins a new shell in the linked directory. End sessions when the project changes, access is locked, the group is removed, or the app quits. Bound retained output and validate all IPC input/resize requests. Keep header controls on one row, including stopped state at narrow widths; reserve keyboard focus clearance.

Verified installed editor discovery and a real Sublime Text launch with a saved preference in a disposable Electron profile. Native PTY checks cover cwd, command output, keyboard input through xterm, Ctrl+C, resizing and group isolation. Reviewed 44 Electron layouts at 240/420px and 640px height in light/dark, including editor/terminal menus, editor loading/empty/error, terminal error, open/stopped/focused panel and keyboard resizing. Fixed narrow stopped-label wrapping and internal IPC wording in errors, then repeated the affected error layouts. Four additional terminal layouts at 400px height also passed. Production build, TypeScript, targeted ESLint and 17 focused tests pass. Custom-editor native selection and Windows/Linux launching were not exercised; fixture group/page rows use sample data. Evidence: `docs/evidence/developer-tools/`; repeat with `.erb/scripts/developer-tools-review.cjs` (`--launch-editor` explicitly exercises the native editor launch).


### Persistent terminal tabs

Keep a compact, horizontally scrolling tab strip in the bottom terminal panel. Use short default names (Shell 1, Shell 2), a quiet running indicator, a New terminal button, one actions menu and Hide. Scroll the selected tab into view at narrow widths. Arrow keys, Home and End navigate tabs while retaining keyboard focus. Rename is available by double-click or the actions menu, using a shared TextField in a small dialog with Cancel and Save. Keep Clear, Restart, Stop and Close tab inside the menu; label a running tab’s close action “Close tab and stop process”. Hide retains every session.

Use the existing open-source xterm.js and node-pty for interactive shells, ANSI rendering, selection, clipboard input, shell history, Ctrl+C, scrollback and resizing. Each group and space owns up to eight terminal tabs; bound the application to 32 running sessions. Store tab identity, names, selected tab, panel visibility, height and the latest 128 KiB of output per tab in an atomic, owner-only local file. Persist metadata before acknowledging changes and batch background output writes. A newly opened browser window reconnects to existing processes while the app is running. After a full app quit, restore saved output and tabs as stopped, with a quiet Restart hint; do not rerun saved commands or imply that OS processes survived. Locking stops processes while retaining group settings; removing a group or changing its linked folder discards the corresponding terminal workspace.

Reviewed production components with real PTYs in disposable Electron profiles at 240px and 420px, 640px height, light and dark. The 44 layouts cover single/multiple tabs, the actions menu, rename dialog, renamed selection, hidden/reconnected panels, stopped/empty/restored states and shell errors. Backend checks exercise separate tab output, background completion while another group is active, renderer reload, native window replacement, disk restoration, and saved visibility/height. TypeScript, targeted ESLint, production build and 21 focused tests pass. Fixture group/page rows are sample data; clipboard shortcuts, full main-window integration and Windows/Linux behavior were not exercised. Evidence: `docs/evidence/developer-terminal-tabs/`; repeat with `.erb/scripts/developer-terminal-tabs-review.cjs`.

### Project breadcrumbs and saved scripts

Keep the linked project header quiet: a small folder icon, project name and home-relative directory breadcrumb. Each breadcrumb opens its folder; truncate intermediate names while retaining the project name and full-path hover titles. Use compact neutral toolbar actions for Terminal, Editor, Scripts and Repository. Preserve keyboard focus clearance and wrap actions at narrow widths.

Scripts lists saved commands under This project and All projects, with editing behind Manage scripts. Use a compact dialog with labeled shared fields for Name, Command and Available in. Keep code in a monospace command field, and retain common field heights and spacing. Offer Save and Save & run separately. Run opens a fresh terminal tab named after the command in the selected project's directory. It leaves existing sessions running. Global commands are available to every linked project; project commands belong to the group and its linked folder. Editing can change scope. Confirm global deletion with an explicit all-projects prompt. Keep failures visible with the entered command intact.

Store commands locally with atomic owner-only writes; resolve command identity and folder in the trusted main process before execution. Only user-triggered Run or Save & run executes a command. Linking a folder and restoring saved terminal tabs do not run scripts. Restrict breadcrumb targets to the linked directory and its real ancestors. Validate script names, command lengths and request shapes; recheck group access for every action.

Reviewed 52 disposable Electron layouts at 240px and 420px, 640px height, in light and dark: breadcrumbs and focus, script menus, empty/loading/error feedback, manager list, new/edit forms, scope picker, global deletion prompt, unavailable folders, Run, and Save & run. Fixed the narrow dialog overflow and repeated both widths. Layout checks cover disclosure bounds, associated native labels, matching field heights and reachable actions. Real PTYs verify project working directories, named terminal creation and saved global command execution. Thirty focused tests, TypeScript, targeted ESLint and production build pass. The fixture uses sample group/page rows and simulates folder opening; native Finder opening, full main-window integration and Windows/Linux behavior were not exercised. Evidence: `docs/evidence/developer-project-scripts/`; repeat with `.erb/scripts/developer-project-scripts-review.cjs`.

### Terminal height resizing

Make the top separator discoverable with a centered, quiet grab handle and a 12px drag target. Drag up for more terminal space and down for less; the pointer keeps its resize cursor while dragging. Allow expansion to most of the Developer tab, reserving 80px above the terminal instead of enforcing the previous 65% cap. Clamp the displayed panel to the current window while remembering each group's chosen height. Support arrow-key resizing, Home/End limits, and double-click reset to the default 220px. End pointer capture cleanly on release, cancellation or unmount, and save the final height rather than a stale drag value.

Verified real mouse drags in both directions, saved-height restoration after renderer reload, keyboard maximum size, default reset and cursor cleanup in disposable Electron fixtures. Reviewed 20 default/tall/short/focused/reset layouts at 240px and 420px in light and dark; the terminal and its separator remain inside the window. Existing terminal backend tests, TypeScript, targeted ESLint and production build pass. Full main-window integration and Windows/Linux were not exercised. Evidence: `docs/evidence/developer-terminal-resize/`; repeat with `.erb/scripts/developer-terminal-resize-review.cjs`.

### Project Files browser

Files is a compact neutral action alongside Terminal, Editor and Scripts. Reveal the browser inline only when requested. Use quiet folder breadcrumbs, folders first, single-click navigation, a small options menu and a scrollable file list. Show filtering only for folders with more than eight visible entries. Keep hidden files behind the options menu. Wrap actions at narrow widths, truncate long names, and preserve the full filename on hover. Closing Files returns keyboard focus to its action; changing groups resets the browser.

Selecting a regular text file opens a read-only, keyboard-scrollable preview with Back to folder and Open in editor. Use the preferred installed editor already chosen through the Editor menu. Keep folder/file reveal in the options menu. Empty, binary and large files retain a clear explanation and the editor action. Match the application's focus styling and let the embedded terminal remain reachable alongside the browser.

Resolve browsing paths in the trusted main process against the group's linked project directory. Reject traversal and links escaping that directory, recheck group access after asynchronous work, bound directory scanning to 2,000 entries and UTF-8 previews to 256 KiB, and always close directory/file handles. Render text as escaped content. Opening in an editor and revealing in the file manager are explicit user actions.

Reviewed the production project/Files components in 92 disposable Electron layouts at 240px and 420px, 640px height, in light and dark: collapsed/open/closed, folder navigation and internal links, filtering/no matches, text/binary/large/empty previews, hidden files, both file-options menus and checked states, loading/error/selection feedback, disabled editor controls, and simultaneous embedded terminal. Repeated focus and busy-state captures after fixing fixture capture timing and retaining pending IPC replies. Fixed a generic sidebar focus rule that clipped file-row outlines, and added an inset-outline assertion. Layout assertions check list/preview bounds, surrounding overflow and menu placement; close checks verify focus returns to Files. Eighteen focused tests, TypeScript, targeted ESLint and the production build pass. File browsing uses the real backend and disposable files; OS editor/Finder actions are mocked. Focus-outline captures force Chromium focus pseudo-states; close-button focus return is exercised directly. Full main-window integration, actual native application launches and Windows/Linux were not exercised. Evidence: `docs/evidence/developer-files/`; repeat with `.erb/scripts/developer-files-review.cjs`.

### AI panel dialog placement

AI and Developer dialogs belong to the AI panel. Portal them into its own overlay layer, with fixed positioning contained by that layer, so Electron's native webpage never covers part of the dialog. Center within the panel, dim its background only, retain scrolling in short panels and preserve Radix dismissal/focus behavior. Use the same scoped dialog content for Manage Scripts, terminal rename and shared icon pickers; other app surfaces retain their usual dialog placement. Keep script scope options in the same portal and use the panel as their collision boundary.

Keep shared text-field focus on the field wrapper, without a second outline on its inner input. Adapt the scoped icon grid and emoji-entry controls to the panel width. Verify the bottom actions at maximum scroll, including Save & run, deletion confirmation and Cancel.

Reviewed production dialog components in disposable Electron fixtures beside an actual native WebContentsView at 420px and 240px panel widths, in light/dark appearance and 640px/480px windows. Checks cover script management, new forms, open scope pickers and selected options, global deletion, loading/disabled, empty/error feedback, terminal rename and shared icon selection. Actual macOS window captures include the native webpage and confirm the dialogs stay visible entirely within the AI panel. Real pointer clicks select script scope; Escape dismissal restores pointer access. Additional focus captures force Chromium focus pseudo-states; layout assertions cover panel/backdrop bounds, popup collision, inner-input outlines, emoji control widths and reachable footer actions. Twenty-two focused tests, TypeScript, targeted ESLint and production build pass. Full application startup with the user's saved groups and Windows/Linux were not exercised; fixtures use disposable project data and local pages. Evidence: `docs/evidence/ai-panel-dialogs/`; repeat with `.erb/scripts/ai-panel-dialogs-review.cjs` (`--native`, `--focus` and `--layout` capture the focused native checks).

### Developer views and shared overlay handling

Keep group identity at the top of Developer, with the shared group picker and a quiet icon-only Manage group button that opens the existing group settings. Pages is the default content action; Pages and Files have an exclusive selected state ahead of Terminal, Editor, Scripts and Repository. File browsing replaces the page list, while the terminal remains a separate bottom panel. Remember each group's selected content view locally by group and space, including after window reload. Restore views without launching editors or executing scripts. Return to Pages when a linked project is removed or unavailable as an association.

Scope AI group/reference popovers, project/file/script/terminal menus and task context menus to the AI overlay layer, using it as their collision boundary. Shared wrappers preserve Radix focus, dismissal and ref forwarding. Global Radix dialogs and popovers outside that layer supplement the main window's explicit overlay flags: suspend native webpage views through the existing snapshot layout path while open, then restore them. Ignore tooltip portals, closed/hidden content and ordinary streamed content mutations.

Reviewed production DeveloperSidebar, project, Files, scripts and terminal components in 48 native Electron layouts at 240px and 420px in light/dark appearance, plus four global-dialog captures. The fixture includes an actual native WebContentsView and real PTYs, verifies exclusive views, group/window-reload restoration, group/file popup containment and global native-view suspension/restoration. Reviewed narrow Files with terminal, wide Pages/group picker, narrow Scripts dialog, editor menu and project-options captures. Thirty-six focused tests, TypeScript, targeted ESLint and production build pass. Fixture group/project/files data and settings dialog content are disposable samples; the existing main-window settings callback is wired and typechecked, but full application startup with saved user groups, OS launches and Windows/Linux were not exercised. Evidence: `docs/evidence/developer-navigation/`; repeat with `.erb/scripts/developer-navigation-review.cjs`.

### Developer segmented view control

Pages and Files share one compact segmented control: equal widths, a quiet rounded track, small matching icons and a raised selected surface. Use a white selected surface in light appearance and a slightly lighter neutral surface in dark appearance. Keep Terminal, Editor, Scripts and Repository in a separate action cluster. Pages/Files and the launchers share one non-wrapping toolbar row. Collapse launcher labels and arrows when their remaining width is at most 420px; collapse view labels when the toolbar is at most 296px. Keep accessible names and hover titles, with 32px-high actions and at least 26px widths at the smallest supported panel. Use a neutral group picker above the project identity and retain the icon-only Manage group action.

Arrow keys switch the two views with focus, Home/End select the first/last, and clicking the selected view retains it. Preserve remembered group views and file-close focus return. Unavailable folders disable Files and project actions while leaving Pages available. Reuse the project error formatter so page-loading failures show the readable message rather than Electron IPC details.

Reviewed production components beside a native Electron webpage in 76 interaction/state layouts at 240px and 420px, both themes, covering selection, hover, real keyboard navigation, disclosures, terminal coexistence, group/reload restoration, disabled, loading, unlinked/empty and page errors. Twelve final appearance layouts also cover 600px, 420px and 240px in both themes after adjusting the dark selected surface. Four error layouts verify the readable loading message. Equal segment widths/heights/baselines and panel overflow have layout assertions. Fourteen focused tests, TypeScript, targeted ESLint and production build pass. The fixtures use disposable group/project data and real PTYs; native launchers, user-profile startup, physical touch and Windows/Linux were not retested. Evidence: `docs/evidence/developer-header/`; repeat with `.erb/scripts/developer-header-review.cjs`, plus `--appearance` and `--error` for the final focused captures.

### Developer workspace height

Pages and Files use the remaining Developer height. Remove the inline Files list/preview caps in the workspace, stretch the file browser through its project section, and scroll the selected page list, directory list or text preview independently. Keep group/project controls above the content and the terminal as a bottom flex sibling. Opening or resizing the terminal reduces the selected view's space; hiding it restores the whole available area.

Clamp the displayed terminal height around the active view's actual controls and a small usable content minimum, rather than reserving only 80px for the entire header. Keep the preferred height saved so a larger window can restore it. Observe workspace/layout changes without observing terminal output mutations. Very short windows can scroll the workspace header away to reach the selected content while retaining the terminal.

Reviewed 48 native Electron layouts at 240px and 420px widths, 900px/640px/400px heights, in both themes: full-height directory lists and previews, Pages, terminal open/hidden, keyboard terminal resizing, and window resizing. Layout assertions verify the content reaches the workspace bottom, scrolling stays in the content at normal heights, and enlarging the terminal reduces its height. Twelve additional short-window captures scroll the workspace to verify content reachability. Sixteen focused tests, TypeScript, targeted ESLint and production build pass. Fixtures use sample files/group data and real PTYs; full startup with saved user data, actual file/editor launches and Windows/Linux were not retested. Evidence: `docs/evidence/developer-workspace-height/`; repeat with `.erb/scripts/developer-workspace-height-review.cjs` and `--short`.

### Library-backed project file tree

Use React Arborist 4 for the Files explorer, keeping Kudium Browser's neutral rows, small icons, shared controls and panel-scoped menus. Expand folders inline on demand; keep directory requests in the existing trusted project-files backend. Use Arborist's virtualization, arrow-key navigation, typeahead, range selection and Command/Control selection. Clicking a file opens the existing read-only preview; returning restores the mounted tree's expansion, selection, scroll and keyboard focus. Keep the tree fitted to the workspace and terminal split via ResizeObserver.

Show loading, empty and retry feedback inside expanded folders. After a retry succeeds, return selection to its parent folder. Filter loaded folders and descendants, disclose that boundary quietly, and show the filter once more than eight entries have been loaded. Preserve hidden-file controls and explicit editor/reveal actions. Refresh replaces the current tree and invalidates unfinished child requests. Bound the loaded cache to 10,000 entries in addition to the backend's 2,000-entry per-directory limit. File rename, move, drop and deletion are disabled in this browsing integration.

Reviewed 56 native Electron interaction layouts at 240px/420px in both themes, including inline expansion, empty branches, failure/retry recovery, escaped previews and focus return, loaded-tree filtering/no matches, real keyboard range selection, virtualized scrolling through 1,500 entries, menus and terminal coexistence. Layout checks cap mounted rows below 60 and match the tree viewport to its container. Twenty-eight additional layouts cover root empty/error/loading, delayed child loading and hidden files; twenty-four height layouts cover 900px/640px/400px windows with terminal open and hidden. Fixed duplicate focus outlines, faint disabled status text and selection remaining on the completed Retry row, then repeated the interaction captures. Twenty-five focused UI/backend tests, TypeScript, targeted ESLint and production build pass. The library itself runs in tests and native fixtures; filesystem responses use disposable sample data and terminal sessions use real PTYs. Existing backend tests verify project containment and escaping symlinks. Full startup with saved user groups, OS file/editor launches, physical touch and Windows/Linux were not retested. Evidence: `docs/evidence/developer-file-tree/`; repeat with `.erb/scripts/developer-file-tree-review.cjs`, `--states` and `--layout`.

### Responsive Developer project actions

Pages/Files and Terminal, Editor, Scripts and optional Repository share one 32px-high toolbar row. Keep the segmented view control compact and allocate the remaining width evenly to project actions. Hide launcher labels and dropdown arrows when their available cluster width is at most 420px. Below a 296px toolbar width, show Pages/Files as icons and reduce spacing so all six controls fit. Preserve accessible names, hover titles and the selected view. Use border-box button sizing to keep padding within each allotted width. Script errors occupy a row underneath the launcher buttons rather than displacing Repository.

Reviewed 90 native Electron layouts at 240px, 320px, 368px, 420px, 600px and 900px panel widths in light/dark appearance. Checks cover compact and labeled actions, hover, real keyboard focus, all three menus and dismissal focus return, plus unavailable projects and Scripts loading/empty/error feedback. Assertions verify that views and launchers share a row, launcher button widths match, and menus and content fit. Twenty-four additional native layouts verify the three-action configuration without Repository at 240px and 600px. Ten focused tests, TypeScript, targeted ESLint, production build, script syntax and diff checks pass. Evidence: `docs/evidence/developer-responsive-actions/`; repeat with `.erb/scripts/developer-header-review.cjs --responsive`. Full user-profile startup, physical touch, native launchers and Windows/Linux were not retested.

### Native-style shared browser dialogs

Use one neutral system-font treatment for shared confirmations, restart/error messages, extension installation and import reviews. Remove the generic purple badge and redundant app eyebrow; retain a small neutral permission icon and website identity where they convey context. Use a 16px semibold title, 13px readable body, restrained 28px buttons, a consistent surface and a simple trailing action row without a separate footer panel. Use system-like blue for affirmative actions and red for destructive actions. Keep full consequence text, escaped content, safe cancellation and scope responses.

Button keyboard focus uses a subtle surface change rather than an outer outline. Apply that treatment to in-app Dialog and AlertDialog buttons as well; keep field and disclosure focus visible. Size browser dialogs to the natural content, wait for the native sheet frame to exist before accounting for its inset, and preserve scrolling for long reviews. Reserve a usable content viewport for expandable permission explanations.

Reviewed 76 Electron layouts using actual production browser-dialog sheets and shared Radix Dialog/AlertDialog components in light/dark appearance. Native dialogs use standard 440px/540px widths and a forced 320px narrow review; in-app dialogs use 440px/320px windows. Checks cover removal, restart, error, website access, extension scope/permissions and imported pages/hooks; collapsed/expanded disclosures, scrolling to the final explanation, hover, keyboard focus, cancellation and Escape dismissal. Assertions check button outlines, bounds, footer reachability and the full standard removal explanation without scrolling. Nineteen focused tests, TypeScript, targeted ESLint, script syntax, diff checks and production build pass. No live group deletion, extension installation or import was performed; fixtures use disposable data. The OS-native website-permission fallback, native select popup, full saved-profile startup, physical touch and Windows/Linux were not visually retested. Evidence: `docs/evidence/browser-dialog-design/`; repeat with `.erb/scripts/browser-dialog-design-review.cjs`.

### Bounded AI composer controls

Cap the permissions, group and model triggers at 96px, 160px and 144px respectively. Give them explicit flex bases so the full group name cannot determine how the footer shrinks. Preserve at least 64px for the model and fixed 30px Add/Send buttons. Truncate trigger labels while retaining full names in hover titles and preserving accessible control labels. Below the existing narrow-panel breakpoint, keep permissions/group together and use a small model flex basis so Add, Model and Send stay on their second row. Keep existing picker behavior and selected context.

Reviewed 62 native Electron renderer layouts using the production AISidebar, GroupPicker and AI IPC with disposable long group/model names at 240px, 300px, 320px, 368px, 480px and 640px in light/dark appearance. Checks cover empty draft, keyboard focus, all three open pickers, and working/disabled controls with Stop. Assertions verify maximum widths, the model minimum, non-overlapping controls, matching Add/Send baselines, popup bounds and full hover titles. The working request uses a deterministic local provider and is cancelled. Script syntax, diff checks and production build pass. The OS attachment picker, no-key/unavailable layouts, saved-profile startup, physical touch and Windows/Linux were not retested. Evidence: `docs/evidence/ai-composer-controls/`; repeat with `.erb/scripts/ai-composer-smoke.cjs --controls`.

### AI chat group icon alignment

Keep the chat group identity within its centered 18px icon slot. Use the shared two-column grid for up to four distinct tab icons. Scale its cells to the slot without touching the label. Use the same centered slot for custom images, emoji and fallback icons; retain the larger shared group icons in picker results and other surfaces.

Eighty Electron layout checks passed at 240px, 300px, 320px, 368px, 480px and 640px in light/dark appearance. Assertions verify icon containment, matching icon/label centers, label clearance, existing control width caps and picker bounds. Captured states include selected stacked icons, keyboard focus, all three open pickers and working/disabled controls; image, emoji and fallback groups were additionally checked at 240px, 368px and 640px. Screenshot inspection covered narrow/standard controls, group menus, focus, disabled controls and the different identities. Production build, script syntax and diff checks pass. Dedicated hover, saved-profile startup, physical touch and Windows/Linux were not retested. Evidence: `docs/evidence/ai-composer-group-icons/`; repeat with `.erb/scripts/ai-composer-smoke.cjs --group-icons`.

### Browser migration

Keep installed-profile migration, password CSV import and existing bookmark exports distinct in Preferences. Profile and destination selectors use shared controls; data checkboxes retain explicit labels. Show counts before importing into new groups and readable partial-transfer feedback afterward. Password export guidance is collapsed; CSV previews never display credentials.

Reviewed 40 production-component Electron fixture layouts at 900px and 360px in light/dark appearance, including source/destination pickers, review/cancel, loading/disabled, errors, empty profiles, password result and completed group import. Eight native password-confirmation captures cover standard 440px and narrow 320px widths in both themes, focused confirmation and cancellation. No horizontal overflow was found in the settings fixture. Source data and backend responses are disposable samples; no real user profile, Keychain access, password-file chooser or live website sign-in was exercised. Evidence: `docs/evidence/browser-migration/`; settings fixture: `.erb/scripts/browser-migration-review.cjs`.

### Migration failure visibility and locked profiles

Show migration feedback immediately after its import controls, before Passwords, and bring new feedback into view without moving keyboard focus. Password-import feedback stays with Passwords. Strip Electron IPC wrappers from visible errors. Reviewed the changed feedback in the 40-layout migration Electron fixture at 900px/360px in light/dark appearance; regression checks cover readable feedback placement and scrolling.

Locked Chromium databases use a stable private temporary snapshot, including WAL/journal files, and remove it after reading. Verified the locked Arc Default history can be read using this fallback; no actual import or cookie transfer was performed. A SQLite regression verifies exclusive locks, large timestamps and temporary-copy cleanup.

## Clean Apple-style list items

When the user asks for “clean Apple design” for list items, use the Activity cards as the visual reference. Keep the layout compact, calm and easy to scan.

- Give each item one softly rounded surface with a subtle neutral background that differs from the main container. Use an 8px gap between items and approximately 12px internal padding. Avoid borders, divider lines and nested decorative containers.
- Use system typography: a compact medium-weight title, muted supporting text and a quiet timestamp. Align content to one left edge. Keep previews short and reveal longer content only when needed.
- Remove decorative icons and unnecessary controls. Keep meaningful unread indicators small. Show the destination or item type as a subtle neutral tag rather than a prominent action button.
- Make the whole item the primary action target. Clicking an Activity card opens its linked note, or its page when no note is linked. Preserve keyboard activation and a visible focus outline.
- Put secondary actions such as Copy and Delete in small, quiet icon buttons. Reveal them only when the item is hovered or contains keyboard focus. Reserve their space so the layout does not shift. Secondary actions must operate independently without triggering the item's primary action.
- Retain clear empty and error states. Check narrow and standard widths in light and dark appearance, including hover and keyboard focus. Reuse shared icon buttons and existing page spacing.

This is the preferred appearance for standalone list items. Keep existing split libraries and their selection/detail behavior where appropriate; do not change navigation or restore removed tab headers to apply this styling.

## Apple-style libraries and adding features
Use clean, simple, compact desktop layouts. Skills is the reference: one quiet command list, a selected detail pane, and a small + / − toolbar at the list's foot. Show instructions directly in system typography with generous line spacing; avoid repeating cards, badges, code boxes, or explanatory banners. Keep secondary actions neutral and place Edit Skill at the detail pane's foot. Adapt to a stacked layout before either pane becomes cramped.

Adding a feature opens a focused modal with a concise title, named fields, and fixed Cancel / Save actions. Keep advanced import choices in the + menu. Preserve drafts on failed saves, return focus on dismissal, and keep optional details out of the primary flow. Skills expose their /command in the library and in a compact AI composer picker; support arrows, Enter/Tab selection, and Escape dismissal. Enabled skills retain existing AI access rules and imported resources remain available for review.

Skills validation: 10 focused regression tests, TypeScript, and targeted ESLint pass. Selected library layouts were inspected in disposable Electron fixtures at 1080px and 480px, with light and dark appearances; the editor was inspected at standard width. Import dialogs, all transient/error/loading visual states, and the AI slash popup have not received a full visual audit. Live provider execution was not exercised. Evidence: `docs/evidence/skills/library-dark.png` and `library-light.png`.

The library pattern also applies to Spaces, Groups, Personal Data, Search Engines, AI Tasks, Developer Scripts, and AI Connections. Keep selection separate from editing: show readable details for the selected item and open the existing focused editor on demand. Never expose private saved values just by selecting a row. Preserve authentication, destructive confirmations, group inheritance, scheduling restrictions, and connection status. Plain preference switches remain grouped rows rather than split libraries.

Shared libraries support Arrow Up/Down, Home/End, automatic selection of newly added items, and a valid remaining detail after removal. Selected task instructions are shown directly; run history is disclosed on demand. Task and Personal Data initial-load errors have explicit retry actions.

Validation: the production-component Electron fixture captures all seven libraries at 900px/480px, light/dark, with selected details, second selection, focus, creation, and applicable empty/loading/error/disabled states. Overflow checks pass. The full Workspace Preferences fixture also passes at 1000px/760px in both appearances, including expanded bulk selection, confirmation, and removal. Visual review found and corrected the space footer and task/data load feedback; the recovery fixes were recaptured and inspected in both themes at 480px. All 28 focused library/editor/bulk regressions pass, including initial-load recovery. TypeScript and targeted lint pass. Menu/popover review passes at 900px and 480px in both appearances, including space icon/color pickers, creation pickers, search help, connection help/options, script deletion/presets, data access/editor disclosures, task history and More options, and workspace removal confirmations. Popup horizontal bounds were checked. The latest direct task instructions and shared task controls were recaptured and inspected at both sizes in light/dark. Native authentication, real agent connections, and actual script execution were not performed; fixtures use disposable data. Evidence: `docs/evidence/settings-libraries/` and `docs/evidence/workspace-preferences/`; repeat with `.erb/scripts/settings-libraries-review.cjs` (or `--recovery`, `--menus`, `--tasks`) and `.erb/scripts/workspace-preferences-review.cjs`.


## Personal notes
### One note, with tasks (current, 2026-12-16)
This replaces the older to-do, view-switch and formatting-popover rules below. A note
is a sheet: slim header, large title, dot-grid paper and no field boxes, also in the
Markdown view. Checkboxes are open circles in the text. A date follows its task in
small gray type; only days other than today get a tint, because most tasks are for
today. Hover or focus reveals the date control on undated tasks. Today uses the same
sheet, and puts a task's note and day on one small line. There is one New note action,
and checklist and table are buttons in every note. The group filter belongs to the
list, so it is hidden while a note is open. Style note controls from
`.notes-rich-editor` or `.notes-page`: `.ai-sidebar button` resets type and color.
Review with `.erb/scripts/notes-document-review.cjs`, which uses the real page with
in-memory notes at 300, 420 and 760px in both appearances.

Use the existing Assistant tool tabs and the shared chat-history sidebar frame. Keep history collapsible and pinnable. History always remains a left sidebar: beside the editor at wide widths and overlaying it at narrow widths. Never stack history above the editor. Start unpinned, close unpinned history on note selection or outside click, and show an explicit selected state only when the user pins it. Align history with the assistant panel’s left edge, without an extra outer gutter. Use the attached group’s name in note rows instead of “Group note”. The note title and body use system typography without bordered field boxes. Show formatting on selection or through Aa, and place group assignment, AI access, Lock note and deletion under the compact options disclosure. Reuse GroupPicker and the panel popover/dialog wrappers. Save quietly after typing pauses, keep errors readable, and preserve drafts across tool switches.

When Notes has no selected note, show the existing note list with search and creation controls. Reuse NotesHistoryList with the same subtle card styling for the landing page and sidebar. Hide the editor’s history toolbar when there is no selected note; put New note beside the landing heading. Use HistorySearchInput for both Notes lists and Assistant chat history; show the introductory empty state only when there are no notes.

Ordinary notes remain encrypted on disk but do not require Personal Data authentication. The user explicitly chooses Lock note to add protected-vault authentication. Show a lock indicator in the note list, clear sensitive content when the vault locks, and preserve ordinary drafts. Title browsing and autosave must not read or rewrite the entire note library.

Reviewed production NotesPage and the shared sidebar frame in disposable Electron fixtures at 240px, 368px and 640px panel widths in light/dark appearance. The 72-state review covers empty/selected notes, collapsed/open/pinned history, options, group picker, formatting, preview, selection focus, deletion confirmation, no notes and errors. A final confirmation review covers the shared panel dialog and its compact typography. Layout checks detect horizontal overflow, editor controls outside the pane and clipped history rows. Ordinary-note browsing records zero authentication requests in the fixture. Backend tests cover encrypted title-only storage, bounded autosave, optional locks, lock removal, scope, backup/restore and group cleanup. Actual OS authentication dialogs, full saved-profile startup, provider end-to-end execution, physical touch and Windows/Linux were not exercised. Evidence: `docs/evidence/notes/`; repeat with `.erb/scripts/notes-review.cjs` (or `--dialog` for confirmations).


### Visual note editing and shared history controls
Notes use a lazily loaded Tiptap editor, with Markdown as the saved format. Render headings, lists, inline styles and code blocks directly. Cmd/Ctrl+B and Cmd/Ctrl+I format selected text; standard undo/redo remains in the editor. Keep its selection and undo history across autosaves. Only subscribe the formatting controls to selection changes, rather than rerendering on every editor transaction.

Assistant and Notes share a compact history/new-item action cluster. Hide that cluster when history opens; the sidebar owns its collapse and new-item actions. Return focus to the history toggle on explicit collapse. Keep Aa and note options in the same quiet toolbar; selected-text formatting replaces Aa within that row, rather than covering the document. Fix the shared Radix ghost-button minimum width to match the intended 26px toolbar controls.

Validation: 40 focused tests, TypeScript and targeted ESLint pass. Notes were reviewed in disposable Electron fixtures at 240px, 368px and 640px panel widths in both appearances, including visual editing, formatting shortcuts, open/pinned history, formatting/options/group popovers, deletion, empty/error states and overflow checks. Shared AI history controls were reviewed at 360px and 620px window widths in both appearances, open/pinned/collapsed, new-chat action and dismissal. Full saved-profile startup, actual OS authentication and live provider execution were not exercised.

Notes body text defaults to 16px. Aa exposes compact decrease/increase controls (12–24px) and a size button that resets to 16px. Remember this reading preference across notes, panes and windows; it changes presentation without editing saved Markdown. Verify size changes and reset in the open formatting popover at narrow/standard widths in both appearances.

Font-size validation: seven existing note/preference regressions, TypeScript and targeted lint pass. The open Aa controls, 17px adjustment, remembered value and reset to 16px passed four isolated Electron runs at 240px/368px panel widths in light/dark (28 captures). Narrow light and standard dark captures were inspected. The combined multi-window fixture encountered renderer disposal; isolated runs completed successfully.

## Activity
Activity uses compact cards in its dedicated assistant pane. Use 13px titles, 12px one-line message previews, short timestamps and small unread dots. Give cards a subtle neutral background and an 8px list gap, without borders, dividers or decorative icons. Clicking a card opens its linked note, or its page URL when no note is linked. Show the destination as a subtle Note/Page badge and keep Copy link and Delete activity in quiet icon buttons. Show Copy and Delete only while the card is hovered or contains keyboard focus. Deleting an activity removes only the event, retaining its linked note. Events without a destination expand their message on click and collapse on a second click. At narrow widths, keep the source text accessible while omitting it visually to leave room for actions. Respect the shared sidebar inset instead of adding a second outer gutter.

Validation: 33 focused Activity/navigation tests pass, along with TypeScript and targeted ESLint. The running development app was inspected in dark appearance at 580px and 365px pane widths, including selected detail and keyboard focus. A disposable production-component Electron fixture captured collapsed/expanded, focus, all-read/disabled, empty and error states at 240px, 368px and 640px in light/dark appearance (42 captures); horizontal overflow checks passed. Narrow and standard screenshots in both appearances were inspected. Initial loading, native tooltip timing, live hook execution and external page navigation were not part of this visual review. Evidence: `docs/evidence/activity/`; repeat with `.erb/scripts/activity-review.cjs`.

## Assistant workspace name
Call the workspace “Assistant” in navigation, Preferences, menus and shortcuts. It contains Chat, Notes, Activity and Developer panes. Keep the individual pane names and existing sidebar toggles.

## Independent Assistant panels
Chat, Notes, Activity, Tasks, Developer, Email and the shared Panels page use the same compact header with 26px quiet icon controls. Keep Open in window and Dock panel back in Panel options. Dragging a docked grip, title or empty header space outside the browser or into the center of the website shows an Open in window preview. Existing toolbar buttons focus their floating window when that page is undocked.

All floating panels, including extensions and hooks, use independent windows with one 36px title bar. Keep the system window controls, title or picker, six-dot docking grip and Dock panel back icon in the same row. Built-in panels keep their own tools in this row and move secondary actions to Panel options when space runs out. Keep history and content below the bar. Drag the title or empty space to move the window. Drag only the grip to dock over the original browser at an edge or beside another panel. Escape cancels the drag. The system close control closes the window. Keep the extension’s own interface intact below the bar.

Move the existing content rather than recreating an editor or conversation. Drafts, undo history, selection, searches, scroll positions, and ongoing AI work must survive docking. DOM-dependent controls use the panel's current document for selection, dismissal, and popup positioning. Floating pages use the same theme, spacing, and shared controls as docked pages.

Closing a floating window hides its page and leaves its content safely docked for reopening. Dock back selects the page and opens Assistant. Remember floating placement and window geometry across browser restarts, including when the docked Assistant was closed. Floating windows belong to their browser workspace and close with it; they do not run a separate AI session.

Docking validation: 80 focused tests, TypeScript, and targeted lint pass. Disposable Electron fixtures exercise undock, dock back, close, placement restoration after reload, retained drafts, and real Markdown editor input for all five panel hosts. Reviewed docked, floating, expanded Activity, focused docking controls, and editor screenshots at 368px and 720px in light and dark appearance. Evidence is in `docs/evidence/assistant-panels/`. Live provider streaming and full Developer/Tasks workflows were not exercised in this review.

Header integration validation: 63 tests across Notes, Activity, sidebar recovery and pane toggles pass, along with TypeScript and targeted lint. Reviewed production Notes editor/sidebar screenshots at 272/400/672px and Activity docked/floating screenshots at 368/720px in light and dark Electron fixtures. Shared placement controls retain dock/undock, focus, close and draft behavior. The Chat, Tasks and Developer fixture uses placeholder content; their complete page headers and workflows were not visually reviewed in this pass.

Notes uses one persistent shared page header outside the editor and list content. Align its inset and top edge with the other Assistant headers. Open directly to the reusable notes list; do not auto-open the history sidebar or duplicate its header. Editor navigation, formatting, and window controls stay in that same toolbar. Reviewed landing, editor, and sidebar open/closed at 272/400/672px in light/dark Electron fixtures.

Developer page cards follow the clean-list pattern: one subtle neutral surface, 12px padding, 8px separation, aligned title and URL, and a small neutral hook-status tag. Remove decorative globe tiles and navigation arrows; the entire card opens its hook editor and retains keyboard/context-menu actions. Verified five Developer sidebar tests, TypeScript and targeted lint. Production list reviewed in disposable Electron fixtures at 272/640px, light/dark, covering hover, focus, disabled pages, hook statuses, empty and error states. Project-folder and terminal content were stubbed; live hook editing was not exercised. Evidence: `docs/evidence/developer-cards/`.

## Hook editor navigation
Show hooks in a persistent left sidebar beside their editor, rather than a dropdown. Include the default hook and every saved hook with its name, page pattern and enabled state. Use compact neutral cards, quiet selection, and a small Add button in the sidebar heading. Keep the Hooks sidebar for navigation. Put the selected hook's name, page targeting, enabled switch and settings button in one compact row above the editor. Rename and removal belong in the settings popover. Retain drafts when switching hooks, and preserve explicit Save/Run behavior. The sidebar remains beside the editor at narrow widths; stage tabs must remain reachable.

Validated hook selection, retained drafts, rename, removal, creation and save with five tests, TypeScript and targeted lint. Reviewed the production panel in disposable Electron fixtures at 400/1000px in light/dark, including default/selected/new hooks, disabled controls, settings and targeting popovers. Live hook execution and native file import were not exercised. Evidence: `docs/evidence/hook-sidebar/`.

Hook inspector refinement reviewed in production-component Electron fixtures at 400/1000px, light/dark, including selected/default/new hooks, disabled controls and the page-filter popover. Five hook-editing tests, TypeScript and targeted lint pass. Live hook execution and native imports were not exercised.

## Autofill sidebar

The isolated input picker uses compact borderless account rows with a clear title and saved value. Keep
source group names and AI @slugs in the row tooltip. Use one hover/focus background per row and
a 26px form-fill icon on hover or keyboard focus; keep title width unchanged.
Selecting a panel item fills after authentication and target validation, without
a second confirmation dialog. Preserve scope locks and never submit the form.
Run `.erb/scripts/autofill-password-choices-smoke.cjs` with
`KUDIUM_AUTOFILL_SUGGESTIONS_EVIDENCE` for light/dark normal, hover and focus
captures at normal/narrow window widths and explicit other-group form filling.

Autofill is content inside the existing SidebarPanels host. It uses its shared
panel picker, header, resize, dock, pop-out and close controls.
Include it in the shared Active panel picker for both Panels and extension
columns. In Panels it switches content inside that area. Extension pickers
reveal Autofill in the existing React Panels host, preserving native extension
content. Persist the built-in selection with the shared panel preference.
Group entries by source beneath each Suggestions/Saved items section. Use the
shared group icon, name and canonical AI @slug in each source heading, with
a separate Browser data heading. Search includes group names and slugs.
Search and current-page suggestions browse only Personal Data summaries. Item
rows keep full-width titles and account labels, with a transparent primary fill
button and the shared hover/focus action overlay. Keep other websites usable:
explicit selection fills after authentication, without a second confirmation.
Suggest matching URLs across unlocked groups, prioritizing the current group.
The group picker changes priority instead of excluding other data. Preserve existing vault authentication,
the main-frame field matcher and stale-target checks.

The production component was checked in disposable Electron fixtures at 368px
and 260px in light/dark, covering loading, normal, hover, keyboard focus, group
picker, search, empty, disabled, error and pending states (37 captures). The
fixture filled username/password fields in a real local Chromium form and
reused an item from another group and website without submitting or changing
its saved URL. Authentication and confirmation were simulated; personal accounts
and actual OS authentication were not exercised. Run
`.erb/scripts/autofill-panel-smoke.cjs` and set `KUDIUM_AUTOFILL_PANEL_EVIDENCE`
to retain captures. Target validation and stale/hidden UI behavior have focused
regression tests.

The shared Active picker is also checked at 368px and 260px in light/dark,
with both empty and extension panel catalogs, then with Autofill content inside
the same host. Run
`.erb/scripts/autofill-picker-smoke.cjs` with Electron and set
`KUDIUM_AUTOFILL_PICKER_EVIDENCE` to retain captures. Selection must display built-in content without native
activation, persist through the shared selection preference, and keep its picker.

## Restored Personal Data and Workspace layouts
Personal Data uses its original full-width saved-item table, with Add item and Import beside search. Groups and Spaces use their original full-width lists and directly accessible creation controls. Do not apply the generic split SettingsLibrary navigation/detail layout to these Preferences pages. Keep the Notes entry point and storage recovery behavior.

The restored layouts were rendered in disposable Electron fixtures at 620/360px for Personal Data and 1000/760px for Workspace, in light/dark appearance. Reviewed populated/empty records and group/space lists; Workspace selection and removal checks passed. Nine editor and bulk-action regression tests and TypeScript passed. Notes rendering, authentication, native import and picker popovers were not visually re-audited in this rollback.

## AI context window

Use one Context window selector in the shared model settings. Auto is the default;
there is no separate Manage context toggle. Save selections by endpoint and model.
Apple uses its fixed 4K window and native context adapter. Other providers use a
conservative 32K request budget in Auto; this does not claim or override an unknown
model's native capacity. Manual sizes set the request budget and, for Ollama, its
actual num_ctx option. Do not make network requests when opening the selector.

Context trimming runs automatically. Preserve exact system guidance, original and
latest requests, complete tool exchanges, discovery receipts, completed actions
and their results. Keep selected schemas intact and discovery reachable. If required context and
the full callable catalog cannot fit together, rank optional tools by the current
request while pinning discovery, current calls and exact-name discoveries. Full
capability families remain discoverable; never truncate a callable schema. Trim
older optional turns only when needed; never change canonical saved history.
Reserve output space and describe token budgets as estimates, since provider
tokenizers and image costs differ. If required context exceeds the budget, report
the limit and offer a larger window or a new chat rather than erasing action
receipts, fabricating a summary or repeating an action.

## External AI settings

Use one External control switch, with Resume only when paused and Retry only
after an error. Keep live sessions and saved client authorizations distinct:
Active sessions selects each connection's group; Paired clients sets permission
ceilings and revokes tokens. A ceiling never increases the active browser
permission. These controls stay visible without opening manual setup. Do not
repeat the Enable action in relay onboarding or the connection disclosure.

Keep the main setup command at full row width, with the shared hover/focus Copy
overlay instead of a button column that wraps it on narrow screens. Protocols, ports, certificates, relay
pairing and configuration JSON stay in the Connection options disclosure. Use
shared preference rows, GroupPicker, PreferenceHint and EmptyState. Hide empty
client authorizations instead of repeating the empty session state. Local and cloud authorizations reuse ExternalAIClientRow. Revoke
uses the shared hover/focus action overlay, keeps the name at full width and
stays visible while pending. Verify light/dark, normal/narrow, hover/focus and
pending states with `.erb/scripts/ai-external-settings-ui-smoke.cjs`.

Subscribe to live status events and load on focus only while the panel is active.
Never poll status or rescan agent installations on every tool event. Preserve
unsaved port edits and ignore stale initial status requests. The non-secret MCP
credentialRevision invalidates copied configuration after token resets; do not
keep stale credentials visible or expose a token in status metadata.

Cloud connection approval uses the shared AI access-mode labels: Ask first,
Standard and Full access. Select Full access by default, require the user to approve
the connection, and preserve explicit lower limits. The relay limit caps the shared
browser permission; Project tools separately enables remote files/scripts/terminals.
Do not silently change the browser mode or add another per-action permission gate.

Cloud relay keeps its title, live status and switch in one compact header.
Show the saved connector URL during reconnects and reuse the shared hover/focus
Copy overlay without shortening it. Project tools uses one switch and a hint;
hide empty connector lists. Device identity, public key, removal and the fallback
tunnel live in Connection details. Show Retry beside an interrupted connection,
and ignore command replies superseded by newer status events.

Relay waits must be bounded: 15 seconds for upgrade and protocol hello, then a
heartbeat deadline. Only hello marks the connection ready. Retry reuses saved
pairing, cancels stale socket work and preserves connector permissions. Resume
after sleep reconnects only when external control and the relay remain enabled.
Run `.erb/scripts/mcp-relay-restart-smoke.cjs` and
`.erb/scripts/mcp-relay-ui-smoke.cjs` with Electron for the real transport and
production UI checks. The fixtures use disposable credentials and state.


## One AI browser permission policy

Reuse `src/browser/aiPermissions.ts` for effective modes, client/relay ceilings
and browser-action review decisions. Full access automatically approves supported
in-scope browser actions even when the AI already has shared private context.
Do not add another website-consent store, checkbox or per-action override for it.
Saved-data disclosure/authentication, locked groups, explicit scope policy and
forced project/script checks stay in their existing owners. `chooseAccess` is
the only writer for the persisted browser mode. Requesting an already effective
mode is a no-op; requests above a client ceiling return an actionable explanation
without a futile global-permission dialog. Task-only chat access remains local
to that chat; external session rows show their actual capped mode and limit.

Read external action and run permissions through `aiExecutionAccessMode` and the
current client registry. Never copy a client ceiling into `taskAccessMode` or
restore it after a request. Changing a client limit cancels that client's pending
requests and old reviews while retaining its connection and other clients.

Runs never add a generic approval dialog. Ask first and Standard use concrete
page-action reviews through the shared policy; Standard may remember an actual
class/site approval within the run. Routine clicks and typing also reuse concrete
approval for the same website and controller session. Keep this memory on the
existing controller, using AIRunConsent, and invalidate it on authority, group,
recipient or private-data changes. Never share grants between AI sessions. Declaring classes, websites or groups grants
no permission. Upload, saved-data, shell, group-change, tab-close and cross-origin
reviews retain their concrete checks. Full access uses the same policy without
routine action prompts, including when private-data flags are present.


`ai-permission-policy-smoke.cjs` verifies the real main process with local MCP
clients and synthetic pages/files: repeated clicks and interaction/upload runs
produce zero reviews in Full access even with a persisted private-context marker,
including a new connection. It also verifies no-op mode requests, capped-client
feedback, concrete Standard upload review and persisted mode changes. Its native
review responses are stubbed; it does not use live accounts or a released app.

### Chat engine, provider and model controls

The chat model popover uses one aligned Engine, Provider and Model stack.
Reuse `AIProviderSelect` for Engine/Provider and the searchable `GroupPicker`
for Model. Keep the model catalog in its own bounded dropdown, not in the
settings popover. Preserve Direct API selections when switching engines.
OpenCode uses its connected provider/model catalog and own authentication;
retain Kudium's Rich responses and Group context controls, while omitting
ineffective direct-provider inference controls. See `docs/ai-engines.md`.

## First-launch tour

Use one illustration per chapter, with compact feature choices below it. Remove
category badges, floating icon badges, repeated counts and placeholder instructions.
Keep one title, one short introduction and the existing progress navigation.
Feature selection updates the preview and reveals details; opening a tool remains
an explicit action. Keep system setup optional and preserve save/error recovery.

Use local fictional illustrations, soft theme-aware surfaces and bounded opacity
and transform transitions. Respect reduced motion, including staggered children.
The header and footer remain visible while the chapter scrolls in small windows.
Reuse the shared setup actions and never enable an AI connector implicitly.
Verify all five chapters, expanded choices, focus and reduced motion with the
production stylesheet using `.erb/scripts/run-onboarding.cjs`.

## Cloud assistant connection approval

Reuse showBrowserDialog's scope selector for the shared AI access modes. Keep
Full access selected by default, with one Cancel and one Connect action on the
same footer row. Explain the selected mode using AI_ACCESS_MODES, without another
permission policy. The requesting assistant and return host remain visible; scope
and Project tools requirements belong in Connection details. No badges or multiple
competing Allow buttons. Selection descriptions reserve stable space and respond
accessibly without resizing the dialog. Preserve explicit lower modes, cancellation,
closed-browser checks and permission ceilings. Verify the real modal with
`.erb/scripts/relay-approval-ui-smoke.cjs` in both themes at 440px and 320px.

## Personal Data duplicate review and Autofill interactions

Review duplicates is an on-demand action beside Add item and Import in the shared
Personal Data toolbar. It reviews only locally owned records in the selected scope.
Reuse showBrowserDialog for record and repeated-field choices. Keep both and Finish
review preserve data; choosing a retained record combines additional fields and
notes while retaining its conflicting values. Never expose passwords in the review.
Exclude documents, payment records and records referenced by group customizations
or notification grants. Recheck the reviewed snapshot and scope before applying a
merge, and persist both record replacement and removal atomically.

Autofill suggestions lead with the saved value. Use a muted key for records
with a saved password and a field-specific icon for other suggestions. For a
saved form with one password and one public account identifier, show that
identifier on the password step. Keep individual labels for ambiguous secrets.
Keep useful website and group
identity in one secondary line; omit generic profile and Browser data labels. Clicking a login suggestion fills matching fields without submission;
the sibling Copy value control uses the shared row-action geometry and retains
full-width labels. Update prompts name the account, replacement fields and added
fields. Successful fills dismiss immediately, including partial fills. Never add
a completion dialog, Done action or success toast for visibly filled fields.
Keep actionable errors and genuine choices between conflicting values. Close
hides the picker until reload without asking another question; website Autofill
controls stay in the shared Site Settings dialog.

Run `.erb/scripts/duplicate-review-ui-smoke.cjs` for the production toolbar and
shared dialogs at 620/360px in light/dark. Set KUDIUM_DUPLICATE_REVIEW_EVIDENCE to
retain captures. `.erb/scripts/autofill-popup-placement-smoke.cjs` checks suggestion
hover/focus, pending copy, update prompts, simple profile labels and immediate dismissal at 700/360px, plus popup
geometry. Both fixtures use disposable records and simulated authentication.

## Pinned Panels navigation

The Panels host offers opt-in pinned page navigation beneath its existing header.
Keep one restrained horizontal row with neutral selected material, readable
labels and visible keyboard focus. Scroll horizontally at narrow widths; never
wrap or shrink labels to fit. Keep the panel picker and group picker together.
Pin controls reuse the shared row overlay and appear on hover or keyboard focus.
Unpin and reorder actions live in the lazy native context menu, avoiding repeated
close controls. Pinning must not load data or activate a panel. Preserve hidden
content and saved pin order when catalogs change.

Validation: 22 focused tests and TypeScript pass. The production-component
Electron fixture passes eight layouts at 260px/368px in light/dark appearance,
with empty and extension catalogs. A second rendered review verified quiet pin
controls, full-width row labels, focus outlines, horizontal scrolling, saved
order and reload restoration. Integration tests retain Autofill search and Recent
tabs scroll across switching. Targeted ESLint reports only the existing
`currentPage` effect dependency warning. Full installed-profile startup and live
extension providers were not tested; the installed app was not rebuilt.

Autofill simplicity review: 88 focused tests, TypeScript and targeted ESLint pass.
Production popup renders at 700px/360px in light/dark were reviewed twice for
simple profile rows, one-line group identity, hover/focus, pending Copy, immediate
partial-fill dismissal and update prompts. Close dismisses with one click;
website controls reuse Site Settings. Native authentication and installed-profile
startup were not exercised. The installed application has not been rebuilt.


## Held shortcut badges

Keep icons and labels visible. Holding Command reveals small badges at the
control's corner, never an icon replacement or a surface that blocks a button.
Show the remaining keys while Command is held, and keep full chords in tooltips
and accessibility metadata. Use `ChromeIconButton.shortcutAction` or
`ShortcutHint`, the shared binding registry and the existing action callbacks.
Badges must ignore pointer input, preserve focus/unread indicators and cause no
layout shift. See [Keyboard shortcut hints](docs/keyboard-shortcut-hints.md).

Overlap the lower-right corner by five pixels and show a quiet surface on header
buttons while teaching, keeping their icons and labels still. Use the upper-right
corner only at the window's bottom boundary. Do not move badges into separate
lanes. Keep unread counts visible at the upper corner and preserve the single
background contract for list rows.

Use the single cached native overlay above embedded pages, sharing production
badge styles with floating HTML panels. Review standard and narrow layouts in
light/dark appearance, hover, focus, disabled/pending states, customization and
modifier release from a focused native webpage. Keep narrow sidebar chrome in
two bounded rows so its feature actions cannot overlap the address controls.

Space search uses Command + Option + F. Keep the attached shortcut badge on the
existing search trigger and field, preserving label width and the independent
window drag handle. Repeated activation selects the preserved query rather than
clearing it. Reveal the current space sidebar when hidden or compact; keep the
current focus scope and leave Command + F assigned to find-in-page.

Space search and the command popup share group-name/alias matching. Tab selects
a group; subsequent input searches its tabs. Keep a compact back-to-all-groups
control and a single clear control at the trailing edge. Throughout the search session,
hide Focus/Add tab/Add group and the drag spacer, retaining More. Restore those
controls only when search closes; dismissing suggestions preserves input width.
Anchor suggestions to the whole heading so both edges match at every sidebar
width. Use the workspace floating glass material, bounded scrolling and compact
rows. Within a selected group, omit repeated group metadata. Hide the underlying tab
list and creation controls while suggestions are visible, retaining their state
and layout so they return on dismissal. Respect reduced
transparency and contrast preferences.

## Automatic group collapse

Appearance offers one Auto-collapse inactive groups row, defaulting to one hour. Presets, custom minutes, End of day and Never share the same select; disclose a minute input only for Custom. Collapse uses the existing group expansion model and preserves loaded pages. Protect active split-view groups, hovered/focused groups, favorites and locks. Reuse DeadlineTimer with the reminder scheduler, schedule only the next due group, and cancel on unmount or Never. There are no polling intervals, filesystem reads or IPC probes while waiting.

## Group connection and unencrypted pages

Group settings has a collapsed Connection section before Browser session. It edits the same per-login `profileProxies` and `profileInsecurePages` preferences as the main process uses; do not add a second store. Changes follow the session chosen in the dialog, name the other groups that share it, and are saved before tabs reload. The collapsed row shows the proxy type only when the group has its own. PAC URLs and browser-wide defaults stay in Preferences.

Check IP address runs only on request, through a separate in-memory session, so unsaved settings can be tested and no group cookies are sent. It contacts `browser.kudium.com`. Discard the result when the connection or session changes.

A custom proxy or PAC URL always restricts WebRTC to the proxy. Unencrypted pages default to HTTPS when available, returning to HTTP when HTTPS fails, has an invalid certificate, redirects back, or does not answer within six seconds. Ask before opening shows a status page with Go back as the main action; Continue anyway applies to that host and login until the browser quits. Local addresses and submitted forms are not changed.

Checks, from `apps/browser`: `node .erb/scripts/background-electron.cjs secure-navigation-smoke.cjs` and `group-connection-review.cjs`. Evidence: `docs/evidence/group-connection/`.
