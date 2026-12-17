# Keyboard shortcut hints

Hold Command for 300 ms to reveal small key badges attached to the corners of visible
controls. Control is the equivalent on other platforms. Badges show the remaining
keys, such as `⌥D`; tooltips and `aria-keyshortcuts` retain the full chord. Icons,
labels, focus, click targets and unread indicators remain visible. Badges ignore
pointer input and never change button or row geometry.

Badges overlap the button's lower-right corner by five pixels, preserving the
icon and label. A quiet button surface during teaching makes ownership clear;
hover and focus strengthen that same surface. At the bottom of the window, use
the upper-right corner. Do not relocate badges into separate rows or move button
content to fit them. Unread counts retain their upper corner.

The shared `browser/shortcuts.ts` registry owns defaults, validation, display,
customization, import/export and native menu accelerators. Additional features
use Command + Option with mnemonic letters: P Panels, D Developer, A Activity,
E Email, N Notes, T Today todos and K Browser tasks. Chat retains Command + I,
and the Space sidebar retains Command + S. Todos reuse Notes' existing Today
navigation and scope. Browser tasks remain a separate feature.

Command + Option + F opens search in the current space. It reveals the sidebar
when hidden or compact, preserves the query and selects it when focusing the
field again. Command + F remains find-in-page. The search trigger and active
search field share the same configurable action and attached badge.

Use `shortcutAction="developer-sidebar"` on `ChromeIconButton`, or the optional
`shortcutAction` on `GroupPicker`. Other controls can place
`<ShortcutHint action="today-todos" />` inside the control and use
`useShortcutBinding` plus `shortcutPresentation` for tooltip/accessibility
metadata. Register actions in the shared dispatcher and reuse the control's
existing callback, validation and retained panel model. Do not add per-button
keyboard listeners, hardcoded key labels or a second preference store.

One controller owns each document, including floating React panels. Hold state
does not cause React commits. Shared preference subscriptions refresh only the
binding that changed. Registered anchors are measured on reveal; resize and
scroll work is coalesced to animation frames. No polling or feature/data loading
runs to reveal hints. Release, blur, navigation, visibility and disposal cancel
pending work. Repeated key-downs cannot repeatedly toggle a feature.

One cached, sandboxed, mouse-transparent native child window draws the badges
above embedded page views. HTML and native surfaces use
`browser/shortcutHintStyles.ts`. Native requests retain the existing trusted
main-frame and owning-window checks; labels and geometry are bounded. Versions
discard stale draws after release. Native page feature chords are consumed in an
isolated DOM capture, preserving modifier releases that native key-down
prevention can suppress. Native menus display the same bindings without
dispatching the captured chords twice.

Saved empty arrays remain unbound. Missing actions receive defaults only when
those keys are free, preserving older settings and exported snapshots.

Run `env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron .erb/scripts/shortcut-hints-smoke.cjs`
from `apps/browser` for production-component light/dark layouts at 1100/420 px,
badge bounds, retained drafts, hover/focus, pending controls, customization and
native webpage modifier/release behavior. Set `KUDIUM_SHORTCUT_HINTS_EVIDENCE` to
retain captures and measurements. The fixture verifies zero React commits during
reveal and one reused native overlay. Renderer layout and native paint timings
are separate measurements, not an app-wide performance guarantee. Full installed
profiles, physical keyboard layouts, live providers, and Windows/Linux visual
behavior need separate checks.

Space search has a Groups | Tabs switch. In Tabs, every open tab of the space is
listed below the field: Arrow Down and Arrow Up move through it, Enter opens the
first match, and Escape returns to the field. The rest of this section describes Groups.

Space search offers local groups and tabs from the current space and saved focus
scope, excluding archived and locked tabs. Type a group name or @alias and press
Tab to search within it. Arrow keys select a suggestion and Enter opens it.
Backspace on an empty scoped query returns to all groups; the group breadcrumb
does the same. Escape dismisses suggestions before clearing scope or search.
The command popup shares the same group matching and Tab completion while
retaining URL and web search actions. Suggestions are capped and computed only
while visible; highlighting reuses the existing matches and icon elements.
