# Chat engines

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
working directory. Each chat uses its own OpenCode session and a short-lived
MCP credential bound by the main process to the existing chat controller.
Browser and project actions run through the same Kudium tool, permission,
activity, group scope and ownership path as Direct API. Native OpenCode tools
are denied. Managed chats are not registered as external AI sessions.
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

Choose **T3 Code** under Engine, then its Provider and Model. Use a T3 build with shared and project-scoped MCP support. Kudium checks this
capability and verifies the saved project transport before dispatching any run.
The installed T3 Code (Beta) build tested on this Mac lacks it and correctly
shows an update message. A newer version number alone is not the compatibility
check. Run T3 Code’s local server first, and sign in to the providers through T3 Code. Kudium discovers its
local runtime and obtains a scoped, expiring CLI-issued credential. Existing
provider sign-ins remain in T3 Code. `T3CODE_HOME` selects another local T3 home;
`KUDIUM_T3_BINARY` can override the executable location.

Each Kudium chat owns one T3 project and thread, retained across browser restarts.
The separate project prevents one chat’s browser token from affecting another
thread. Its temporary HTTP MCP server carries the existing chat-controller token.
Browser tools use Kudium’s shared scope, permissions, activity log and ownership.
T3’s own browser/device tools are disabled for these projects. Full Access maps
to T3’s full-access runtime, and Standard maps to approval-required. Native
provider requests use Kudium’s existing reply UI; native filesystem and shell
work still follow T3’s runtime policy.

Streaming uses authenticated WebSocket tickets and orchestration protocol 2.
Completion matches the dispatched message ID, not an earlier thread run.
Stop revokes the browser token immediately, interrupts that run and detaches its
provider session. Completion also removes the project MCP configuration.
Images are persisted to the owned T3 thread before the message is dispatched.
Direct-provider Thinking and Context window settings are omitted, because T3
owns the model runtime. Rich responses and Group context remain in Kudium.

Only ready, installed providers with known MCP injection paths are listed.
Muse and Pi are excluded, as are OpenCode servers explicitly configured by URL.
This is not a guarantee that every ACP agent supports every browser tool.
Protocol failures require reconnection; inference messages are never silently
resent after a broken connection.

Validation includes `aiT3.test.ts`, `aiT3Transport.test.ts`, the shared managed-MCP
suite, `.erb/scripts/ai-t3-chat-smoke.cjs` (synthetic T3 with real Kudium
main/preload/MCP), `.erb/scripts/ai-t3-server-smoke.cjs` (installed T3 in an
isolated home, including older-build compatibility refusal without inference), and the production composer layout fixture.
The user’s running T3 server also passed authenticated provider discovery.
Real signed-in provider inference has not been exercised by these fixtures.
