

## User design standard

Low-effort design is unacceptable. Every UI change must receive a deliberate
second design review before completion, using rendered production styles.
Aim for an Apple-inspired clean, calm interface: clear hierarchy, restrained
color, consistent spacing, readable typography and familiar controls. Reduce
visual overload, repeated explanations, competing primary actions and needless
cards or badges. Use progressive disclosure for secondary details. Verify normal
and narrow layouts, light/dark appearance, hover and keyboard focus, and relevant
loading, error and pending states. Fix issues found in the review before claiming
completion; report any states that could not be checked.

## Browser UI design

Read [apps/browser/Design.md](apps/browser/Design.md) before changing browser UI.
Follow its **List rows and hover actions** contract for every new row button:
reuse the tab/group/collection controls, overlay actions without reducing text
width, show them on hover or keyboard focus, and keep one background on the row.
Verify the rendered hover and focus states with the production stylesheet.

Never show test windows or take focus on the user's Mac. Run Electron checks with
`node .erb/scripts/background-electron.cjs <script>` from `apps/browser`, and
launch new `run-*` wrappers through its `runElectron`.

## Shared browser UI and extension adapters

Read [apps/browser/docs/sidebar-panels.md](apps/browser/docs/sidebar-panels.md)
before changing sidebar hosts or extension adapters. Reuse `GroupPicker`,
`AssistantPageHeader`, and `EmptyState`; keep the panel and tab-group pickers in
one header row. Do not duplicate picker, placeholder, permission, navigation, or
group-storage logic. Route extension operations into the existing Kudium model
and workspace save path instead of maintaining a second implementation.

## Email identities for AI sign-ups

Read [apps/browser/docs/email-identities.md](apps/browser/docs/email-identities.md)
before changing the Email sidebar, its providers or the `email` AI tool family.
Add providers through the shared catalog and client registry; keep secrets in
the main process and keep inbox content tainted.

## Browser interaction speed

Treat interaction latency as a requirement in every browser change, including
menus, tab/group switching, panels, editors, form actions and sign-in flows.

- Build context-menu contents only on request. Reuse `NativeContextMenu.Root`'s
  `menu={() => ...}` factory for declarative menus; do not construct hidden menu
  trees for every row during rendering. Keep native menu validation and trust checks.
- Opening a menu must not initiate network calls, authentication, filesystem scans,
  value loading or saves. Defer these to the chosen action. Reuse validated cached
  metadata; invalidate it on mutations and check freshness when appropriate.
- Bound renderer/IPC probes so a busy page cannot indefinitely block native UI.
  The form context-menu probe has an 8 ms scan budget and a 60 ms wait deadline.
  On timeout, omit unavailable actions; never use stale sensitive data or targets.
- Cancel or ignore stale work when the tab, group, page or row changes. Preserve
  panel/editor content and avoid remounting or blanket-suspending unrelated views.
- Prefer shared event-driven listeners over polling. Avoid redundant native view
  updates, whole-workspace scans on each keystroke, and eager per-row computation.
  Coalesce resize/drag updates to animation frames and clean up listeners and timers.
- Keep sign-in and autofill protections, scope checks, authentication and action
  confirmation intact. Speed does not justify bypassing safeguards.
- For performance fixes, identify the actual hot path and verify the affected flow.
  Use appropriate regression tests for lazy construction, deadline/cancellation,
  cache invalidation and retained UI state. Report measured limits honestly; do not
  claim the entire app is optimized based on one menu or fixture.

## Builds, versions and releases

Read [docs/build-and-release.md](docs/build-and-release.md) before changing or
running release tooling. The implementation is
[scripts/local-release.mjs](scripts/local-release.mjs); the root `package.json`
defines these commands, run from the repository root on a Mac:

| Command | Purpose |
| --- | --- |
| `npm run release:test` | Build the current working edits for this Mac only. Produces an unsigned, unnotarized DMG/ZIP. Does not create a version/tag, push, or publish. |
| `npm run release:beta` | Automatically version, test, build, sign and notarize Apple Silicon and Intel installers locally, verify both targets, push the source commit/tag, and publish the beta channel. |
| `npm run release:stable` | The same local process for the stable channel. |

### Execution and authorization

- Local Mac builds are the primary release route. GitHub Actions quota/budget
  is exhausted. Do not invoke hosted workflows, use a self-hosted Actions runner
  as a workaround, or raise the budget unless the user explicitly authorizes it.
- A request to build or test does not authorize publication. Use `release:test`
  for local testing. Beta/stable commands push source and change public download
  and update feeds; run them when the user requests that channel's release.
- Beta/stable require a clean `main` checkout with committed changes. Do not
  commit unrelated working edits, discard them, or bypass this requirement to
  make a release command run. Inspect Git status and explain missing prerequisites.
- Releases build the selected commit in an isolated local clone. They check
  remote tags/main, run TypeScript and tests, verify Kudium Developer ID signing,
  hardened runtime, notarization tickets and Gatekeeper, then validate installer
  checksums before pushing/publishing. Do not skip these checks.
- `release:test` targets the current Mac's architecture; beta/stable target
  macOS arm64 and x64. These commands do not build Windows or Linux installers.
- All hosted workflows are manual-only. Local builds and release pushes do not
  require GitHub Actions. Keep automatic push/PR triggers disabled and do not
  dispatch hosted work unless the user explicitly authorizes it. Website
  auto-deployment is configured separately in Coolify and does not wait for
  GitHub checks.

### Version selection and recovery

- Versions come from Git tags through `scripts/ci/select-browser-release.mjs`.
  From stable `v1.0.1`, beta progresses `v1.0.2-beta.1`,
  `v1.0.2-beta.2`; stable graduates the pending base to `v1.0.2`.
  Without a pending beta, automatic stable increments the patch version.
- `--bump patch|minor|major` selects an explicit bump. `--dry-run` previews
  using local tags without building, pushing, uploading or checking credentials;
  the real run fetches tags and may select a different version.
- Version preparation updates the browser and packaged app `package.json` files
  only inside the release clone. Do not manually bump the user's checkout or
  confuse the root monorepo version with the selected installer version.
- Stable rebuilds the selected source commit; it does not promote old beta
  binaries. `release:test` retains the current package version and creates no tag.
- If a verified build's push/upload fails, use the same channel command with
  `--retry <tag>` to verify and publish the retained artifacts without rebuilding
  or selecting another version. Incomplete builds cannot use publication retry.
  Published version artifacts are immutable; never overwrite them.

### Credentials, outputs and publication

- Never repeat the v1.0.18/v1.0.19 updater incident: Electron Builder's `--dir`
  mode skips automatic `app-update.yml` generation. Signed release apps must
  include `Contents/Resources/app-update.yml` before signing, with the correct
  provider, channel and architecture feed. Verify it inside both architectures'
  final ZIPs and DMGs along with signatures; never bypass the ZIP metadata gate.
  The beta/stable pipeline must run updater packaging regression tests and
  `verify-macos-release.mjs` for both targets before collecting/publishing;
  the verifier checks both installer formats, and retry uses the same gate.
- Publication verification does not prove that the user's installed app can
  update. Before saying the installed updater is working, check the installed
  version, its update metadata and a successful update check in its logs or UI.
  If only the release and feeds were verified, say that explicitly. Versions
  1.0.18 and 1.0.19 disable their updater and require one manual installation of
  corrected v1.0.20 or later. Do not promise these versions an automatic fix,
  edit a signed installed bundle, or overwrite published artifacts.
- A requested release is complete only after publication succeeds and live
  release history plus both macOS architecture update feeds advertise the
  selected version. Check these public endpoints before saying "released" or
  "published"; a verified build, Git tag, or website deployment is insufficient.
  If publication fails, continue the authorized release with `--retry <tag>`
  when safe, or report the exact blocker and that users still see the old feed.
- Signing uses `Developer ID Application: Kudium LTD (79VCL28M9P)` and its
  private key in Keychain. Apple Distribution alone is insufficient. The user
  must enter Keychain passwords locally; never request passwords/key contents in chat.
- Local config: `~/Library/Application Support/Kudium/release.json`, outside
  Git with owner-only permissions. Fields: `appleApiKeyPath`, `appleApiKeyId`,
  `appleApiIssuer`, and `publishToken`. `KUDIUM_RELEASE_CONFIG` overrides its
  location; shell credential variables override its fields. Check availability
  privately rather than assuming previously configured credentials still exist.
- Never print or commit signing keys, notarization key contents or publication
  tokens. Missing credentials must stop a real release before building.
- Test artifacts: `apps/browser/release/local-test-<timestamp>/`.
  Versioned artifacts: `release-artifacts/local/<tag>/`, retaining `builds/`,
  `installers/`, the isolated `source/` clone, `release.json` and `build.log`.
  These directories are Git-ignored; installer binaries are not committed.
- Publication uploads verified installers and blockmaps from the Mac to public
  GitHub Releases in `kudium/web-browser`, using `scripts/ci/publish-browser-release.mjs`.
  It requires authenticated `gh` with release write access, not a GitHub runner.
  Only manifest JSON goes to `https://browser.kudium.com`; the existing web update
  feeds point to GitHub assets. Verify local SHA-512 and GitHub SHA-256 checksums,
  public access, release history and both Mac feeds before reporting completion.
  Retry the same tag if feed registration fails after GitHub upload.
- The backend keeps published version manifests and exposes `/releases` and
  `/v1/releases?channel=all&page=1` for release history, notes and downloads.
  Stable/beta auto-update feeds still select the latest matching version.
  History browsing does not change a user's installed version.
- Website deployment is separate from installer publication. Local website
  edits are not live until deployed to the backend. Do not claim deployment or
  working iCloud support based only on a successful signed installer build.
- Keep `apps/web/src/whats-new.ts` current with published installer versions,
  changes and any required recovery steps. Installer notes do not update this
  page automatically. Verify `/whats-new` after website deployment; never list
  unshipped app features under an already published installer version.

## Website showcase and demo photography

Before updating product screenshots or website appearance examples, read
[apps/browser/demo/SHOWCASE.md](apps/browser/demo/SHOWCASE.md).
Reuse the fictional Atlas Studio fixture and disposable capture profile. Refresh
real UI captures, WebP derivatives and verification manifest together; visually
inspect the results and update website asset allowlists and cache versions.


<!-- kudium:browser-reference:start -->
This project is linked to Kudium Browser. Read `kudium.workspace.json` and its `project.knowledge` Markdown file (default `.kudium/project.md`) for project context. Use the Kudium MCP tools; if the server is missing, run `npx @kudiumbrowser/mcp setup`. Keep important, verified project facts, links and lasting decisions in the manifest’s project.knowledge Markdown file (default .kudium/project.md). Update relevant sections and preserve unrelated notes. Omit secrets, guesses and routine activity logs, and follow existing project access and write approvals.
<!-- kudium:browser-reference:end -->
