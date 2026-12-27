# Persistent workspace appearance

Status: released in stable 1.0.33.

## Controls

New Spaces start with Website color, 3D ambient at 60% intensity, smooth
transitions and Match background for panels. Page overrides start off.
Enabled workspace hooks can style the browser without turning on page overrides.
Existing Spaces keep their saved choices.

Preferences → Appearance → Browser background sets the browser theme. Edit a
space to choose its background; the first swatch restores browser inheritance.
Compact circular presets and quiet image/reset actions replace the large preview.
**Customize → Panels** offers Default, Match background and Custom color.
A custom Space background matches automatically unless the Space has a saved
panel choice. Matching uses the frame’s solid color, gradient or image. Built-in
panels also share the existing 3D ambient tint when Frame is enabled. Default
restores standard panel surfaces. Custom color keeps an independent solid color.

On macOS, **Glassy sidebar and frame** tints native vibrancy with the chosen
solid color or gradient. With **Glassy AI panel** also enabled, matching docked
panels show the frame through a translucent surface. Custom panel colors tint
the same material. Panel text follows light or dark mode. A neutral layer
accounts for all gradient stops and the strongest ambient tint so labels
stay legible across the panel. Reduce Transparency and Increase Contrast use opaque colors.

With Website color enabled, Default color appears below Background when the
Space has no solid or gradient selected. Choose a recommended color, a custom
solid or a gradient preset. A default gradient paints the linked frame and
matching panels until the first website color arrives. Its midpoint supplies
controls that require a single color. An explicit Space background keeps its
own solid color or gradient midpoint as the default instead. The last valid
website color stays in use during navigation until the focused pane supplies
a new color. Each window remembers colors separately for each Space in memory.
Disabling Website color clears this choice for the active Space.

Workspace hooks use the existing hook settings and editor;
there is no second source editor in the appearance form.

Images are embedded PNG, JPEG or WebP files up to 256 KiB. Remote image URLs,
SVG, arbitrary CSS and external stylesheets are not accepted. Existing primary
color and website-color preferences remain available.

## Persistence and inheritance

Browser settings use `BrowserPreferences.workspaceAppearance`; spaces use
`Space.appearance` through the existing preferences and workspace save paths.
These appearance settings are currently local to the computer, not part of
account sync. Invalid saved configurations fall back safely.

Browser appearance is the base; space appearance overrides individual targets
and properties. A space with only static overrides retains browser hooks. A
space with its own hook list uses that list instead, including disabled entries.
Saved styling is independent of loaded tabs, so navigation, unloading tabs and
reopening the browser do not remove it. Initial window display waits for the
first resolved theme, with a bounded 500 ms fallback if the renderer is delayed.

Page hooks retain their existing page lifecycle. A configured workspace theme
blocks page appearance/decorations by default. **Allow page hooks to customize appearance** permits
them to override the saved visuals while that page remains active. An unchanged
browser without a saved theme retains existing page-hook behavior.

## Configure a hook once

Create a browser-wide hook from **Workspace hooks → +**, or open a browser hook
in Preferences → Hooks. The shared Hook Editor includes a **Workspace** tab
alongside Before load, After load, CSS and Actions. It reuses CodeMirror, examples,
syntax validation and save controls. Workspace completions expose only supported
visual APIs. Pure workspace hooks hide website filters and page testing controls.

`SiteHook.workspace` stores the setup source in the existing global hook
configuration. Saving an enabled browser-wide hook reviews and compiles its
workspace source once, then applies it automatically. Disabling, editing or
removing it uses the normal hook save path and updates live browser windows.
The global master switch is respected. Workspace setup is browser-wide and is
independent of page pathname, website and Auto filters; per-space static
backgrounds continue to use the appearance controls.

Portable schema version 2 packages declare `lifecycle.workspace`. Imports,
updates, copying and publication preserve this stage. Install it as a browser-wide
hook, not a page or login-profile hook. AI authoring supports the same source
field with `hookScope: 'browser'`; the existing source review includes the workspace
diff and covers only that exact source, avoiding a duplicate approval dialog.

Compiled output lives in a bounded, owner-only `workspace-hook-output.json`
cache keyed by source hash. Source and output changes must be locally reviewed;
synced or imported source without matching approved output cannot run. Existing
standalone appearance hook records remain supported for saved local data.

## Workspace hook API

Workspace hooks reuse the validated appearance and decoration API:

```js
await context.appearance.set({
  target: 'frame',
  background: {
    gradient: { angle: 135, colors: ['#254b48', '#314965', '#57445b'] },
  },
});
await context.appearance.set({
  target: 'panels',
  background: { color: '#202b2c' },
});
```

For animation, declare a sandboxed scene:

```js
await context.decorations.add({
  id: 'orb', target: 'space', renderer: 'canvas',
  size: { width: 64, height: 64 }, events: ['theme-changed'],
  script: `
    const ctx = scene.canvas.getContext('2d');
    let color = '#5aaca8';
    scene.on('theme-changed', theme => { color = theme.primary; });
    function draw(t) {
      ctx.clearRect(0, 0, 64, 64);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(32, 32 + Math.sin(t / 500) * 5, 12, 0, Math.PI * 2);
      ctx.fill();
      requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
  `,
});
```

The shared editor's examples reuse `packages/hooks/visual-examples.ts`, including the
reactive canvas cat and locally bundled Three.js example. See
[the visual API](../hook-appearance.md) for targets, scene events, assets and
renderer limits.

**Save hook** shows a source review dialog and executes setup once in an isolated,
hidden renderer. Setup exposes only `context.appearance.set/reset` and
`context.decorations.add/remove/reset`; `appearance` and `decorations` aliases
are also available. Put ongoing animation/event handlers inside the scene script,
not setup timers. The validated output and editable setup source are saved.
Startup and page navigation restore output without executing setup again.

Changing source requires another reviewed save. Approved output hashes are stored
locally, outside synced workspace data; unapproved output never launches a
workspace scene. Reapply a hook if its local approval is unavailable.

## Isolation and performance

Setup has no Node/preload, page DOM, browser credential or filesystem access.
It uses a separate nonpersistent session, denies permissions, downloads,
navigation and popups, and blocks outbound requests through CSP and a session
request filter. Setup execution has a one-second deadline; failure destroys the
compiler and keeps the saved theme unchanged.

There are at most four enabled workspace hooks, four active decorations, one WebGL scene and
one interactive/full-space surface. Existing asset, dimension, event and scene
validation applies. Output is bounded to 2 MiB per hook and 3 MiB per appearance
configuration. Native scenes reuse existing isolation, keepouts, visibility and
reduced-motion handling. Unchanged declarations retain scene identity through
theme publication and page navigation. Color picker changes remain local until blur, avoiding writes on every pointer
movement. An unchanged control does not save on blur.

## Verification

Run the focused workspace appearance, editor, app theme, space form, preferences
and hook visual tests, plus TypeScript. The native acceptance fixture is
`.erb/scripts/workspace-appearance-acceptance.cjs`; it uses a disposable profile
and the real shared React controls, main-process compiler and native scene
runtime. It checks 320/420px layouts, persistence, source review, actual canvas
rendering, retained scene identity, restart, blocked network access and execution
timeout. Captures are saved under ignored `release/local-workspace-appearance-*`.
