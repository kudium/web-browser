# Project knowledge

## Overview

Kudium Browser brings website tabs, AI, linked project files and terminals into one workspace. This repository is named `touchbox`; the browser package is `kudium-browser`.

## Products and terminology

- Kudium Browser is the desktop browser application.
- Linked projects connect a tab group to a local folder.
- `kudium.workspace.json` holds browser configuration. This file holds user-maintained project knowledge. `AGENTS.md` holds development instructions.

## Links

- Product: https://kudium.com
- Browser downloads and release history: https://browser.kudium.com
- Repository: https://github.com/kudium/web-browser
- Workspace integration documentation: `apps/browser/docs/specs/group-workspace-file.md`

## Architecture and decisions

- AI step lists and scripts stop on observed human verification and hand off the working tab. Handoff messages and saved chat checkpoints carry the same clickable tab, group and space reference. The hand_off tool accepts an explicit tabId. The shared AI request observer tracks in-memory website cooldowns per login session and origin. Recognized transactions require individual review even in Full access. See `apps/browser/docs/specs/ai-permissions.md` for limits and recovery.

- Reels AutoScroll is a local site hook for `www.instagram.com/reels/*`. Sources and native playback test instructions are in `docs/marketplace-hooks/PANEL-HOOKS.md`. The switch starts off on each full page load.

- Chrome Web Store installation limits live in `apps/browser/src/main/extensionPackageLimits.json`. The installer verifies CRX3 signatures and streams extracted files to disk. It allows a 256 MiB download, 128 MiB per file, 512 MiB unpacked, 10,000 entries and a 1 MiB manifest. The optional remote transport test checks Trust Wallet and uBlock Origin Lite without running either extension.

- Custom HTML hook panels can use `kudiumHookPanel.speech` for on-device Kokoro synthesis. The optional verified model download requires native confirmation. Kudium 1.0.63 includes this API. The Read Aloud hook is published separately through the Marketplace editor. The example and API are in `docs/marketplace-hooks/PANEL-HOOKS.md` and `docs/marketplace-hooks/src/listen-article.panel.js`.

- Kudium Workspace provides per-chat working folders for OpenCode and T3 Code across All groups and unlinked groups. Managed group links reuse the Developer project workflow. Browser-wide access to group files requires review or can be disabled under Storage. Full access uses the engines’ own sign-ins and native tools with the Mac account’s permissions. The T3 chat connection is named kudium-chat to avoid existing browser server collisions. In Standard and Ask first on macOS, managed OpenCode chat servers and T3 provider launchers use Seatbelt with a separate temporary home and per-chat file access. This excludes independent hosts and linked external projects. Restricted OpenCode discovery uses a disposable sandbox and can list installed local Ollama models. OpenCode Ollama chats use a small initial browser tool list and fetch additional schemas on demand through the shared AI tool catalog. Managed T3 Codex profiles using Azure CLI sign-in can use a per-turn, deployment-specific Responses relay with Azure Identity in the main process. A single idle chat server can be reused for two minutes within the same chat and provider. Completed AI downloads can be uploaded by ID within the same group and browsing session using existing upload approvals. Recognized OpenCode, Codex and Claude installations can read and update their own file-based sign-in in place through a temporary link in the isolated home. Keychain and atomic file replacement are outside this grant. See `apps/browser/docs/ai-engines.md`. Switching a bound T3 Code or OpenCode chat to All groups opens its separate browser-wide conversation. Switching back restores the project conversation and draft.

- The built-in AI prompt and MCP guide share a compact capability hint. Built-in prompt preloading and tool discovery use the same intent rules in `apps/browser/src/browser/aiToolCapabilities.ts`. Matching a request makes tools discoverable without executing them or changing approvals.

- Clear downloads applies across filters in the current download library. It removes inactive history and deletes verified AI-managed files while keeping ordinary files. Tracked AI downloads in regular windows expire after seven days by default. Settings → Storage offers 1, 7 or 30 days. Keeping a file moves it to durable workspace Files.

The Quick tabs command dialog keeps its height as suggestions change and scrolls results inside the available window. Quick tabs share a persistent login per space and a separate local tab list across restarts. They are never synced or archived. Private and temporary windows retain in-memory tabs and disposable logins. Auto-close supports presets, custom hours and Never. Keep, Move and Copy group actions reuse the searchable GroupPicker.

Group connection controls reuse per-login advanced preferences, so groups sharing a login share proxy and unencrypted-page policy. IP checks run only on request in a separate in-memory session without group cookies. See `apps/browser/Design.md` and `apps/browser/src/utils/groupConnection.ts`.

The browser application lives in `apps/browser`, with Electron main-process code in `src/main` and shared browser models in `src/browser`. The website lives in `apps/web`. Release instructions are in `docs/build-and-release.md`.

Developer project links reuse the existing file preview/editor and shared Git repository discovery. The Links menu reads prepared metadata, rather than starting folder scans or network calls. Project knowledge remains separate from browser configuration.

Workspace JSON changes use event-driven folder watchers and the existing project attention popover for an in-place review. Safe project metadata can refresh immediately; changed scripts and terminal definitions remain pending until approved. Validation reports line and column numbers. Loading project definitions does not execute commands, and existing running terminals retain their directories.

Auto-collapse is an Appearance preference with a one-hour default, custom minute durations, End of day and Never. It changes group expansion only and protects active groups. Its scheduler keeps one timer for the next deadline, with no polling or filesystem reads while waiting.

Notes and to-dos are one feature. A note is a Markdown document whose checkboxes are tasks (`apps/browser/src/browser/noteDocument.ts`). Each task has at most one day: today by default, changeable or removable, and it stays in Today and suggestions until done. Timed to-do reminders were removed in favor of this single date. See `apps/browser/docs/specs/todos-and-suggestions.md`.

Websites can sit side by side as page panels: an ordered, resizable list of up to six, at least 240px each (`apps/browser/src/utils/splitView.ts`). Websites stay together; side panels can be dragged to any side or order around them. See `apps/browser/docs/specs/panel-frames.md`.

AI work stays in the background. It never changes the selected tab or takes keyboard focus unless the user asked to see a tab (`show: true`) or their attention is needed (hand-off, approval); other news uses a toast. Page views are created with `focusOnNavigation: false`, and only the page the user is on takes focus when it loads. See `apps/browser/docs/mcp-connector.md`.

Sidebar layout defaults to Automatic, with icons in a narrow sidebar and a list when both columns fit. Preferences → Appearance sets the default. Sidebar Layout in Favorites options and space menus saves a local override per space. Group View puts collections, groups, Favorites and Quick Tabs beside the selected list. The groups column shows each group’s saved Folder or Stack style. Collapsing to the icon rail temporarily shows stacks. Sidebar stacks use the Favorites grid with up to four distinct tab icons and preserve custom group icons. Use Preferences restores the default.

Sidebar widgets (updates, reading, media and suggestions) share a 6 px vertical gap. Each space remembers its widget order and column locally. Single-column mode keeps those placements. In Group View, a column narrower than 164 px temporarily moves its widgets to the wider column. Expanding restores saved positions without remounting cards.

Widget drags use `liftItem` to keep the live widget mounted while it follows the pointer. Native list and tab reordering uses `useReorderPresentation` for the full item preview and a fitted opening inside the drop target. Each component still decides which moves are valid and saves its own order.

Browser-wide AI configuration uses an explicit registry and the browser preference validator. Changes go through native review and the usual preference save path. Undo history is local, limited to 50 entries and 2 MiB, and excludes settings outside the registry.

Website camera and microphone access requires both a site decision and macOS authorization. The background website-media smoke test uses synthetic devices. Trust Wallet compatibility tests use temporary profiles with no imported accounts. Run `node .erb/scripts/run-trust-wallet-smoke.cjs` from `apps/browser` for the two-process restart test.

Tab layout synchronization distinguishes addresses reported by live pages from explicit navigation. Preserve this distinction across window merges so a delayed history update cannot reload an older document. Detached tabs keep the native page address during metadata saves unless the renderer marks an explicit edit. Pending restores and delayed refresh actions must yield to newer navigation or Stop. The background browser UI smoke tests with `--navigation-sync-only` and `--windows-only --simulate-focus` exercise these paths on loopback.

## Brand and communication

The interface aims for an Apple-inspired clean, calm design with clear hierarchy, restrained color and familiar controls. See `apps/browser/Design.md` and `AGENTS.md` for the full design requirements.

For public launch artwork, explain separate browsing accounts in everyday language, such as multiple Gmail and WhatsApp accounts, each in its own folder. Prefer concrete account examples over technical terms such as session or isolation. Keep artwork clean and polished, with restrained illustrations and few words. Generate AI artwork in ChatGPT. Launch drafts require user confirmation before posting.

## Social profiles

- LinkedIn: https://www.linkedin.com/company/kudium/. Verified by its kudium.com website and existing Kudium Browser update. Publish browser announcements from this company page, as requested by the user, rather than the personal profile.
- Preferred LinkedIn admin tab: `kudium://tab/95d656ae-5aff-45ca-81a6-43380a64128e?group=00dba4b0-bc54-4da4-b39f-7364d87948db&space=default`. The user explicitly provided this tab for ongoing use. It points to Kudium company page 108319108's admin posts view. Reuse this managed session before asking for LinkedIn sign-in.
- X: https://x.com/kudiumHQ. Public profile identifies Kudium Browser and links browser.kudium.com.
- Reddit community: https://www.reddit.com/r/KudiumWebBrowser/. Rules include civility and no spam.
