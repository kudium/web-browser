import type { Tutorial } from "./tutorials";
import { hookVisualExamples } from "../../../packages/hooks/visual-examples";
export const hookAppearanceGuide: Tutorial = {
  slug: "hook-appearance",
  title: "Hook backgrounds and animated decorations",
  category: "Developer",
  summary:
    "Customize browser backgrounds and add isolated canvas or Three.js decorations.",
  path: "Preferences → Appearance · Hook editor → Workspace / After load → Examples",
  steps: [
    [
      "Choose an example",
      "Choose a background in Appearance preferences, or insert an Appearance or Decoration example in the shared Hook Editor. Use Workspace for persistent visuals or After load for page-specific styling. Save and review the source.",
    ],
    [
      "Preview in context",
      "Workspace visuals run independently of webpage loads and remain across navigation. After load visuals run with the current page. Effects stay within their owning browser window and scope; tests remain isolated.",
    ],
    [
      "Restore the default",
      "Use context.appearance.reset(), context.decorations.reset(), disable the hook, or choose Browser options → Reset hook appearance and decorations.",
    ],
  ],
  sections: [
    {
      id: "backgrounds",
      title: "Browser and panel backgrounds",
      paragraphs: [
        "context.appearance.set accepts target: frame, panels, or {panel: assistant | notes | activity | tasks | developer | email | panels}. Chat uses the stable id assistant. Backgrounds accept hex color, a gradient with angle and two to four hex colors, or image:{asset,fit,opacity}. Border color and panel radius are optional.",
        "set patches only supplied properties. reset removes only the calling hook’s overrides. Browser appearances provide a saved base; spaces can override it. The Workspace stage stores reviewed visual output and runs independently of page navigation. Page lifecycle effects remain owned by their originating tab, and can override the saved base only when Allow page hooks to customize appearance is enabled. Removing an override reveals the saved appearance.",
        "Images are embedded PNG, JPEG, WebP data URIs up to 256 KiB and 2048 × 2048 pixels. GIF, APNG and animated WebP are rejected; use presets or scene scripts. SVG, remote URLs, filenames and arbitrary CSS selectors are rejected. The complete React panel surface is styled, including the header and content insets. Backgrounds draw once and follow right/bottom docking and floating windows. Native hook output shares the appearance; external webpages and native extension documents keep their own design.",
      ],
      examples: hookVisualExamples
        .filter((e) => e.id.startsWith("appearance-"))
        .map((e) => ({ title: e.name, code: e.source })),
    },
    {
      id: "ambient",
      title: "React to ambient light",
      paragraphs: [
        "New Spaces enable 3D ambient by default. Change it under Customize in Space settings. An After load hook can read context.ambient.current and subscribe with context.ambient.onChange(callback). Each update contains left, center and right hex colors, brightness from 0 to 1, and a source of video, image or canvas.",
        "The focused page supplies its own colors. A null value means the effect is inactive or no readable media is available. Protected media, some cross-origin sources, private windows and Reduce Motion can prevent sampling. Call the returned function to unsubscribe early. Kudium also unsubscribes when the hook stops.",
        "The example changes native page controls and scrollbars when the scene gets bright or dark. It restores the original page setting when the signal stops. Music players can use readable album artwork as the color source. The API does not read audio.",
      ],
      examples: hookVisualExamples
        .filter((e) => e.id === "ambient-mode")
        .map((e) => ({ title: e.name, code: e.source })),
    },
    {
      id: "images",
      title: "Animated image decorations",
      paragraphs: [
        "context.decorations.add({id,target:space,asset,size,position,animation}) adds or replaces your hook’s decoration. remove(id) removes one; reset() removes all your hook’s decorations. Assets follow the same raster rules as backgrounds.",
        "Sizes are 16–256 pixels, offsets 0–64, and anchors are the four corners. Presets are hop, float and wander, with durationMs from 500 to 30000 and repeat defaulting to true. Decorations ignore clicks, stay within the space sidebar, and respect reduced motion.",
      ],
      examples: hookVisualExamples
        .filter((e) => e.id === "decoration-cat")
        .map((e) => ({ title: e.name, code: e.source })),
    },
    {
      id: "glutton",
      title: "A mischievous cookie cat",
      paragraphs: [
        "Choose Decoration: mischievous cookie cat in the hook editor. The animal is ordinary Three.js hook source. overlay:{idleMs:4000,stepMs:2800} provides a reusable browser-owned illusion for raster, canvas or WebGL decorations. It waits until you leave the sidebar, covers one small slice at a time, and tells the scene how much it has eaten. The silent cat walks, scratches, stretches, naps and chases crumbs between meals. Expressions, head tilts, lowered ears, paw gestures and bows replace speech bubbles. Its cookies have bite marks and chocolate chips; crumbs fall around its mouth and paws. On return it randomly acts innocent or bows with an apologetic cookie.",
        "layer:foreground allows this opt-in cat to roam over tab/favorite content inside its bounded 240 × 180 surface; clicks pass through. Header/footer and website bounds stay protected. Declare overlay-changed to receive {attention,progress,step,concealing}. No names, URLs, icons, sidebar markup or list geometry reach the scene. The overlay copies only generated background paint; real content keeps its original styles, hit boxes, accessibility and state. On pointer entry or keyboard focus the cover disappears immediately while the cat tilts its head innocently or bows apologetically.",
        "One overlay is allowed per window. idleMs accepts 1000–30000 and stepMs accepts 2000–10000; the finite sequence has at most 24 bites. Solid, gradient and raster backgrounds align to their original coordinates. Unsupported translucent blur, filters, blend modes or header/footer overlap leave the content visible instead of showing a mismatched patch. Resize, scroll, content changes, drag, hidden/compact sidebars, reduced motion, group changes, background windows and removal cancel the cover.",
      ],
      examples: hookVisualExamples
        .filter((e) => e.id === "decoration-glutton")
        .map((e) => ({ title: e.name, code: e.source })),
    },
    {
      id: "scenes",
      title: "Reactive canvas and Three.js",
      paragraphs: [
        "Use renderer:canvas or webgl with a script string. The isolated scene receives scene.canvas and scene.on(event,handler); WebGL scenes also receive locally bundled THREE. Declare pointer, theme-changed, space-changed and overlay-changed events explicitly; overlay-changed requires the overlay option. Pointer values are clamped local coordinates; theme contains primary/frame/contrast; space-changed announces active:true on reveal.",
        "Scripts are bundled directly in reviewed hook source. Module entry filenames, CDN imports and network fetch are unavailable. scene.after(delayMs,handler) schedules a callback after 500–30000 milliseconds of visible time and returns a cancel function; at most eight pending jobs are allowed. Hidden scenes pause the remaining delay, so the cat sleeps between short random actions without running a continuous frame loop. Scene code cannot access the website DOM, app IPC, cookies or credentials. Scripted scenes use separate sandboxed renderer windows with isolated sessions and an isolated event bridge; full space surfaces additionally have only an own-surface restore command.",
      ],
      examples: hookVisualExamples
        .filter((e) => ["decoration-canvas", "decoration-three"].includes(e.id))
        .map((e) => ({ title: e.name, code: e.source })),
    },
    {
      id: "space-canvas",
      title: "Paint a new sidebar space",
      paragraphs: [
        "Sidebar space: quiet garden canvas paints over the full live space, including favorites, search and tabs. Use type:space-content for the original list-only viewport. surface:{type:'space',restoreOnHover:true,idleMs:4000} requires a foreground canvas or WebGL script. It retains the real sidebar content, scroll position and drafts underneath. Window/navigation and footer controls stay available; hover restores search and tabs.",
        "Hover restores tabs immediately by default; leaving resumes after the idle delay. Set restoreOnHover:false for a scene-managed hover design and use scene.restore() to hide only your own painting. Keyboard focus, pointer down, scrolling and dragging always restore access. Browser options can reset decorations even if a scene fails to cooperate.",
        "Surface size sets backing resolution up to 1024 pixels per axis; its native viewport follows content geometry up to 4096 pixels per axis. Height follows available viewport space. scene.viewport supplies local width/height; declare resize to redraw with a matching aspect ratio while retaining bounded backing pixels. Ordinary decorations retain the 256-pixel limit. One content overlay per window includes surfaces and idle covers. No sidebar text, tab details or credentials are passed to the scene.",
      ],
      examples: hookVisualExamples
        .filter((e) => e.id === "decoration-space")
        .map((e) => ({ title: e.name, code: e.source })),
    },
    {
      id: "space-html",
      title: "HTML calendar and timezone widgets",
      paragraphs: [
        "Choose Sidebar space: calendar and timezone widgets. renderer:html accepts content:{type:html,html,css?,script?} through shared panel validation. The widget has its own isolated DOM, responsive CSS and local inputs; it cannot read the browser's workspace DOM or credentials.",
        "Interactive widgets require surface:{type:space,interactive:true,restoreOnHover:false}. Browser-owned Show tabs and Show widgets icon controls share the sidebar window-control row and remain outside the widget, without adding a row above tabs. scene.root exposes only the widget DOM; scene.restore() hides its own surface. Passive HTML keeps automatic hover restoration.",
        "Use scene.after for timers that pause while hidden. The calendar and selected timezone retain their state through restoration and resizing. Theme colors are available as --kudium-frame, --kudium-primary and --kudium-primary-contrast. Script goes in content.script; raw inline scripts/event attributes in markup do not run.",
        "Markup is limited to 64 KiB and CSS/script to 32 KiB each within the shared panel JSON limit. Private sessions and CSP block network, devices, downloads, popups, frames and forms. There is no application action bridge or remote-image/data permission, and HTML receives no WebGL context.",
      ],
      examples: hookVisualExamples
        .filter((e) => e.id === "decoration-space-widgets")
        .map((e) => ({ title: e.name, code: e.source })),
    },
    {
      id: "limits",
      title: "Limits, cleanup and safety",
      paragraphs: [
        "A window permits four decorations, one WebGL scene, 32 appearance overrides and 2 MiB of serialized visual data. Scripts are limited to 32 KiB; the animation scheduler and pointer delivery cap at 30 Hz. Canvas property assignments are clamped to the configured size. Geometry updates coalesce and retained scenes do not reload on routine resize.",
        "Scripted decorations hide when they overlap interactive controls, while dialogs are open, in compact/hidden sidebars, under reduced motion, or when the window is unfocused/minimized. Navigation, unloading, hook replacement/disable, group locks and window closure clean up owned effects.",
        "Validation, denied network/devices, isolation and renderer failure handling reduce risk. They do not impose a hard quota on arbitrary JavaScript or shader execution; review scene source before enabling it. Permission dialogs and browser security controls remain outside hook styling.",
      ],
    },
  ],
};
