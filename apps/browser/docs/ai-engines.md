# Chat engines

AI responsive checks use `set_viewport` to emulate size and optional light/dark
appearance on the target webpage only. They never change Kudium's appearance
preference or Electron's global theme. Each tab keeps its own color scheme across
navigation and native input/screenshot actions. Reset, completion and Stop remove
the emulation. A debugger opened outside this AI connection remains protected.
Regression coverage is in `aiViewportDiff.test.ts`, `aiProtocol.test.ts` and the
local Electron fixture `.erb/scripts/ai-page-color-scheme-smoke.cjs`.

## Kudium Workspace

All groups and groups without a linked project can start OpenCode and T3 Code
immediately. Kudium creates a working directory per chat under the browser
profile's `Kudium Workspace/Browser/Chats` or `Kudium Workspace/Groups/<id>/Chats`.
Group directory names are derived from stable group and space IDs. Renaming a
group keeps its files in place. In private browsing the workspace lives in
temporary storage. Provider-side history follows the provider's own policies.

Use **Use Kudium Workspace** in group settings or Developer to link the group's
managed Files folder. **Link Folder** still opens the native folder picker.
An unavailable external project requires reconnection. Hover over the folder above the composer to see its full path. Click to open
the linked folder or Kudium Workspace in Finder. The scope picker
still switches groups. Choosing a group alone never opens a folder dialog.

Use **Settings → Storage → Kudium Workspace** to open the folder in Finder,
measure local storage, change download retention, clear inactive AI downloads
or disable browser-wide access to group files. Reading or writing group files
from All groups requires a review for each request. Shared file operations also
require review. Use the group's normal scope to work within a linked project.

The main process resolves and authorizes the directory. Each
chat stays bound to its original group and canonical folder across engine changes.
Changing groups or relinking another folder cannot silently move that chat.
When you change scope in a project chat, Kudium opens a separate conversation
for that scope. **All groups** uses the browser-wide Kudium Workspace. Returning
to the original group restores its conversation and draft. Messages, files,
attachments and drafts stay in their original conversation. Changing the scope
does not send a message. Restore a missing folder before resuming a linked chat.
Full access applies within the chosen scope. Unlinking or revoking access stops
active engine work through the existing project authority.

Open the model picker in the chat footer. Select **OpenCode** under Engine,
then choose a connected Provider and Model. Provider and model choices reuse
the shared select and searchable GroupPicker. The model list is a separate,
bounded dropdown, including for large catalogs. Switching back to Direct API
restores the existing provider, model and encrypted credential profile.

OpenCode must be installed and signed in using OpenCode's own authentication.
Kudium discovers its connected models through the installed server API. It does
not import authentication files or expose provider keys to the renderer. Enable
local browser control in External AI settings if it was previously disabled.
OpenCode's own model configuration controls inference settings; the direct
provider's Thinking and Context window controls are omitted for this engine.
Rich responses and Group context continue to use Kudium's settings.

Kudium starts a password-protected loopback OpenCode server in a disposable
working directory. Session, MCP and event requests target the working directory for that chat. Each chat uses its own OpenCode session and a short-lived
MCP credential bound by the main process to the existing chat controller.
Browser and project actions run through the same Kudium tool, permission,
activity, group scope and ownership path as Direct API. Native OpenCode tools are disabled unless Full access is active. Managed chats are not registered as external AI sessions.
Model discovery accepts catalogs up to 32 MiB. Other HTTP responses remain
bounded to 8 MiB; only connected model IDs reach the renderer. The installed
catalog was about 8 MiB, which could exceed the previous discovery limit.

Stop aborts both the chat run and the OpenCode session; completion or Stop
revokes the MCP credential and releases tab ownership. Kudium keeps at most one idle managed server per browser host for two minutes.
Reuse requires the same chat, group, folder, provider, MCP origin and sign-in
file revision. Each turn reconnects MCP with a fresh grant. Stop, failed turns
and disposal discard the affected server. The linked-project server stops
when the browser AI host is disposed. OpenCode retains its own chat history.

Do not pass per-message `tools` overrides to OpenCode: the compatibility API
replaces the session permission rules with those overrides. Set the session
rules once, deny native tools and allow only that chat's MCP tool prefix.

Validation:

- `src/__tests__/aiOpenCode.test.ts`: sanitized model discovery, fragmented SSE,
  session reuse, initial history, native-tool policy, Stop and disconnection.
- `src/__tests__/mcpManagedEngine.test.ts`: main-issued controller binding,
  forged header rejection and credential revocation.
- `.erb/scripts/ai-opencode-smoke.cjs`: installed OpenCode against a local test
  model and real MCP. Run with `NODE_PATH="$PWD/node_modules" node` from
  `apps/browser`.
- `.erb/scripts/ai-opencode-chat-smoke.cjs`: installed OpenCode and real Kudium
  main/preload IPC. Exercises browser tools, Full access, session list, Stop
  and ownership cleanup. Run with Electron and `ELECTRON_RUN_AS_NODE` unset.
- `.erb/scripts/ai-reply-layout-smoke.cjs`: production renderer and stylesheet,
  engine/provider/model switching, bounded model lists, both themes at 368/640px.

The installed OpenCode API tested here is 1.18.31. This is an API integration,
not a version-gated plugin adapter. Real paid-provider inference and account
sign-in were not exercised by the deterministic fixtures.

## Troubleshooting model access

A model in OpenCode's catalog is configured or advertised, not guaranteed to be
available at the provider. Kudium classifies unavailable-model, authentication,
usage-limit and service failures without exposing provider response bodies.
Choose another model when the provider says a selected model is unavailable.
For Ollama, the model IDs in OpenCode's provider configuration must match the
installed IDs reported by Ollama. Restart the engine host after editing global
OpenCode configuration so its server and cached catalog load the new settings.

## T3 Code

Choose **T3 Code** under Engine, then its Provider and Model. Start T3 Code’s
local server and sign in through T3 Code. Kudium discovers its local runtime
and obtains a scoped, expiring CLI-issued credential. Existing sign-ins remain
in T3 Code. `T3CODE_HOME` selects another local T3 home;
`KUDIUM_T3_BINARY` can override the executable location.

Current T3 builds do not expose central external MCP settings. Kudium registers
or reuses the chat working folder as a T3 project and gives each run a private provider
launcher for Codex, Claude or local OpenCode. The launcher inherits the selected
provider’s installed executable, configuration and sign-in home. It supplies the
scoped browser connection without editing `.mcp.json`, `.codex/config.toml`,
OpenCode project files or authentication files. Temporary files stay outside the
project in owner-only directories and are removed after completion or Stop.

Each run has a separate temporary T3 provider instance, so rotated browser
credentials cannot reuse a previous provider’s MCP catalog. The instance is
removed after the provider session detaches. T3’s own browser and device tools
are temporarily disabled for the registered project and restored afterwards;
concurrent Kudium chats retain that guard until the last one finishes. Other
project settings remain intact. The private browser connection uses the name `kudium-chat`
to avoid collisions with existing `kudium-browser` connections.

**Full access** uses normal provider sign-in and native tools for both T3 Code
and OpenCode. The chat directory is a working folder. The provider process
can access other locations allowed by the Mac account. T3 receives full-access
mode. A change of access mode prevents OpenCode server reuse across that boundary.

**Standard and Ask first** keep the following restrictions for managed chats.
T3 receives approval-required mode. For these chats Kudium requests read-only Codex operation with shell tools
disabled, disables Claude built-in tools and limits OpenCode to Kudium MCP.
For these macOS chats, Kudium launches the OpenCode chat server and T3
provider binaries through the native Seatbelt sandbox. Missing sandbox support,
unsupported executables and policy failures stop the launch. The sandbox-exec
interface is deprecated and may disappear in a future macOS release.

Each launch gets a fresh home and temporary storage. The provider can write
to its chat directory and disposable runtime. It can read required system
resources, its executable and applicable generated configuration. HTTPS and
selected local connections remain available. No VM or project copy is needed.
Managed launches recognize standard provider installations and custom
installations on the browser’s PATH under the user home, /opt or /usr/local.
For custom paths, directories and the resolved executable must be user or root
owned and protected from group and other writes. Managed launches grant
the matching provider permission to read and update its existing sign-in
file in place. It can overwrite the contents, but cannot delete the original
file or create files alongside it.
A temporary link in the disposable home points to the original file. Kudium
does not read its contents. The provider can read the whole account file,
including other accounts saved in that same file. This is a path check,
not publisher verification. Unrecognized executables, symlinked account files,
Keychain-only accounts and refreshes requiring atomic file replacement may need
the user to authenticate in the original provider. Other home files stay
outside the grant.
Managed model discovery runs OpenCode inside a disposable sandbox. Its
30-second cache is invalidated when sign-in file metadata changes. T3
checks provider readiness, approval mode, environment compatibility and
native executable availability. Neither check sends a paid inference request
or guarantees account entitlements.
OpenCode receives the selected provider's inline configuration directly.
When the inline configuration leaves Ollama unconfigured, managed discovery
also checks the local Ollama catalog on port 11434. The request has a 1.5 second
deadline, a 2 MiB limit and no redirects. It never starts Ollama or downloads
models. Choosing an installed Ollama model provides that model and loopback
endpoint to OpenCode. Changing local models creates a fresh server.
The isolated server starts in an empty working directory separate from its
database, logs and caches. Requests still target the authorized chat folder.

For OpenCode models identified by `ollama/`, Kudium sends six common
browser tools, discovery and execution helpers, and up to four tools matched
to the current request. The connection retains only the selected names.
`discover_tools` returns additional schemas and workflow guidance on demand.
`use_tool` routes the original name and arguments through the same validation,
chat ownership, scope checks and approvals as a direct MCP call. Discovery
can cost an extra model turn. Other engines and external MCP clients still
receive the full catalog.

Managed T3 launches use a clean environment without inherited provider
instance variables. Kudium does not copy login files. For Codex profiles
using Azure CLI sign-in, the main process can relay streamed Responses
requests for the selected deployment. This supports user-owned ~/.codex
and ~/.codex-* profiles with a protected config.toml, an Azure OpenAI or
Cognitive Services /openai/v1 endpoint and subscription-specific Azure CLI
authentication. The Azure CLI must be signed in and available on Kudium’s PATH.
Kudium uses Azure Identity and never executes commands from the profile.
Each turn gets a random loopback route. Only streaming POST requests for the
selected model are accepted, up to 16 MiB. The relay rejects redirects and
closes on cancellation or completion. The sandbox receives neither an Azure
credential nor a link to the Codex sign-in file in this mode.

This boundary covers launched providers. The independent T3 host, other MCP
clients, linked external projects and Kudium itself remain
outside it. Kudium brokers browser and workspace tools separately. Managed chats cannot run commands through the Kudium project tool. They can upload chat attachments, staged
files or a completed AI-managed download with upload_files(downloadId).
Use downloadTabId for another source tab in the same group and browser
session. Existing destination review and file validation still apply.
Providers and T3 may retain their own history.

Older scratch-project bindings migrate to the selected workspace automatically on
explicit Send. Kudium conversation history remains intact; migration creates a
new T3 thread without deleting the old scratch project or its threads. A chat
already bound to another linked folder requires its original project or a new chat.

Commands use T3’s direct orchestration payload, including the required message
actor and creation source. Existing threads receive follow-up messages without
being relaunched through the empty-thread launch API.

Streaming uses authenticated WebSocket tickets and orchestration protocol 2.
Completion matches the dispatched message ID, not an earlier thread run.
Stop revokes the browser token immediately, interrupts that run and detaches its
provider session. Completion also removes the private provider configuration.
Images are persisted to the owned T3 thread before the message is dispatched.
Direct-provider Thinking and Context window settings are omitted, because T3
owns the model runtime. Rich responses and Group context remain in Kudium.

Only ready, installed providers with known MCP injection paths are listed.
Only Codex, Claude and local OpenCode are supported by the private launcher.
OpenCode servers explicitly configured by URL are excluded.
This is not a guarantee that every ACP agent supports every browser tool.
Protocol failures require reconnection; inference messages are never silently
resent after a broken connection.

Validation includes `aiT3.test.ts`, `aiT3ProjectMcp.test.ts`,
`aiT3Transport.test.ts`, the shared managed-MCP suite,
`.erb/scripts/ai-t3-chat-smoke.cjs` (synthetic T3 with real Kudium
main/preload/MCP), and `.erb/scripts/ai-t3-server-smoke.cjs` (installed T3 in an
isolated home without inference).

`.erb/scripts/ai-t3-installed-chat-smoke.cjs` is an opt-in signed-in provider
check against a synthetic browser MCP. It creates and deletes its own private
T3 project and does not change websites. Run from `apps/browser` with:

```sh
NODE_PATH="$PWD/node_modules" node .erb/scripts/ai-t3-installed-chat-smoke.cjs
```

It defaults to `codex/gpt-6.1-sol`. Set `KUDIUM_T3_TEST_MODEL` to another ready
provider/model, for example `claudeAgent/claude-sonnet-5-5`. This uses the
provider’s inference allowance. Both installed Codex and Claude have passed two real signed-in turns and a
cancelled third run against the scoped fixture MCP while preserving existing
linked-project configuration.

## Validation and migration notes

`aiEngineProjectNotice.test.tsx` verifies linking through the shared Developer
picker, All groups routing, missing folders and stale picker completions.
Engine tests cover project binding, old T3 binding migration, concurrent scope
guards, preserved configuration and per-project OpenCode requests. The production
composer fixture tests both engines at 368px and 640px in light/dark, including
sending with no linked project and explicitly choosing a project folder.
Run the background Electron fixtures from `apps/browser`.

```sh
node .erb/scripts/background-electron.cjs ai-reply-layout-smoke.cjs
node .erb/scripts/background-electron.cjs ai-opencode-chat-smoke.cjs --browser-wide
node .erb/scripts/background-electron.cjs ai-t3-chat-smoke.cjs --browser-wide
node .erb/scripts/background-electron.cjs ai-t3-chat-smoke.cjs --managed-group
```

Both chat fixtures also accept `--unlinked-group`. Without flags they check
external project links. Stable 1.0.49 required a linked folder for both engines.
