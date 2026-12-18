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

Quick tabs share a persistent login per space and a separate local tab list across restarts. They are never synced or archived. Private and temporary windows retain in-memory tabs and disposable logins. Auto-close supports presets, custom hours and Never. Keep, Move and Copy group actions reuse the searchable GroupPicker.

Group connection controls reuse per-login advanced preferences, so groups sharing a login share proxy and unencrypted-page policy. IP checks run only on request in a separate in-memory session without group cookies. See `apps/browser/Design.md` and `apps/browser/src/utils/groupConnection.ts`.

The browser application lives in `apps/browser`, with Electron main-process code in `src/main` and shared browser models in `src/browser`. The website lives in `apps/web`. Release instructions are in `docs/build-and-release.md`.

Developer project links reuse the existing file preview/editor and shared Git repository discovery. The Links menu reads prepared metadata, rather than starting folder scans or network calls. Project knowledge remains separate from browser configuration.

Workspace JSON changes use event-driven folder watchers and the existing project attention popover for an in-place review. Safe project metadata can refresh immediately; changed scripts and terminal definitions remain pending until approved. Validation reports line and column numbers. Loading project definitions does not execute commands, and existing running terminals retain their directories.

Auto-collapse is an Appearance preference with a one-hour default, custom minute durations, End of day and Never. It changes group expansion only and protects active groups. Its scheduler keeps one timer for the next deadline, with no polling or filesystem reads while waiting.

Notes and to-dos are one feature. A note is a Markdown document whose checkboxes are tasks (`apps/browser/src/browser/noteDocument.ts`). Each task has at most one day: today by default, changeable or removable, and it stays in Today and suggestions until done. Timed to-do reminders were removed in favor of this single date. See `apps/browser/docs/specs/todos-and-suggestions.md`.

Websites can sit side by side as page panels: an ordered, resizable list of up to six, at least 240px each (`apps/browser/src/utils/splitView.ts`). Websites stay together; side panels can be dragged to any side or order around them. See `apps/browser/docs/specs/panel-frames.md`.

AI work stays in the background. It never changes the selected tab or takes keyboard focus unless the user asked to see a tab (`show: true`) or their attention is needed (hand-off, approval); other news uses a toast. Page views are created with `focusOnNavigation: false`, and only the page the user is on takes focus when it loads. See `apps/browser/docs/mcp-connector.md`.

Favorites layout defaults to Automatic: icons in a narrow sidebar, a list when it is wide enough, with an Undo toast when it switches.

## Brand and communication

The interface aims for an Apple-inspired clean, calm design with clear hierarchy, restrained color and familiar controls. See `apps/browser/Design.md` and `AGENTS.md` for the full design requirements.

For public launch artwork, explain separate browsing accounts in everyday language, such as multiple Gmail and WhatsApp accounts, each in its own folder. Prefer concrete account examples over technical terms such as session or isolation. Keep artwork clean and polished, with restrained illustrations and few words. Generate AI artwork in ChatGPT. Launch drafts require user confirmation before posting.

## Social profiles

- LinkedIn: https://www.linkedin.com/company/kudium/. Verified by its kudium.com website and existing Kudium Browser update. Publish browser announcements from this company page, as requested by the user, rather than the personal profile.
- Preferred LinkedIn admin tab: `kudium://tab/95d656ae-5aff-45ca-81a6-43380a64128e?group=00dba4b0-bc54-4da4-b39f-7364d87948db&space=default`. The user explicitly provided this tab for ongoing use. It points to Kudium company page 108319108's admin posts view. Reuse this managed session before asking for LinkedIn sign-in.
- X: https://x.com/kudiumHQ. Public profile identifies Kudium Browser and links browser.kudium.com.
- Reddit community: https://www.reddit.com/r/KudiumWebBrowser/. Rules include civility and no spam.
