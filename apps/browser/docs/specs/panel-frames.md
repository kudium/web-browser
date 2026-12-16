# Panel frames and page headers

Status: steps 1 and 2 implemented 2026-12-16. Steps 3 and 4 need their own
mockup and approval.

## Goal

Every content surface is the same object: web pages, Chat, Notes, Email,
Developer, Activity and extension panels share one frame on one tinted canvas.
Panels are separated by space, not lines, and each carries its own controls.

## Shared frame

| Token | Value | Replaces |
| --- | --- | --- |
| `--panel-radius` | 12px | 12px pages, 9px `.ai-sidebar`, 8px native sidebar panels |
| `--panel-gap` | 8px | 8px shell padding, 2px split divider |
| `--panel-header-height` | 36px | 32px `--assistant-page-header-height` |
| `--panel-edge` | one hairline plus one soft shadow | per-surface borders and shadows |

Native views cannot read CSS. Keep the radius and gap in one shared TypeScript
constant used by the renderer geometry, `electronBrowser.ts` and
`sidebarPanels.ts`, and verify that the CSS tokens match it.

## Step 1: one frame

- Apply the tokens to the page viewport and to every `AssistantPageHeader` host.
- Give each split page its own frame with a real gap. Remove `.split-divider`.
- Calculate page slots in one pure helper. `Main.tsx` currently repeats the split
  arithmetic in the native sync, the pane frames and the DevTools frames.

## Step 2: page header

- Contents: back, forward, reload, `site / page title`, site settings, page menu.
  In a split, add the drag grip, Remove from split and Close tab.
- In narrow headers, move Forward and Site settings into the page menu before the
  address truncates. Reuse `useHeaderOverflow`.
- Remove from split keeps the tab open. A single page shows neither control.
- Reuse `AddressBar`, `ChromeIconButton` and the existing commands. Clicking the
  address edits it in place. Do not build a second address or navigation model.
- Each header acts on its own tab, including when its pane is not focused.
- Unfocused headers fade their controls. Hover and keyboard focus restore them.
- Keep insecure-site warnings, loading and locked state at full strength. A locked
  group shows only `Locked group`, with no URL, title or page color.
- Add `page` to `addressBarPlacement` and make it the default. An explicitly saved
  Sidebar or Header choice is preserved. Both stay available in Appearance.

### Native corner constraint

Electron's `View.setBorderRadius` takes one radius for all four corners. The page
therefore keeps rounded top corners below its header. Tint the header from the
existing validated `themeColor` so the corners blend in, with a neutral surface
when there is no color. Keep text contrast at 4.5:1 or better. Never cover the
header with a transparent native view: cutouts still capture clicks.

### Implemented behavior

- `src/browser/panelFrame.ts` owns the radius, gap and slot geometry for both
  the renderer and native views. `.page-panel` draws the frame.
- A new tab beside a page opens a start page in its own panel with the address
  focused. An unused start page in the group is reused. A single page still
  uses the existing new-tab pop-up.
- Start, error and locked content meets its header squarely. Only native pages
  keep rounded top corners. Empty tabs are named "New tab", never `about:blank`.
- Page captures stay inside their own panel and never cross the gap. While a tab
  or page is dragged, one landing area shows where it will go.
- `BrowserNotice` is the one message above the page (saved-data lock, layout
  recovery, closed-group Undo and errors). It and Find share the panel radius,
  edge and gap. Do not add full-width strips in that position.
- Page header is the default for new profiles. Preferences are saved as a whole,
  so an existing profile keeps its saved Sidebar or Above tabs position.
- Below 641px, browser tools take a row of their own under the tabs in both the
  Page header and Sidebar positions.
- Check with `node .erb/scripts/run-browser-ui-smoke.cjs --page-panels-only`.

## Step 3: quieter shell

Remove resting fills from the sidebar, keep one selected state, and reduce the
top tool row. Mock up separately before implementation.

## Step 4: several pages side by side

- `src/utils/splitView.ts` holds an ordered list of panes with weights and one
  focused pane. Each page keeps at least 240px; up to six fit. Splits are not saved
  between launches, so there is nothing to migrate.
- `pageDropSlot` turns the pointer into a place: either half of a page inserts
  before or after it. When no more pages fit, a dropped tab takes over the page under
  the pointer. Drag a tab, or a page by its grip. The page menu also has Move Page
  Left/Right and Split With New Tab.
- Dividers resize the two pages beside them. Styles and native views follow the
  pointer once per frame; the weights are saved to state on release.
- Closing a page removes its panel. No other tab is pulled in to replace it.
- There is one tab strip per tab group. Pages on screen are marked `data-shown`;
  clicking one focuses its page, and clicking another tab replaces the focused page.
- Websites stay together in the middle. Side panels dock around them and cannot sit
  between two websites; see `docs/sidebar-panels.md` for moving panels.

## Affected behavior to verify

- Page captures, window mirrors, status pages, start page, DevTools docks, Find,
  website fullscreen, picture in picture and the AI virtual cursor use page bounds.
- Native window dragging, panel drag and drop, and compact or hidden sidebars.
- Resize stays coalesced to animation frames; headers add no polling or IPC.
- Light/dark, normal/narrow, hover, keyboard focus, loading, error, insecure and
  locked states in production styles, followed by the second design review.

## Minimized pages

Minimizing a split page keeps its tab open and moves it to a small tray at the start
of the top bar, as a page thumbnail with the site icon. The panel shrinks into its
thumbnail over 300 ms and grows back from it; reduced motion skips the flight. At
most five pages are kept (`src/utils/minimizedPages.ts`); the oldest returns to the
tab list only. Click restores the page to its place. The context menu also opens it
alone, removes it from the toolbar or closes the tab. At 420px and below, Minimize
moves from the page header into its menu. That menu always offers Manage Hooks.
