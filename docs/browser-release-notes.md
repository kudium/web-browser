Safer background hooks and steadier AI.

- Add hook page.getIdleState and page.reloadIfIdle APIs. Native event tracking checks user attention, AI ownership and active work without background polling. Guarded reloads recheck scope and unsaved forms, support Stop cancellation, and never request focus or bypass beforeunload.
- Keep AI page color-scheme previews scoped to the selected page, with cleanup on completion, failure and cancellation. Browser chrome and unrelated pages retain their appearance.
- Replace sticky Autofill save confirmations with the shared countdown toast after confirmed login, password, form and field saves.
- Handle website app links through the existing external-app permission dialog, with clear feedback if the registered app cannot launch.
- Show the compact linked-project breadcrumb and Link folder action across Direct API, OpenCode and T3 Code engines.
- Add evaluate activity receipts with intent, frame and script hash, plus optional redacted argument and script diagnostics.
- Run native page-theme and hook-idle regression fixtures before signing both Mac installers.

Hook migration: getIdleState and reloadIfIdle require Kudium Browser 1.0.50 or later. Hooks supporting earlier versions must feature-detect the APIs and keep a working fallback. requested:true means a reload was dispatched, not that it completed or renewed a login. Website fixed session expiry still applies. Existing browser tools and page.reload remain available.

Versions 1.0.18 and 1.0.19 require one manual installation of 1.0.20 or later to restore update checks.
