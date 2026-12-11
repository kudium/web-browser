# T3 Code integration investigation

Inspected upstream `pingdotgg/t3code` at commit
`fd536e1a9968caf996716a951c92d4cb738f2ad4`. This is a source and protocol review,
followed by the local implementation described in [ai-engines.md](ai-engines.md).
The source investigation below records the available interfaces and limitations.
It does not establish live multi-provider inference coverage.

## Finding

T3 Code is a feasible shared backend for Kudium chat. It runs installed agents
using their existing sign-ins and provides provider instances, model catalogs,
thread lifecycle, streaming projections, approvals and interruption through one
control plane. The earlier statement that T3 needed to expose an interface was
too restrictive: a documented outside-agent MCP interface already exists.

Upstream currently names Claude Code, Codex, OpenCode, Grok Build, Antigravity,
Kiro, Pi, Muse Code, fx and ACP agents. Availability depends on installed,
enabled and authenticated provider instances. The repository is MIT licensed.

## Interfaces confirmed in source

- [Outside agents](https://github.com/pingdotgg/t3code/blob/fd536e1a9968caf996716a951c92d4cb738f2ad4/docs/user/outside-agents.md):
  OAuth MCP access, provider/model discovery, thread launch, read, message, wait
  and interrupt. Outside apps can launch top-level threads. Agent-in-thread
  tools such as delegation are a different scope and are not needed here.
- [RPC contracts](https://github.com/pingdotgg/t3code/blob/fd536e1a9968caf996716a951c92d4cb738f2ad4/packages/contracts/src/rpc.ts):
  `server.getConfig`, provider refresh, orchestration launch and command
  dispatch, `subscribeThread` streaming and force stop.
- [Orchestration contracts](https://github.com/pingdotgg/t3code/blob/fd536e1a9968caf996716a951c92d4cb738f2ad4/packages/contracts/src/orchestrationV2.ts):
  `run.interrupt`, runtime requests and `runtime-request.respond`, provider
  capabilities, run/thread identity and failure states.
- [Authentication HTTP contracts](https://github.com/pingdotgg/t3code/blob/fd536e1a9968caf996716a951c92d4cb738f2ad4/packages/contracts/src/environmentHttp.ts):
  authenticated WebSocket tickets and bounded thread snapshot/transcript APIs.
- [CLI](https://github.com/pingdotgg/t3code/blob/fd536e1a9968caf996716a951c92d4cb738f2ad4/docs/user/cli.md):
  headless `t3 serve` and `t3 thread` with provider/model options, JSON output,
  wait and question/failure exit states.

MCP event subscriptions expose milestones, not a guaranteed token-by-token
chat stream. Use the thread streaming RPC for responsive incremental rendering.
The contracts/provider packages are private workspace packages, so this is not
an independently published stable SDK. Keep a small versioned transport adapter
and detect incompatible capabilities rather than copying orchestration internals.

## Recommended architecture

Make T3 Code an optional Engine in the existing chat picker. Connect to the
user's existing T3 server through its supported authentication, retain provider
credentials in T3/its agents, and discover the configured provider instances and
models. Reuse Kudium's provider/model components and bounded model dropdown.

Map each Kudium chat to one owned T3 thread. Subscribe to that thread's
projections, send messages through its lifecycle, forward questions/approvals
into the existing Kudium controls, and interrupt only the owned run on Stop.
Restore the mapping on reconnect without creating duplicate threads.

Supply Kudium's authenticated MCP endpoint through T3's shared or project MCP
configuration. Scope the credential to the intended chat/group, revoke it on
completion/Stop, and use the existing Kudium controller/tool permission path.
Do not grant native agent filesystem/shell work by accident or assume that
Kudium's Full access can override T3's authenticated scope/native capabilities.

## Material gaps to verify

[T3's Tools documentation](https://github.com/pingdotgg/t3code/blob/fd536e1a9968caf996716a951c92d4cb738f2ad4/docs/user/tools.md)
says injected MCP servers currently reach Claude, Codex, Grok Build, OpenCode and
ACP agents, with these limitations:

- Muse Code and Pi do not yet receive the shared MCP servers.
- OpenCode 1.x receives them only when T3 starts the OpenCode server, not when
  attaching to a server by URL.
- ACP agents lacking URL-server support need the command-server bridge or MCP
  gateway path.

Therefore broad chat coverage does not yet guarantee browser automation through
every harness. Hide or explain providers lacking the required browser-tool
capability, and verify it before advertising full support.

The first proof of concept should connect to T3, discover providers, create one
owned thread, stream a reply, use a synthetic Kudium browser tool and Stop while
that tool is running. Then test authentication renewal, reconnect/thread reuse,
questions, native approvals, model switching and tab-ownership cleanup against
Codex, Claude and OpenCode. No real threads were launched during this review.


## Implemented connection

The implementation uses the authenticated local RPC connection for settings,
project creation, thread launch and streaming. CLI-issued headless session tokens
work for RPC but are not outside-agent MCP OAuth credentials. Kudium therefore
does not reuse one credential across those distinct authentication paths.
Per-project MCP configuration uses `server.updateSettings` and the shared T3
settings contract, preserving other projects. No provider credentials are copied.

Provider discovery was verified against the running installed T3 server. Its
bundled settings contract predates shared/project MCP servers. The installed
build cannot run this browser integration yet, and the adapter now rejects it
with an update message before creating projects or threads.
Regression fixtures cover streamed and instant completion, old-run rejection,
questions, failure, disconnection, Stop during dispatch, image persistence,
thread reuse and browser-token cleanup. See the engine documentation for the
installed-server and real Kudium main/preload integration fixtures.
