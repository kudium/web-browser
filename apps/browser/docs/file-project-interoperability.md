# File transfer and linked projects

## v1.0.47 diagnosis

The `project_files` failure occurs before linked-folder resolution. In
`main/mcp.ts`, `mcpArguments` validated most fields as strings. It did not route
the advertised nested `fileRequest` or `scriptRequest` objects through the shared
schema validator, so valid calls returned `Invalid fileRequest`. Both now use
the same nested schemas advertised to external clients.

`stage_upload` was already a private binary transfer, not a missing capability.
Its append contract required independently canonical Base64 chunks, each at
most 262144 decoded bytes, at an exact decoded-byte offset. The reported error
combined bad encoding, padding and encoded-size failures. Without the failed
session's original byte payloads, it does not prove corruption in staging.
Splitting a full Base64 string at a decoded-byte offset can produce that error.
The implementation also lacked status/resume and rejected duplicate accepted
chunks, making a lost response hard to recover from.

`upload_chat_attachment` resolves attachments in a Kudium conversation. It
does not resolve ChatGPT-generated attachments. With no Kudium conversation its
lookup could throw an internal chat error; it now returns actionable transfer
guidance. A ChatGPT `/mnt/data` path belongs to another execution environment.

## Current contract and working MCP example

Use the examples in `mcp/SKILL.md`, also shipped in `packages/mcp/SKILL.md`.
The published tool descriptions contain the complete workflow. This small
binary example uses actual tools without paths:

```js
const staged = await client.callTool({name: 'stage_upload', arguments: {
  uploadAction: 'transfer', name: 'example.txt',
  sourceFile: {type: 'base64', data: 'SGVsbG8K'}
}});
const ready = JSON.parse(staged.content.find(item => item.type === 'text').text);
await client.callTool({name: 'upload_files', arguments: {
  tabId, selector: 'css=input[type=file]', uploadIds: [ready.uploadId]
}});
```

For an image, supply its original bytes encoded as Base64 instead. One-call
Base64 accepts 512 KiB decoded to fit the existing one-megabyte MCP request
limit. Authorized HTTPS `oaiusercontent.com` file references accept up to 64 MiB,
with no redirects, a two-minute download deadline and bounded transfer
concurrency. Unsupported providers must supply bytes. This is explicit file
reference support, not verified automatic ChatGPT attachment injection: a file
ID alone and a private path are insufficient. No arbitrary URL fetch is exposed.

Byte-only files up to 64 MiB use start/append/status/finish. Each chunk is encoded
independently after splitting the original bytes. Offset is a decoded-byte count.
Identical duplicates are accepted without rewriting; differing or overlapping
bytes fail. Verification locks out appends, checks exact total size and SHA-256,
and only then enables attachment. Status returns ready, offset, digest after
verification, limits and expiration. Incomplete files are never attachable.

Storage directories are 0700 and files 0600. Handles are controller-private,
expire 15 minutes after start, and are removed on discard, Stop/session closure
or app shutdown. There is a 128 MiB staging quota and 32-handle limit. Resume
works only within the same authenticated session; a closed session cannot hand
its private IDs to another client. Transfer payloads, signed URLs and return
contents are excluded from activity/audit metadata.

## Project workflow

`get_project` discovers the group folder and approved commands. `project_files`
accepts the existing nested request, keeps safe atomic writes and optimistic
versions, and adds text byte ranges (up to 16 MiB) and file type/mtime metadata.
Binary contents are not decoded as text. Sensitive-file access requires an
explicit flag and native local review; trash always reviews. Generated folders
are omitted from ordinary listings. Relative paths and real symlink containment
are checked against the originating group's project.

`project_terminal discover` returns an exact command registry from package
scripts and lockfiles, including nested packages, plus git status/diff. Run an ID,
then read the returned execution ID for bounded stdout/stderr, exit code and
timestamps. IDs include script and pre/post lifecycle contents, so changed
scripts invalidate an approval. No arbitrary shell parsing is exposed.
Manifest reads use bounded descriptors and reject symbolic-link replacement
between discovery and execution. Metadata is reused within each discovery call.
Sensitive commands always review locally. Existing user-authored action scripts remain
available through `project_scripts`, with explicit local review.

`project_terminal preview` reads the process output, detects a loopback URL and
actual port, verifies HTTP reachability, and opens a tab through Kudium's existing
group tab model. Missing/unreachable URLs return startup output, never a false
ready result. Stop sends TERM to the process tree, escalates after 1.5 seconds,
and read confirms exit. Commands default to a ten-minute deadline, maximum one
hour, including development servers. Unlink, group revocation, controller closure
and browser shutdown stop processes. Execution output stays private to its
controller and is not restored into another session. Package scripts still have
the computer's permissions: this registry is not an operating-system sandbox.

## Validation and migration

Unit tests cover exact nested MCP requests, binary sizes from zero through
several megabytes, Base64/padding/offset errors, duplicate retries, missing
chunks, checksum failure, expiry, ownership, ranges, sensitive-file aliases,
generated listings, command discovery and preview URL validation.

Run `env -u ELECTRON_RUN_AS_NODE ./node_modules/.bin/electron
.erb/scripts/mcp-smoke.cjs --file-project-only` from `apps/browser` for the actual
Electron/official-MCP-client pipeline: a generated 4:5 JPEG, checksum, hidden
native input attachment and decoded dimensions; linked file list/read/atomic
save/stale conflict/restoration; command stdout/stderr; server preview/tab/DOM;
timeout, cancellation and denial. Set `KUDIUM_TEST_PROJECT` to an existing
authorized project for the real project variant. It reads and temporarily adds
a comment to the KudiTrust payroll route, restores it exactly, runs dashboard
lint and bounded build, starts dev, checks preview, and stops it. It never
publishes to Instagram or runs database migrations.

Existing stage/upload/browser tool names and low-level contracts remain. Exact
discovered command text is still accepted for terminal compatibility; arbitrary
terminal commands now fail with registry guidance. User-authored scripts require
explicit review. Refresh client tool discovery after updating the browser;
existing closed-session staged IDs must be recreated. A live connection refresh
still requires External control enabled and the browser's local pairing approval.
