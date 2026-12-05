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
  "project": { "path": "." },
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
