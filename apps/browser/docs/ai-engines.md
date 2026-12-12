# Chat engines

AI responsive checks use `set_viewport` to emulate size and optional light/dark
appearance on the target webpage only. They never change Kudium's appearance
preference or Electron's global theme. Each tab keeps its own color scheme across
navigation and native input/screenshot actions. Reset, completion and Stop remove
the emulation. A debugger opened outside this AI connection remains protected.
Regression coverage is in `aiViewportDiff.test.ts`, `aiProtocol.test.ts` and the
local Electron fixture `.erb/scripts/ai-page-color-scheme-smoke.cjs`.

OpenCode and T3 Code use the selected group’s linked Developer folder. Every
engine, including Direct API, shows a small folder breadcrumb just above the composer, with no badge or
project row inside the typing area. Clicking it opens the existing scope
dropdown, which contains the project link/change controls. **Link project folder**
opens the existing folder picker. In **All groups**, the same action first opens
the existing group picker, then continues to linking after selection. For OpenCode
and T3, Send stays disabled while the folder is missing, unavailable or loading.
Linking a folder is optional for Direct API.

The main process resolves and authorizes the directory, not the renderer. Each
chat stays bound to its original group and canonical folder across engine changes.
Changing groups or relinking another folder cannot silently move that chat.
Select its original project or start a new chat for a different one. Unlinking or
revoking access stops active engine work through the existing project authority.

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
working directory. Session, MCP and event requests explicitly target the linked
project directory. Each chat uses its own OpenCode session and a short-lived
MCP credential bound by the main process to the existing chat controller.
Browser and project actions run through the same Kudium tool, permission,
activity, group scope and ownership path as Direct API. Native OpenCode tools
are denied. Managed chats are not registered as external AI sessions.
Model discovery accepts catalogs up to 32 MiB. Other HTTP responses remain
bounded to 8 MiB; only connected model IDs reach the renderer. The installed
catalog was about 8 MiB, which could exceed the previous discovery limit.

Stop aborts both the chat run and the OpenCode session; completion or Stop
revokes the MCP credential and releases tab ownership. The server shuts down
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
or reuses the linked folder as a T3 project and gives each run a private provider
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
project settings remain intact. Full Access maps to T3’s full-access runtime,
and Standard maps to approval-required. Native provider requests use Kudium’s
existing reply UI; native filesystem and shell work still follow T3’s runtime policy.

Older scratch-project bindings migrate to the linked folder automatically on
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
native clicking of Link project folder inside the All groups scope dropdown
and the continued folder picker after selection, with no persistent project UI
in the composer. Run with Electron and `ELECTRON_RUN_AS_NODE` unset.

This changes OpenCode and T3 chats to require a linked folder. Existing browser
MCP tools and Direct API remain available with their existing permissions.
Stable 1.0.49 includes this linked-folder workflow and automatic migration of
older T3 scratch bindings on the next explicit Send.
