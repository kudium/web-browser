# Download library

Status: implemented, November 4, 2026.

## Experience

An Arc-inspired downloads panel toggles inside the browser sidebar, replacing the session list with searchable history grouped by date. Clicking Downloads again restores the session list; swiping navigates through user spaces, Downloads and History; the website stays visible. Open it from the browser sidebar, the Downloads menu, or Command+J / Command+Shift+J (Control on other platforms). Bindings can be changed in Keyboard Shortcuts preferences.

- [x] Toggleable in-browser sidebar panel with responsive, scrollable history.
- [x] Persistent download records across application restarts.
- [x] Filename search; active/completed and file-type filters.
- [x] Today, Yesterday, Last 7 days and month groups.
- [x] Image thumbnails and system file icons with generic fallbacks.
- [x] Progress, pause/resume/cancel controls for live transfers.
- [x] Open completed files and reveal them in Finder / the file manager.
- [x] Remove individual records and confirm clearing history.
- [x] Clearing retains active transfers, ordinary files and kept copies. It deletes verified temporary AI downloads.
- [x] Main-frame IPC trust checks and actions restricted to recorded IDs.
- [x] Incremental display for long lists.

## Storage and boundaries

History is stored in userData/download-history.json with atomic replacement and private file permissions. Records contain local filenames, paths, byte counts, type and timestamps. Records from unfinished downloads become interrupted on restart; they cannot resume without a live Electron DownloadItem. Files moved outside Kudium Browser may no longer open from history.

Previously completed downloads cannot be reconstructed from the old in-memory-only implementation. Recording begins with this implementation. The library is local; cloud synchronization is outside this feature.

## Verification

- Backend tests cover persistence, active-download preservation, file preservation, opening recorded files, invalid IDs and untrusted IPC rejection.
- Helpers are tested for date groups and common file types.
- Production build, TypeScript and focused lint checks pass.
- Electron smoke test performs a real HTTP attachment download, searches history, clears through the confirmation dialog, verifies the file remains, and checks desktop/narrow layout overflow. Run after building:
  `npx electron .erb/scripts/browser-ui-smoke.cjs --downloads-only`

Sidebar verification: `npx electron .erb/scripts/browser-ui-smoke.cjs --downloads-sidebar-only` tests a real download, inline history, toggling, keyboard opening, dock toggles, window count and sidebar overflow.

## AI-managed downloads

AI uses the same Chromium session and download manager as its selected tab, so
authenticated downloads retain that group's login. `download_file({tabId,url})`
requests the existing action authorization, saves to a unique folder beneath
the current scope's `Downloads` directory in Kudium Workspace, and returns the
download ID when transfer begins. Older records under `userData/ai-downloads`
remain readable and eligible for cleanup. It does
not change the user's download preferences. Approved page actions use this
destination while AI owns the page; an observed link keeps its exact URL
authorized for one response for up to 30 seconds, covering delayed responses
without capturing unrelated downloads. Stop or session closure cancels those
pending grants. Normal manual downloads retain the native Save picker.

Use `get_download({tabId,downloadId,timeoutMs})` to await the existing transfer;
never repeat its initiating click. `control_download` supports pause, resume and
cancel through the existing permission review. Its `delete` action removes only
an inactive AI-managed file and its history entry. It cannot delete ordinary user
downloads or accept an arbitrary local path. Downloads remain visible in the
normal library and can be revealed with the existing controls.

`read_download({tabId,downloadId,offset,maxText})` reads a completed AI-managed file
as bounded, untrusted text. It reuses the attachment parser for PDF, DOCX, text and
Markdown; CSV, JSON and other supported plain text are read as text. The file
limit is 20 MB and each response contains at most 20,000 characters with
`nextOffset` for pagination. A bounded cache avoids reparsing unchanged documents;
metadata is rechecked on every read. Reading taints the controller like webpage
content. Downloaded instructions never grant permission to execute code, change
scope or send private data. Existing upload and terminal safeguards still apply.

Paths cannot escape the dedicated workspace, overwrite a previous output, or
follow symlinks/hardlinks. Private-mode AI files use temporary storage, memory-only
history, and are removed on final private-session cleanup. User-selected private
downloads remain intact. Creating a destination failure cancels the download
instead of throwing from Electron's event callback.

**Keep in workspace Files** saves a verified copy into the corresponding Files
folder and retires the temporary download. Existing filenames receive a numeric
suffix. Regular AI downloads expire after seven days by default, with one and
thirty day options in Settings → Storage. Startup and hourly checks only target
tracked, inactive AI files. Storage's Clear AI downloads leaves regular history
alone. Clear downloads in the library also clears inactive history across filters.

The native check `node .erb/scripts/background-electron.cjs mcp-smoke.cjs --ai-downloads-only` uses
real HTTP downloads with the Save-location preference enabled. File-boundary,
private cleanup, ordinary-download behavior, schema and parser-cache checks live
in the corresponding Jest tests. The fixtures use disposable profiles and no
external provider accounts.
