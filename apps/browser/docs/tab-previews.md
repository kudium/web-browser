# Shared cached tab previews

Website logos reuse decoded PNGs from saved tabs with the same origin and login
profile, so new tabs can display a known logo immediately. The native resolver
also keeps up to 128 decoded site logos per Electron session and publishes a
cached logo before refreshing it. Private and isolated sessions do not share
this cache. Custom tab icons keep their existing priority.

Unresolved logos use a domain initial or a matching system emoji with a subtle
space-color tint. Internal pages retain a neutral globe. This fallback performs
no network request and uses the same AppIcon in tab previews, lists and search.

Enable **Preferences → Appearance → Preview tabs** to show page thumbnails above
tab titles and favicons. The setting defaults to off and applies to both
horizontal tab display modes. Popup-only modes keep their existing layout.
Pinned tabs receive the same preview cards, with title, media and close controls.
Existing scroll and dropdown overflow settings continue to apply.
Preview cards occupy a full-width row above a compact toolbar, so browser tools
do not crowd the previews. The same two-row layout applies in narrow windows;
cards retain titles, close and media controls, and the toolbar retains a window
drag area. With the address bar in the header, the address field, sidebar toggle
and browser tools share the second row. Narrow toolbars scroll instead of adding
another row.
When the sidebar is hidden on macOS, only the preview row reserves space for
window controls; the toolbar stays aligned with the webpage below.

Enable **Preferences → Appearance → Preview tabs on hover** for a small cached
preview beside individual vertical tabs or below horizontal tabs. This independent
setting defaults to off and works with horizontal preview cards disabled. One
delegated listener and one popup serve the workspace; a 180 ms hover delay avoids
flashing cards while moving across tabs. Leaving, clicking, scrolling, changing
spaces or opening another menu cancels the preview. Locked groups cannot reveal
previews, and multi-tab groups retain their existing group popup. Hovering never
activates a tab or requests a new capture. The popup reuses the shared native
overlay presentation so it can appear over an Electron webpage.

Previews show the last captured visible part of a page. The main process schedules
a capture 650 ms after load or reveal settles, and requests a refresh when leaving
a tab. A five-second per-tab cooldown avoids repeated work during fast switching.
No tab switch, menu opening or layout update awaits a thumbnail capture.

Horizontal tab cards and the Ctrl+Tab recent-tab switcher share the same main-process
`TabThumbnailCache`, `captureTabThumbnail` helper, workspace `useTabThumbnails`
subscription and `TabThumbnail` renderer. The horizontal preference changes only
the tab-strip presentation; it does not disable the cache used by Ctrl+Tab. Opening
the switcher reads existing frames and never requests screenshots of hidden tabs.

The switcher shows up to ten recent tabs in one row, or two even rows above five,
with the page name and group below each preview. Recent order is shared by all
spaces and kept between restarts (`kudiumbrowser-recent-tabs`; private windows
keep nothing). `main/tabNavigationKeys.ts` gives side panels and the inspector the
same Ctrl+Tab behavior as webpages and the window.

Only existing, loaded website views are eligible. The feature never opens,
reloads or restores a sleeping tab to obtain an image. Sleeping tabs retain their
last cached preview; unvisited tabs show a favicon placeholder. Popups and
minimized windows take priority over new captures.

The cache permits one native capture in flight, with at most 48 queued IDs and
48 cached images. Captures use a bounded viewport region of at most 2048 × 1152,
are resized to at most 320 pixels wide, and encoded as JPEG at quality 65. Each
encoded image is capped at 64 KiB and the cache accounts for at most 4 MiB of
JavaScript string storage. Native capture results taking longer than 1.5 s are
ignored. Electron does not expose cancellation for this call, so a slow capture
remains the sole in-flight operation until it settles; it cannot stall tab UI.

Images remain in memory in regular and private windows. They are excluded from
saved workspaces, disk persistence, cloud sync and ordinary browser-state IPC.
Only trusted workspace frames can subscribe to thumbnail updates. Profile and
origin identities prevent reuse for a different website or session; navigation,
group locking, tab closure, the last workspace subscriber leaving and window disposal invalidate
the relevant images and pending work. Evictions also remove renderer copies.

Tests cover cache limits, cooldown/coalescing, stale results, slow native calls,
subscription ownership and cleanup, shared consumer updates, profile/origin separation, fallback images
and preference persistence. After a production build, the macOS native UI check
uses disposable profiles and a local fictional site. The separate
`--tab-switcher-only` fixture verifies cached images with the horizontal preference
off, keyboard/MRU behavior and no hidden-page captures when the switcher opens.
It also checks the opt-in horizontal and vertical hover cards, shared image reuse,
unchanged tab selection, native overlay readiness and dismissal when disabled.
Full-size snapshots in `snapshotPresentation.ts` serve the separate purpose of
painting visible native pages and inspectors beneath overlays; they are not card
previews and are not reused as cached thumbnails.

```sh
node .erb/scripts/run-tab-switcher.cjs
```

Horizontal preview acceptance:

```sh
env -u ELECTRON_RUN_AS_NODE node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .erb/scripts/browser-ui-smoke.cjs --tab-previews-only
```

It exercises the real Appearance toggle, shared cache activity with horizontal previews disabled, page refresh,
sleeping tabs, pinned controls, desktop/narrow layouts and both address-bar
placements. Capture artifacts are local QA evidence, not product screenshots.
