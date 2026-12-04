# Website links stay in tabs

Website requests for new pages belong inside Kudium Browser. Plugin and extension windows retain their separate popup behavior.

- [x] Route HTTP/HTTPS website window requests into tabs in the source session and space.
- [x] Command-click opens a background tab without changing selection.
- [x] Foreground website window requests open a selected tab.
- [x] Prevent website requests from creating separate native windows.
- [x] Preserve the existing extension window creation path.
- [x] Keep the popup-blocking preference for unsolicited website requests, with wording describing tabs.
- [x] Reject unsupported schemes.
- [x] Verify routing with unit tests and an Electron desktop check using a native Command-click and `window.open()`.

## Compatibility boundary

This implementation opens HTTP/HTTPS destinations as independent tabs. It does not provide a child window object to the requesting page. Flows that open `about:blank`, write into a popup, or require `window.opener` messaging need further tab lifecycle support.

- [ ] Support opener-based website flows entirely within tabs, including blank child pages and form submissions, without permitting native website windows.

## New-page metadata

- [x] Use shared newPageTab construction for website window requests and context-menu link opening.
- [x] Initialize the title from the destination hostname and clear inherited favicon/custom title/position.
- [x] Preserve the source session and space without copying the source page identity.
- [x] Resolve actual title and favicon once the destination loads; lazy background tabs show the hostname until opened.
- [x] Unit routing assertions and Electron verification cover hostname placeholders plus a destination-specific title and PNG favicon.

## Consistent address navigation

- [x] Address entry and search navigate the selected tab regardless of destination origin.
- [x] Create a tab/session from the address field only when no tab is selected.
- [x] Keep explicit separate-session commands available.
- [x] Electron regression verifies cross-origin address navigation preserves tab count, session partition, selection, and back history.

## Temporary link branches

Expanded folder groups display multiple child tabs beneath their original source using a single nesting level. Links opened from a child appear alongside the other children under the original source, in saved tab order. No extra tabs are automatically closed or hidden. Preferences > Appearance > Nest opened links defaults on; disabling it restores a flat list without changing openers, sessions or tab membership. Native new-tab links and the website context menu participate; opening a separate group remains independent. Each branch can collapse. Its close button archives all still-related child tabs in one workspace update and selects the original source without reloading it. Archive/undo remain available. Closing a child independently retains normal tab behavior. Moved tabs and unrelated groups are excluded. Compact mode keeps the existing stack preview. This is a visual hierarchy, not a second session or tab store.

`parentTabId` persists the visual relationship separately from the live Chromium
opener. Explicit null means a user detached that tab. Existing opener-only records
migrate on read. Workspace continuity sync includes this parent and
`tabLinksCollapsed`; restoration clears the native opener while retaining the
visual relationship. Duplicating a group remaps parent IDs to its new tabs.

Drag a tab onto a container or the middle of a main row to nest it. Drop onto the
main list or a main row's edge to detach/reorder it. Context menus also provide
Nest under and Move to main list. These actions preserve tab IDs, URLs and login
sessions, reject cycles and stale/cross-group parents, and save through the shared
workspace path. The borderless container uses a faint tint of its parent website's
normalized primary color, falling back to the space accent. Its heading is quieter
than child rows, with a full-height collapse control and deeper child indentation.

The disposable `folder-tab-branch-smoke.cjs` fixture checks native row-height
alignment, borderless styling, single-level layout, reload persistence and
synthetic nest/unnest drop handlers using the production component and tab model.
It does not establish physical dragging or full-shell menu behavior.

## New-tab placement

Tabs opened by a website, its context menu or an extension are inserted immediately after their triggering tab. The New Tab palette uses the selected tab in its target group, and Duplicate retains the same placement. Placement uses the latest workspace list and updates saved positions in one write. A missing trigger falls back to appending. Placement does not invent an opener or change the destination session. Existing home and pinned tab display priorities remain in effect.
