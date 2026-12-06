# Local documents

Use File > Open File (Command-O on macOS, Control-O elsewhere), paste a
`file:///...` URL or an absolute path in the address bar, or drop a document onto
the space sidebar or tab header. Documents open through the normal tab model,
sharing the selected group's tab flow and local workspace persistence. Folder
and Kudium manifest drops retain their existing project/import behavior.
HTML and PDF files advertise a Viewer association for Finder's Open With after
installation. The app handles macOS `open-file`, startup arguments and
second-instance arguments without changing the user's default applications.

The browser can display HTML, PDF, text, JSON, XML, common images and supported
Chromium audio/video formats. Actual codec support depends on Electron. The
picker and download action reject directories and executable files. File paths
must be local: remote file hosts and UNC paths are unsupported. Missing files
or unavailable cloud files report ordinary filesystem/navigation errors.

Downloads has an Open in browser action for supported document extensions. It
reuses the existing completed-file identity checks and preserves private-window
ownership. Local visits use the existing history and address suggestions;
private browsing does not record them. Local file paths are excluded from cloud
workspace sync and portable manifests. Files themselves are never uploaded or
copied to another computer by opening them.

Document views retain sandboxing, context isolation, disabled Node integration
and web security. HTTP websites cannot use local-file navigation or popups to
gain file access. The trusted app UI remains confined to its own app document.

## AI and MCP

The existing `new_tab`, `new_group` and `navigate` tools accept local file URLs.
For example, `new_tab({tabId: "source", url:
"file:///Users/example/Documents/letter.html"})` opens a normal scoped tab.
Use `list_tabs`, then `read_page` with the resulting tab ID to inspect it.
The normal cancellation, 30-second navigation deadline and tab ownership apply.

Full access can open regular browser documents outside the linked project.
Standard and Ask first are limited to the current scope's already opened local
documents or the selected tab's linked project. Ask first keeps its ordinary
action confirmation. Connector ceilings, locked groups and private-session
checks still apply. Network downloads and AI provider URLs remain HTTP(S)-only.
Reading a local document does not authorize uploading it; uploads retain their
existing access-mode and website checks.

Regression checks cover path encoding, document selection, owner cancellation,
history, downloaded-file identity, menu construction and tab scope. The real
Electron/MCP fixture `.erb/scripts/ai-scope-remote-smoke.cjs` also verifies Full
file opening/reading and Standard denial of an unrelated local file.
