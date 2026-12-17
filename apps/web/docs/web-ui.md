# Web UI controls

The web app uses Radix UI Themes 3 for its controls, with system typography.
`Layout` supplies the theme and serves package CSS locally with a content version.
`public/ui.css` is the kit: brand tokens, control sizes and the few shared pieces
Radix does not have. `src/components/web-ui.tsx` holds the matching components.

| Use | For |
| --- | --- |
| `Button` / `Button primary` | Neutral pill by default. One `primary` per view. |
| `Segmented` | Switching between views. Never underlined tabs. |
| `PageHeading` | Title, one-line description, page actions. |
| `FormGroup` + `Field` | A titled white group, with label, control and hint. |

Rules:

- **Links:** only links inside sentences underline on hover. Navigation, tabs,
  buttons, cards and list links change color or surface. A test enforces this.
- **Color:** one teal. `ui.css` maps Radix's teal to the brand teal; use
  `--ui-ink`, `--ui-muted`, `--ui-fill` and `--ui-line` rather than new grays.
- **Surfaces:** white pages with gray tiles, or a gray page with white groups.
  No borders around cards, and no card inside a card.
- **Text:** 12px is the smallest size. Say each thing once.
- Edit the existing rule in the page's stylesheet; do not append a later override.

Button retains HTML's submit default; set `type="button"` for other actions.

The service renders static React markup with vanilla JavaScript enhancement, not
a hydrated React app. Radix TextField, TextArea and Button render usable native
controls. Select and checkbox deliberately retain native interactions and native
form serialization. Radix's interactive Select/Checkbox require hydration and must
not be substituted into these static forms without adding that architecture.

Dynamic comments and reports clone server-rendered control templates so their
styles match the original page. Keep data attributes on the actual input or
textarea, not the surrounding visual wrapper.

The kit covers the Hooks pages (`hooks.css`) and the account pages (`account.css`,
`src/account-pages.tsx`): workspace, settings, sign-in and device approval.
Marketing and docs pages keep their own layouts and controls in `site.css` and
have not moved to the kit yet.

The site's CSP blocks inline `style` attributes. Use classes, or SVG attributes
for values such as the storage bar. Scripts enable buttons through `disabled`;
`Button` drops Radix's `data-disabled` so an enabled button never looks disabled.

Validation: `bun run check`, `bun test test/hook-ui.test.ts`.

## Hook code editing

`public/hook-editor.ts` progressively enhances hook code fields with CodeMirror 6,
the desktop app's editor engine. Native textareas remain the form source of truth.
Editor changes synchronize into them; imports dispatch `hook-source-replaced`,
and removals dispatch `hook-editor-destroy` before dropping action cards.
The native textarea stays visible if the editor bundle cannot load.

The server bundles this client locally on demand and caches the successful build
in memory. CodeMirror's generated styles use a per-response CSP nonce rather
than allowing unrestricted inline styles. Browser-side syntax highlighting and
local completions work without running user code. Desktop runtime testing,
TypeScript diagnostics and type hovers still depend on the desktop bridge.

## Source validation

Both applications use `packages/hooks/source-validation.ts` with Acorn for strict
async JavaScript bodies and PostCSS for stylesheet syntax. Parsing never runs
hook source. Lifecycle wrappers mirror the runtime's context bindings; actions
are parsed with their separate `context`/`api` parameters. Errors identify the
stage or action and use one-based source line/column positions.

The web checks before publication on both client and server. Browser main-process
checks cover site/global saves, publication, package fetches/imports and test
previews. AI-authored hooks are checked before save review. CodeMirror displays
syntax diagnostics in both applications. Structural validation remains separate.
Runtime errors, missing website elements and external API failures still require
testing on the target website; a syntax pass does not prove correct behavior.
