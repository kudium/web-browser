# Refresh the website showcase

Use this runbook whenever the browser UI changes or website images become stale.

## Homepage, use cases and download page: real websites

These pages use the `home-*` images: the production browser around real,
signed-out public websites, not Atlas Studio. Tutorials still use the Atlas set.

1. Start a renderer and run the capture from `apps/browser`:
   `KUDIUM_PHOTO_HOME_ONLY=1 npx electron .erb/scripts/demo-photography.cjs`.
   Set `KUDIUM_PHOTO_RENDERER` when the renderer is not on port 1212, and
   `KUDIUM_PHOTO_SCENES=trip,search` to retake only the named scenes.
   Scenes live in `.erb/scripts/home-photography-scenes.cjs`.
2. Do not type or switch apps while it runs. The capture window takes keyboard
   focus, so stray typing lands in the picture. Never run it during a release:
   focus-sensitive release tests share the same screen.
3. Run `python3 apps/browser/demo/prepare-home-images.py` for the 2400px and
   1200px WebP files. Always show the whole window: never crop it for phones,
   which get an enlarge button instead. The `home-*.png` masters are ignored by Git.
4. Read every image. Check `home-manifest.json` for the pages shown. Never publish
   a login QR code, a signed-in account or an invented AI answer.
5. Names are listed in `apps/web/src/demo-images.ts`, which also
   supplies the public allowlist and content-hashed URLs. Update it when adding
   an image; no manual cache version is needed.

The desktop behind the glass window is a flat tint and the system window buttons
are drawn at their configured position. Everything else is captured.

The homepage is `apps/web/src/home.tsx` with `public/home.css` and `home.js`. It
must read fully without JavaScript and with reduced motion. The picture for the
latest release on `/whats-new` is chosen in `src/whats-new-page.tsx`.

## Fixture

Reuse `atlas-studio/`: a fictional creative studio shipping its Coastal collection.
The overview, brief, research and accessibility pages are local demo pages.
`docs/launch-plan.md` supplies fictional owners, tasks, milestones, research findings
and a practical AI draft. Keep the same names and fixed dates between captures.
Add meaningful project files here rather than seeding personal projects or accounts.

## Capture from the repository root

1. Inspect Git status; preserve existing working edits.
2. Ensure browser dependencies, Bun, ffmpeg and Python Pillow are installed.
3. Start the renderer with `npm run dev:browser` if port 1212 is not already serving it.
4. Port 4178 must be free: the capture process owns the local fixture server.
5. Run `npm run showcase:refresh`. This runs the disposable Electron capture,
   validates expected visible text and prepares WebP derivatives and device frames.
6. Inspect `apps/web/public/product/demo/manifest.json`: every expected scenario
   must be present and verified. Open the full captures and inspect readable text,
   populated content, unclipped panels, correct themes and no loading/error states.
7. Inspect solid `ai-context.webp` and optional `ai-glassy.webp` side by side.
   Glassy AI panel defaults off. Enable it via the production preferences service
   only in the disposable profile; restore it before other scenarios.
8. When adding a scenario, update the `demoAssets` allowlist in `apps/web/src/app.ts`,
   its image, caption and tutorial mappings, and image cache query versions. Run `npm run check:web` and the relevant web tests.

## Truth and privacy

Capture production UI with real native webpage views; never redraw browser chrome
or invent assistant answers. AI drafts stay unsent, with a real reference attachment.
The terminal runs the fixture test; script lists and hook activity are explicitly
illustrative. Public websites may change or fail to load: inspect captures and rerun
rather than accepting an error page. Never photograph signed-in personal accounts.
The harness creates its own temporary profile and project copy and must not clear
the user's profile or alter the source fixture.

PNG masters and the manifest remain outside public routes. WebP files are explicitly
allowlisted. A failed capture must be fixed and rerun before accepting a refresh.
Website deployment is separate; a local refresh does not publish the site or release
installers. Do not run release tooling for screenshot updates.

## Copyable instruction for an LLM

“Read AGENTS.md and apps/browser/demo/SHOWCASE.md. Refresh the website screenshots
from the current browser UI using Atlas Studio and its launch-plan fixture. Capture
the solid default and optional glassy AI panel, preserve unrelated edits, verify the
manifest and visually inspect the images, update asset mappings/cache versions, and
run web checks. Report the local result and deployment status.”


The current refresh also captures real live Task Manager metrics, a saved Atlas
Studio note through the production encrypted note service, filtered public tabs,
and a short MP4 recording of the actual space-search control. It stores page URLs
and titles with each verified screenshot. The website exposes only allowlisted
WebP images and the search MP4; raw PNGs, frame files and manifests stay private.
Inspect public pages for skeletons and placeholders as well as error screens.

The homepage refresh also captures Focus (available in stable 1.0.32 and later),
Today tasks saved through the production todo service, fictional `.example` email
aliases, a sandboxed Atlas Studio dashboard, and External AI settings with control
disabled. Do not connect a personal inbox or install a client during photography.

For the appearance, thumbnail-tab and Git homepage stories, run
`KUDIUM_PHOTO_DESIGN_ONLY=1 npm run showcase:refresh`. This retains the verified
older captures and adds Aurora, Dusk and Sand frames around real, signed-out
public websites (Stripe, MDN, Apple, React, Bun and Tailwind CSS). Atlas remains only
the disposable linked project, never the webpage in these homepage captures.
Visit the six public pages twice, with a six-second second visit so each page
can paint and pass the production cache cooldown without changing its budget. The Git scenario initializes a repository only in
the disposable Atlas copy, stages `src/app.ts`, leaves documentation changes
unstaged, and shows a side-by-side diff with an unsent commit draft. No commit or
push action is performed from the browser. Inspect the selected tab against the
native page URL recorded in the manifest. The close-up of horizontal tabs is a
crop of the same real capture, generated with the full WebP images.

For vertical Favorites photography, run
`KUDIUM_PHOTO_FAVORITES_ONLY=1 npm run showcase:refresh`. This retains verified
older captures and refreshes light and dark production layouts, including
individual tab shortcuts beside favorite groups. Verify both new manifest entries
and inspect the two columns and readable titles before updating homepage copy.
