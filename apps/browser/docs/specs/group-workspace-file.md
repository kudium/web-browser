# One workspace file for groups and projects

`kudium.workspace.json` is the canonical document for exporting a tab group,
linking its project folder, and importing either the file or its folder into a
space. It uses the existing version 1 workspace schema and save path. Old
`*.kudiumbrowser-group.json` exports remain readable through a migration adapter;
new exports do not create that second format.

```json
{
  "version": 1,
  "group": { "name": "Research", "slug": "research", "display": "folder" },
  "project": { "path": ".", "knowledge": ".kudium/project.md" },
  "tabs": [{ "url": "https://example.com/", "title": "Example", "pinned": true }],
  "scripts": [],
  "ai": { "trusted": false }
}
```

The file carries group names, aliases, display, emoji and home URL; tab titles,
pins and default URLs; project editor settings; commands, terminal definitions,
skills and origin-scoped hook source. Hook configuration uses the existing
`developer` array of `{origin, config}` objects and existing hook validator.
The same browser-to-manifest projection keeps linked files current.

Tab `defaultURL` is written only when it differs from `url` after URL
normalization. When omitted, importing or restoring a tab uses `url` as its home
URL. Different paths, query strings and fragments remain explicit. Existing files
with duplicate values stay readable and become compact on the next browser save
or export.

Project knowledge lives separately in `.kudium/project.md`. Use it for the
project overview, terminology, architecture decisions, brand guidance, and
website, documentation or social links. The manifest's `project.knowledge`
references a relative Markdown file inside the linked folder, so an existing
`PROJECT.md` can be used instead. Unknown JSON fields remain rejected.

With project browser instructions enabled, linking creates a neutral starter
only when the referenced file is missing and adds the reference to `AGENTS.md`.
Opening an older linked project adds the missing reference without changing its
group settings. Refresh, rename, browser sync and unlink never rewrite or delete
knowledge. Edit the Markdown in your editor; keep credentials out of it.

The managed agent reference and Chat instructions ask AI to keep important,
verified project facts, links and lasting decisions in this file. Updates preserve
unrelated notes, exclude secrets, guesses and routine activity logs, and use the
existing project access and write approval flow.

`get_workspace_config` returns the notes separately as `projectKnowledge` after
checking the addressed group's Developer folder access. Built-in Chat includes
the selected project's notes as reference data for new requests, including
external engines. Collection or unlinked scopes contribute no automatic notes.
Empty starter content is omitted. Reads are fresh and capped at 64 KiB, with at
most 12,000 characters sent to AI and explicit truncation metadata. Symlinks and
paths outside the linked folder are refused. These notes never authorize
actions, and listed URLs are not opened automatically. Resumed requests retain
their original context; the workspace tool can retrieve fresh notes.

Export defaults to the canonical filename in the linked project folder. Its
project path is relative to that file. Saving the export elsewhere removes the
relative path instead of embedding a private absolute path. Import can then
choose a project folder, or import only the group. An unlinked group export has
no project reference and never grants access to the folder containing it.
Project paths cannot escape through `..`, absolute paths or symlinks.

Import reuses the reviewed group transfer. It creates a fresh browser profile,
includes no cookies or private credentials, leaves all imported hooks disabled,
and does not execute saved commands or raise AI access. Project linking is part
of that review. An existing file for another workspace is not overwritten.
Permission settings remain declarative until separately applied through the
existing workspace review. Canonical files are bounded to 256 KB and 500 tabs;
the legacy reader keeps its earlier 8 MB file ceiling.

Run the group transfer, sidebar drop, workspace manifest, project workspace and
AI workspace regressions. They cover legacy conversion, canonical round trips,
relative project linking, disabled hooks, renamed-file/folder detection and
portable exports without unintended folder authority.

External workspace edits use one event-driven watcher per linked folder. Safe project metadata updates the link catalog directly. Other configuration changes are reviewed in the existing Developer project attention popover without relinking; pending commands and terminal definitions are not applied before approval. The review rechecks source, scope and file freshness, retains local-only items and running terminals, and can remove previously declared scripts or stopped terminals that were removed from the JSON. JSON errors identify their line and column.
