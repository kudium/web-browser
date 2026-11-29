# Cached horizontal tab previews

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

Previews show the last captured visible part of a page. The main process schedules
a capture 650 ms after load or reveal settles, and requests a refresh when leaving
a tab. A five-second per-tab cooldown avoids repeated work during fast switching.
No tab switch, menu opening or layout update awaits a thumbnail capture.

Only existing, loaded website views are eligible. The feature never opens,
reloads or restores a sleeping tab to obtain an image. Sleeping tabs retain their
last cached preview; unvisited tabs show a favicon placeholder. Popups and
minimized windows take priority over new captures.

The cache permits one native capture in flight, with at most 48 queued IDs and
48 cached images. Captures use a bounded viewport region of at most 2048 × 1152,
are resized to at most 320 pixels wide, and encoded as JPEG at quality 65. Each
encoded image is capped at 64 KiB and the cache accounts for at most 4 MiB of
JavaScript string storage. Native capture results taking longer than 250 ms are
ignored. Electron does not expose cancellation for this call, so a slow capture
remains the sole in-flight operation until it settles; it cannot stall tab UI.

Images remain in memory in regular and private windows. They are excluded from
saved workspaces, disk persistence, cloud sync and ordinary browser-state IPC.
Only trusted workspace frames can subscribe to thumbnail updates. Profile and
origin identities prevent reuse for a different website or session; navigation,
group locking, tab closure, disabling previews and window disposal invalidate
the relevant images and pending work. Evictions also remove renderer copies.

Tests cover cache limits, cooldown/coalescing, stale results, slow native calls,
subscription ownership and cleanup, profile/origin separation, fallback images
and preference persistence. After a production build, the macOS native UI check
uses disposable profiles and a local fictional site:

```sh
env -u ELECTRON_RUN_AS_NODE node_modules/electron/dist/Electron.app/Contents/MacOS/Electron .erb/scripts/browser-ui-smoke.cjs --tab-previews-only
```

It exercises the real Appearance toggle, disabled capture counts, page refresh,
sleeping tabs, pinned controls, desktop/narrow layouts and both address-bar
placements. Capture artifacts are local QA evidence, not product screenshots.
