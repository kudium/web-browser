# Hook appearance and decorations specification

Status: included in stable version 1.0.32 and later. Website deployment is separate.
These APIs are lifecycle-hook APIs, not worker Hook Actions.

For browser-wide and per-space visuals that persist independently of page
navigation, see [Persistent workspace appearance](specs/workspace-appearance.md).
Its setup API reuses the visual declarations below.

## Ambient colors

Open Space settings → Customize → 3D ambient. New Spaces start with 3D ambient and smooth transitions enabled.
Choose intensity, smoothing and the surfaces to tint. With all surfaces unchecked,
hooks can still use the signal. Website color and the saved theme remain the fallback.

Page lifecycle hooks can read `context.ambient.current` and subscribe to changes.
A non-null sample is frozen and contains `left`, `center` and `right` hex colors,
`brightness` from 0 to 1, and `source` of `video`, `image` or `canvas`.
The editor example **Ambient light and dark controls** switches native controls
using two brightness thresholds. For a music player, a hook could tint a custom
player from readable album art. The API provides no audio samples or playback privileges.

```js
function update(sample) {
  if (!sample) return document.body.style.removeProperty('--album-color');
  document.body.style.setProperty('--album-color', sample.center);
}
update(context.ambient.current);
const unsubscribe = context.ambient.onChange(update);
context.onCleanup(() => update(null));
```

Use After load for this example. Call `unsubscribe()` to stop early. The hook
runtime automatically releases listeners on cleanup. Workspace setup and worker
actions have no page signal. Workspace hooks can style Kudium without enabling **Allow page hooks to customize appearance**. That setting lets active page hooks override a configured Space theme.

Only the focused pane of the active window samples its own top-level media.
The sampler checks a few points near the center of the viewport. Hidden or
private windows, reduced motion, protected video, cross-origin restrictions and
unavailable media can all produce `null`. Sampling uses an origin-clean 12 × 6
canvas at most four times per second, backs off after costly reads and skips
unchanged frames. Updates are best effort and unsuitable for audio timing.
Only space settings sync. Neither pixels nor palettes are written to the theme.

Run `node .erb/scripts/background-electron.cjs ambient-smoke.cjs` from
`apps/browser` to check the controls, playback and page lifecycle in Electron.

## Appearance

```js
await context.appearance.set({
  target: 'frame',
  background: { color: '#243b38' },
});
await context.appearance.set({
  target: { panel: 'assistant' },
  background: { gradient: { angle: 135, colors: ['#243b38', '#182725'] } },
  borderColor: '#45645f',
  borderRadius: 12,
});
await context.appearance.reset();
```

Targets are `frame`, `panels`, or `{panel: 'assistant' | 'notes' | 'activity' |
'tasks' | 'developer' | 'email' | 'panels'}`. Chat's stable API id is `assistant`.
`set` patches supplied properties for this hook and target. Omitted properties
remain unchanged. Background patches merge color, gradient and image fields.
`reset` removes only the calling hook's appearance. Overrides are ephemeral,
scoped to the owning window and originating tab group, and follow first
publication / hook execution order. A later hook wins conflicting properties;
updates retain that hook's precedence. Removing it reveals earlier overrides.
Effects are owned by their originating tab. A global lifecycle hook runs per tab;
use a specific page/route when you want one decoration rather than one per tab.

Background colors and border colors accept six- or eight-digit hex values.
Gradients accept an angle from 0 to 360 and two to four hex colors. Images use
`background.image: {asset, fit?: 'cover' | 'contain', opacity?: 0..1}`.
Assets are embedded raster data URIs, with PNG, JPEG, WebP MIME and matching
file signatures, at most 256 KiB each and 2048 × 2048 decoded dimensions. GIF, APNG and animated WebP are rejected; use a preset or script for animation. SVG, filesystem paths, remote URLs,
arbitrary declarations, selectors and imports are rejected. A background image
does not request network access. The gradient layer is above the image layer.
Radii are 0–24 pixels and apply to panel surfaces, not browser frame geometry.
Native hook output and React panels receive the background. React styling paints
the full browser-owned panel surface, including its header and content insets;
inner content stays transparent so gradients and images are drawn once. The same
surface follows right/bottom docking and pop-out/redock transitions. Third-party native
extension contents and external webpages keep their own document styling.

## Decorations

```js
await context.decorations.add({
  id: 'cat',
  target: 'space',
  asset: 'data:image/png;base64,...',
  size: { width: 64, height: 64 },
  position: { anchor: 'bottom-right', offsetX: 16, offsetY: 16 },
  animation: { preset: 'hop', durationMs: 1800, repeat: true },
});
await context.decorations.remove('cat');
await context.decorations.reset();
```

Adding an existing id replaces that hook's decoration. IDs are independent
between hooks. Width/height are 16–256 pixels (default 64), offsets are 0–64.
Anchors are top-left, top-right, bottom-left and bottom-right. Presets are hop,
float and wander; duration is 500–30000 ms. Repeat defaults to true. Decorations
stay inside the sidebar space area, below navigation and above the footer.
They never capture clicks or keyboard focus. Image decorations sit behind
content; scripted decorations hide if their rectangle intersects a button,
link, input, select, textarea or tab. If the bounded control scan exceeds 256
targets, scripted decorations stay hidden. This is conservative by design.

## Reusable idle-cover overlays

The shared **Decoration: mischievous cookie cat** example is a Three.js scene using a
reusable overlay option. The character is ordinary hook source, not a special
browser implementation. Examples are copied into user source: load the updated
cat example and Save & Run to replace an earlier hamster copy; restarting does
not rewrite custom hooks:

```js
await context.decorations.add({
  id: 'space-snacker',
  target: 'space',
  renderer: 'webgl',
  overlay: { idleMs: 4000, stepMs: 2800 },
  size: { width: 128, height: 128 },
  position: { anchor: 'bottom-right', offsetX: 8, offsetY: 8 },
  events: ['overlay-changed'],
  script: `
    scene.on('overlay-changed', value => {
      // {attention:boolean, progress:0..1, step:0..24, concealing:boolean}
      // Animate your character with Three.js or canvas here.
    });
  `,
});
```

`overlay` also works with raster and canvas decorations. It waits while the
pointer/focus is away from the sidebar, then gradually paints small slices over
the visible tab/favorite regions. It covers one slice per `stepMs`, with a
1600 ms reveal animation and a maximum of 24 bites. The cat waits four seconds, nibbles every 2.8 seconds and fattens gradually.
It has pointed ears, whiskers, a swishing tail, paw steps and a collar. Cookies
have broken bite edges and chocolate chips, with falling crumbs and a small
mess near its paws. On return it randomly looks innocent or bows
and offers an apologetic cookie. Between meals it randomly walks,
scratches, stretches, blinks, naps, peeks or chases a crumb. Its Three.js animation schedules frames only during short reactions.
`idleMs` accepts 1000–30000 (default 4000); `stepMs` accepts 2000–10000
(default 2400). One content overlay is allowed per window.

The cover reconstructs browser-owned background paint at the same coordinates,
including solid colors, normal gradients and raster backgrounds over an opaque base. It copies only
its own generated background layers. It never copies sidebar markup, captures
page pixels, modifies tab/list opacity, transforms or pointer events, or sends
names, icons, URLs, account information or list geometry to the scene.
Search, navigation, footer controls and outgoing snapshots are excluded.
The scene receives only attention and normalized progress, through the existing
sandbox event bridge. Existing scene size, WebGL, asset and output
quotas apply. Scripts cannot choose app selectors, cover targets or background
CSS, or send commands back to the application.

Pointer entry/down, keyboard focus and scroll remove cover pixels synchronously
before interaction; the real content was always in place. Resize, content or
paint changes, drag, reduced motion, lack of hover, compact/hidden sidebars,
inactive groups/windows, browser dialogs and source cleanup/reset remove the cover.
Observers are scoped and timers stop when the finite sequence ends or cancels.

A clipped character, crowded controls, unsupported blend/filter/fixed-background
paint, or translucent backdrop blur cannot be disguised reliably. These cases
keep the content visible (`concealing:false`) rather than guessing a background.
This is intentional compatibility fallback; glass/translucent materials are not
claimed to support a seamless cover. Animate decorative cards alone if desired.

The earlier `effect:{type:'glutton',idleMs}` input remains supported as a
compatibility illustration using the same overlay. New examples use ordinary
scenes and `overlay`; no additional animal-specific host code is needed.

`layer:'foreground'` lets an opt-in scripted decoration appear above tab/favorite content
while retaining header/footer keep-outs, clipped stage bounds and click-through
native windows. Background decorations keep the stricter all-control keep-outs.
Both native layout and the optional cover use the same shared geometry policy.
The cat roams only inside its 240 × 180 surface, which shrinks to fit smaller
sidebars; it never moves a browser window or reaches the website.

## Scripted canvas and Three.js

```js
await context.decorations.add({
  id: 'scene',
  target: 'space',
  renderer: 'webgl',
  size: { width: 160, height: 160 },
  events: ['pointer', 'theme-changed'],
  script: `
    const renderer = new THREE.WebGLRenderer({canvas: scene.canvas, alpha: true});
    renderer.setPixelRatio(1);
    const world = new THREE.Scene();
    // Add your meshes, camera and animation here.
    scene.on('pointer', point => { /* local x/y only */ });
    scene.on('theme-changed', theme => { /* primary/frame/contrast */ });
  `,
});
```

`renderer: 'canvas'` supplies a 2D canvas. `webgl` additionally supplies locally
bundled `THREE` (currently 0.187.0). The scene receives `scene.canvas` and
`scene.on(name, handler)`, which returns an unsubscribe function. `scene.after(delayMs, handler)` returns a cancellation function and schedules one callback after 500–30000 ms of visible-scene time. Up to eight pending timers are allowed. Hiding pauses the remaining delay; showing resumes it, and disposal destroys the scene and its timers. The cat uses one timer for random idle choices and finite animation bursts, so there is no continuous idle frame loop. Available
events are declared explicitly: pointer (clamped local x/y), theme-changed
(resolved primary/frame/contrast), and space-changed (`{active:true}` on reveal).
They contain no page HTML, URLs, cookies, account data or user-space names.
Scenes cannot call hook or application APIs. Space surfaces alone expose a narrow own-surface restore command.

The existing hook package is source-only. Therefore scene scripts and raster
data travel inside its reviewed source; filenames/`entry` module paths are not
implemented. Scene imports, CDN scripts and dynamic module loading are blocked.
Use the shared runnable cat examples for a complete Three.js scene.

## Security and performance contract

- All mutations use existing main-frame hook token, origin, enabled/config hash
  and group-lock checks. Source changes require the existing script review.
- No untrusted CSS or HTML enters browser chrome. Only validated property values
  reach fixed browser-owned targets. Dialog and permission surfaces are excluded.
- Scripted scenes use separate transient renderer windows with sandboxing,
  context isolation, no Node integration and a visual event preload. Only full space surfaces have the narrow own-surface restore command, coalesced to one request per reveal.
  Sessions are isolated and deny permissions and downloads. CSP denies external
  scripts, frames, workers, connections and forms. Request filtering and an
  installed dead proxy provide additional network containment, including RTC
  defense. Popup/navigation requests are denied; RTC constructors are removed.
- Four decorations and one WebGL scene per window, 32 appearance overrides,
  2 MiB aggregate serialized visual payload and 32 KiB per scene script.
  Updates share the existing sixty-per-minute page output limit.
- Geometry and pointer work coalesce to renderer animation frames. Native pointer
  delivery and the supplied scene animation scheduler cap at 30 Hz. The scheduler
  accepts at most 32 pending callbacks. Canvas property assignments clamp to the configured
  size and the supplied canvas permits one WebGL context. Unchanged native bounds
  do not cause repeated view updates.
- Hidden/compact sidebars, inactive groups, browser dialogs, unfocused/minimized
  windows and reduced-motion preferences pause or hide scripted scenes. Raster
  preset animation stops under reduced motion. No background polling is used.
- Navigation, unload, disabling/replacing hooks, group locks and window closure
  remove their owned effects. Reset removes only the caller's effects. Browser
  options → Reset hook appearance and decorations clears all effects in that
  window, without modifying installed hook source or saved workspace data.
- Isolated hook tests validate visual requests but do not alter the live browser.
  Use Run on current page for a live preview of approved appearance changes.

These limits constrain supported rendering, not arbitrary JavaScript CPU/GPU
allocation. A hostile infinite loop or shader can still exhaust its renderer or
stress shared graphics resources. Unresponsive/crashed scene renderers are
destroyed and stay disabled until explicitly replaced; source review remains
necessary. This is not a hard CPU/memory quota or a claim of universal safety.

## Verification

Validation, lifecycle/ownership and native runtime checks cover unsupported
targets and CSS injection, asset signatures, dimensions, precedence/reset,
capability isolation, network attempts, real Three.js rendering, pointer delivery,
pause/resume and teardown. Native checks use disposable profiles and local
fixtures; no real accounts or browser data are required.

From `apps/browser` on macOS:

```sh
npm run build
npx jest --runInBand src/__tests__/hookVisuals.test.ts src/__tests__/hookVisualRegistry.test.ts src/__tests__/gluttonDecoration.test.ts src/__tests__/snackerCat.test.ts
env -u ELECTRON_RUN_AS_NODE npx electron .erb/scripts/glutton-decoration-smoke.cjs
env -u ELECTRON_RUN_AS_NODE npx electron .erb/scripts/hook-panel-appearance-smoke.cjs
env -u ELECTRON_RUN_AS_NODE npx electron .erb/scripts/hook-visuals-smoke.cjs
env -u ELECTRON_RUN_AS_NODE npx electron .erb/scripts/hook-runtime-smoke.cjs
env -u ELECTRON_RUN_AS_NODE npx electron .erb/scripts/browser-ui-smoke.cjs --hook-appearance-only
```

The native fixture additionally checks authorization revocation and private
session reuse. The workspace fixture checks the actual frame style, retained
scene pause/resume across sidebar hiding, and the browser-owned reset action.


## Full sidebar-space canvas

Use the shared **Sidebar space: quiet garden canvas** example to paint a new visual design over the largest visible tab/favorite content viewport. The real sidebar remains mounted and mouse-transparent painting never intercepts input. Search, navigation, footer controls and popup rectangles remain protected.

```ts
await context.decorations.add({
  id: 'garden', target: 'space', layer: 'foreground', renderer: 'canvas',
  surface: { type: 'space-content', restoreOnHover: true, idleMs: 4000 },
  size: { width: 320, height: 768 },
  script: `const ctx = scene.canvas.getContext('2d');
    ctx.fillStyle = '#345a51';
    ctx.fillRect(0, 0, scene.canvas.width, scene.canvas.height);`,
});
```

For a surface, `size` controls backing resolution (16–1024 per axis, at most one megapixel), while the native viewport follows the visible content region up to 4096 pixels per axis. Canvas CSS stretches the painting to fit. Ordinary character decorations retain their 256-pixel limit. Surface, idle-cover, legacy effect, image, position and animation options cannot be combined. The one-content-overlay-per-window quota includes surfaces.

`restoreOnHover` defaults to true. Hover immediately hides the painting; leaving waits `idleMs` (1000–30000, default 4000) before resuming. Setting it false lets the scene choose pointer-driven restoration using `scene.restore()`. Keyboard focus, pointer down, scrolling and dragging always restore access. `scene.restore()` sends no data and can only hide its own authorized surface; it cannot navigate, mutate tabs, access app data or restore another scene. A restored surface resumes after attention ends and the idle delay. Browser options can reset all decoration hooks independently of scene cooperation.

The cookie cat is now silent: head tilts, sideways glances, lowered ears, paw gestures, bows, breathing while asleep and offering a cookie replace speech bubbles. Reload the shared example and Save & Run to update an existing copied hook.

Popup visibility is scoped to actual intersection with a native decoration. Opening an unrelated popup or native menu does not suspend the entire sidebar animation. Hidden windows, collapsed sidebars, group changes and reduced motion still pause it.


Run the full-content surface regression from `apps/browser`:

```sh
env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron .erb/scripts/space-decoration-smoke.cjs
```

It uses a disposable profile with the shared garden example and checks native viewport bounds, hover/keyboard restoration, own-scene command trust, retained tabs/draft, popup keep-outs, backing resolution and cleanup.

Native webpage focus can leave a sidebar button as the workspace DOM active element. Surface attention checks `document.hasFocus()` before treating that element as focused and requeues after renderer blur, so working in a native webpage resumes the painting after the idle delay. App/window inactivity still pauses the host through its shared visibility state.


### Full-space coverage and responsive design

`surface: {type: 'space'}` fills the live space pane, including favorites, space search and tabs. `type: 'space-content'` retains the original tab/favorite-list viewport mode. Window/navigation controls and the separate sidebar footer are outside both surfaces; popup keep-outs and hover/keyboard restoration still apply. Height follows the available viewport and does not depend on the backing canvas height. Compact/hidden sidebars still pause surfaces.

The quiet garden now uses the full-space mode. It declares `resize` and reads `scene.viewport` (`width`, `height`, local viewport pixels only). For a 2D canvas, applying `ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0)` lets it draw in viewport pixels without stretching circles or hardcoding a window aspect ratio. The backing canvas retains its declared pixel budget; it is not resized to an unbounded display resolution. Resize notifications coalesce through the browser's ResizeObserver and hidden scenes repaint on reveal. WebGL scenes can use the same local viewport dimensions to update their camera aspect.

Reload the shared garden example and Save & Run to use the new full-space mode and responsive painting; saved hook copies keep their source.


## HTML space widgets

The shared **Sidebar space: calendar and timezone widgets** example renders an interactive local calendar and timezone clock, using the same HTML content model and presentation helper as hook output panels.

```ts
await context.decorations.add({
  id: 'widgets', target: 'space', layer: 'foreground', renderer: 'html',
  surface: { type: 'space', interactive: true, restoreOnHover: false },
  content: {
    type: 'html',
    html: '<button id="return">Back to tabs</button><p id="clock"></p>',
    css: 'body { background: var(--kudium-frame); color: white; padding: 16px; }',
    script: `const root = scene.root;
      root.querySelector('#return').onclick = () => scene.restore();
      function update() {
        root.querySelector('#clock').textContent = new Date().toLocaleTimeString();
        scene.after(1000, update);
      }
      update();`,
  },
});
```

`content` uses shared panel HTML validation and accepts `html`, optional `css` and optional `script`. Unlike output panels, it has no data, remote-image or app-action bridge. All code is part of reviewed hook source. Raw inline scripts and event attributes in markup do not execute; use the declared `content.script`. HTML is limited to 64 KiB and CSS/script to 32 KiB each, within the shared 100k-character JSON content limit and existing visual quotas.

`scene.root` is the widget's isolated DOM. The existing `scene.on`, `scene.viewport`, `scene.after` and `scene.restore` APIs are available. DOM inputs and local event handlers work normally. Theme colors update the shared `--kudium-primary`, `--kudium-frame` and `--kudium-primary-contrast` CSS variables. The calendar's single 30-second timer pauses while hidden; inputs, calendar selection and timezone stay mounted across restoration, resize and appearance-only updates.

Interactive widgets require `surface.interactive: true` and `restoreOnHover: false`. They use a sandboxed, context-isolated WebContentsView inside the owning browser window, with the same clipped bounds primitive as native sidebar panels, so input focus does not hide the widget. Browser-owned **Show tabs** / **Show widgets** icon controls sit in the sidebar window-control row, outside the widget viewport, and cannot be removed by its CSS or script. They add no row or height to the tab area. `scene.restore()` also restores tabs. Pointer/keyboard focus on browser controls restores normal content; widgets return after the idle delay once the user leaves the sidebar or explicitly selects Show widgets.

Passive HTML decorations omit `interactive` and retain mouse-transparent hover restoration. HTML widgets have no Node, Electron application bridge, workspace DOM, cookies or credentials. Their private session denies devices, downloads, navigation, popups and outbound requests. CSP denies network images, connections, frames, workers and forms. Inline styling is confined to the isolated document. HTML/canvas renderers cannot obtain WebGL contexts; only declared WebGL scenes can. As with other reviewed scripts, these limits do not impose a hard quota on arbitrary JavaScript execution. Prefer `scene.after` to raw polling timers.

Run `env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron .erb/scripts/html-space-widgets-smoke.cjs` from `apps/browser` to verify actual calendar input, retained state/focus, native bounds, denied network/raw scripts/GPU, browser restoration, hidden timers and crash cleanup in a disposable profile.
