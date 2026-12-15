# Space focus and search filters

Use **Focus group** or **Focus collection** in a sidebar context menu to show
that selection. The filter button beside the space search lets you select
multiple groups and collections. The search title shows `Focus · Name + N`; the focus button uses a simple
autofocus icon without a separate count bubble.

Focus hides favorites and unrelated groups. It also reveals included unpinned
groups, regardless of the normal unpinned visibility preference. Collections
retain their headings; an individually selected group retains its collection
heading too. Collection previews, including compact-mode popups, respect the
same scope. Context-menu Focus clears an existing text search so the chosen
content is visible. Changing the filter preserves the text search.

Search operates within the selected scope. Clearing search text keeps the
scope. **Show all** in the picker and **Exit focus** below the group list clear
the scope. The bottom controls remain available during search: **Add tab**,
**Add to focus**, and **Exit focus**. Compact mode presents these as icon
controls with accessible labels and tooltips. The focus footer uses three compact, left-aligned icon buttons with tooltips. The
search filter appears on search-bar hover or keyboard focus; footer actions
appear on space hover or keyboard focus. Both remain visible while their
picker is open. Touch devices keep them visible.
Visibility uses opacity without moving the surrounding rows. Duplicate header
creation controls are hidden in focus mode. The footer is
one compact row without a separator line; its More menu contains Tidy and Clear in normal mode. Clear
asks for confirmation and rechecks group membership and protection before
archiving. Add to focus uses the same
picker and offers **New group** through the existing group editor.

New groups created through the editor while focusing are added to the scope.
Add tab targets the current group when it is included and unlocked, otherwise
an included unlocked group. If no group is available, it opens the group
editor instead. Selecting a collection includes its future groups. An empty
existing collection remains selected with an empty state and creation controls.
Deleted, moved, favorited or archived group selections are pruned. Deleting a
selected collection removes that selection; when none remain, focus exits.

Focus is temporary, window-local UI state, independently retained for each
space until the window closes. It does not modify saved workspace data,
collection membership, pinning, group protection or browser sessions. Entering
focus does not select or reload a tab; an already-open page can remain visible
even if its group is outside the sidebar scope. Exiting restores the prior
sidebar scroll position and saved collection expansion state.

## Implementation and limits

`utils/spaceScope.ts` resolves membership using sets in linear passes over
space-local groups and collections. `useSpaceScope` owns selection and stale
selection cleanup. Main reuses that projection for rows, search and collection
previews. Searchable live tab metadata is memoized independently of the query,
so each keystroke does not rescan the entire workspace.

`SpaceScopePicker` reuses `GroupPicker`'s search, keyboard handling, native
popover presentation and a 100-result rendering limit. GroupPicker's optional
`values` enables multi-selection without changing existing single-select
consumers. Picker options are built only while it is open from existing local
metadata. Opening the picker does not load sites, request authentication or
write workspace data. The list asks users to search when more than 100 results
match; it does not render every row in a large space.

Tests cover multi-selection, picker creation/closure, scoped search, membership
changes, stale selections, per-space and per-window independence, compact-group
regression and resolution of 20,000 groups. These are renderer/unit checks,
not a guarantee of native interaction latency on every machine.

## App footer Quick access

The downward caret beside the space switcher opens the custom **Quick access** popup,
without adding another footer control. Its first section offers New Tab, New Group, New Collection, and New Space.
The second offers New Note, New To-do, Today’s To-dos, and Start New AI Chat. The footer
context menu shares the same creation entries.

The popup also shows up to ten recently used open tabs, newest first, using the
same window-local MRU list as Control+Tab. It shows the current space and favorites;
in Focus mode it shows only included groups. Archived, closed, unloaded and locked
tabs are excluded. Closing a tab removes it from the list; this is not the persistent
browsing-history database. Selection rechecks current metadata and switches to the
existing tab without duplicating or navigating it.

Popup contents and the MRU lookup are built only while open. Opening performs no
history IPC, screenshot capture, remote favicon requests, workspace reads or saves.
Cached image data and built-in icons are reused. `PanelDropdownContent` supplies
shared native-view overlay handling, collision sizing, Escape dismissal and Radix
keyboard navigation. The popup scrolls in small windows and holds the hover sidebar
open while in use. Switching spaces closes it. Creation actions run after selection.
Notes and to-dos use the current included group when focusing, otherwise an
available group in the selected space, with browser-wide scope when none is
available. Selection rechecks live group metadata and locks. New collections
join focus automatically, as new groups do.

Sidebar actions use a tokenized request on the existing retained host. Notes
reuse their editor's save-before-create behavior and process each request
once after loading. Today opens the existing daily to-do view. New chat reuses
the conversation controller, preserving the previous draft. It waits for
restored task status and reports when a running task, attachment or queue
prevents creation; it does not start another chat later in the background.

Expanded groups do not open redundant hover previews, and keyboard arrows
expand/collapse inline folders. Group icons reuse indexed group tabs rather
than scanning every workspace tab per row. Address, search and tab keyboard
focus indicators use neutral colors.

## Folder reveal response

Folder tab lists reveal at their full height immediately, with only a short
opacity fade and caret rotation. Collapsing removes their layout immediately
while retaining the mounted content and inert accessibility state. Collection
height changes likewise do not interpolate the grid on each frame.

`useGroupExpansion` keeps the visible toggle local, waits 180 ms after the last
toggle, then coalesces persistence through the existing workspace save path in an
idle callback (500 ms deadline). The fallback waits for a frame and following task.
This settling delay applies to persistence, not opening the list. Cancellation,
lock/scope checks and external workspace changes still take precedence.

Group and tab rename gestures share `useRapidDoubleClick`: only a primary-pointer
pair within 250 ms on the same target can rename. Slower pairs that still qualify
as an OS double-click keep their normal toggle/selection behavior. Single clicks
are never delayed, and keyboard/context-menu rename remains available.

Todo text stays lightweight until editing. Shift+Enter adds a new line when creating or editing a task. Alt+Enter on a task title opens the shared Markdown editor, including normal formatting shortcuts such as Command/Control+B. Enter adds a new task or saves a plain title; leaving the rich editor saves its Markdown and a plain title for search.
