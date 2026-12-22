# Chrome Web Store, uBlock Origin Lite and AdGuard acceptance, December 22, 2026

Google's frontend sometimes still disables Add to Chrome and shows Switch to
Chrome on Electron 45 / Chromium 156 despite the store-only compatibility hint.
Do not treat Google's page controls as reliable. On a registered store detail tab,
the existing Extensions menu now offers **Install this extension…**. It invokes
the same document-bound installer as store IPC: remote package verification,
immutable permission review, target-profile ownership and queued rollback remain
in effect. Unregistered tabs, wrong owners and non-store/detail URLs cannot use it.
No separate install UI or bypassed consent path was added.

The live fixture passes with uBlock Origin Lite 2026.1218.1630 and AdGuard AdBlocker 5.6.3.23 on macOS arm64.
The report records the actual install and removal routes. Review answers are
controlled and all profiles are disposable.

The actual worker now starts without errors. Chromium exposes distinct `browser`
and `chrome` objects; uBlock chooses `browser`, while the dependency originally
populated only `chrome`. The reproducible preload patch shares the implemented
compatibility namespaces with both objects. Classic and module worker fixtures
verify command metadata through real IPC, frame APIs, profile storage separation
and absence of extension APIs on normal websites. Promise-based calls now reject
transport/authorization failures. Callback callers receive scoped lastError that
is removed after the callback. Native-port disconnect error details remain open.

Electron 45.5.0 skips the extension URL loader when a session has webRequest
listeners. The earlier test omitted those listeners, so a successful result
did not establish that filtering worked in normal tabs. The fixture now applies
production network preferences with built-in blocking disabled. Six lists are
enabled. The tracker is redirected to uBlock's noop.txt and never reaches the
local server. The same endpoint receives one request each from a regular group
without the extension and a private session. A trusted-site exception allows
the tracker, a session rule blocks a test request, and ordinary resources load.

The second verified package, AdGuard, initializes its enabled lists asynchronously.
The fixture waits for its base list before checking the local server. AdGuard
blocked the tracker alone and with uBlock Lite active. After disabling AdGuard
through the management menu, the request was again redirected to uBlock Lite's
packaged resource. The check also decodes a real AdGuard service worker icon and
checks the pixel values of a tab-specific icon set through the callback API.

Kudium uses Chromium's `testMatchOutcome` in each group's extension manifest
document for Manifest V3 extensions with declarative request permissions and
granted host access to the page, initiator and destination. An off-thread
index maps matched static IDs to actions. Dynamic and session actions are
looked up in the same extension context. The adapter handles HTTP(S) blocks,
top-level allowAllRequests exceptions and subresource redirects to extension
files. A cancellation takes precedence over a redirect. Matching has a 500 ms
deadline. On failure or timeout the browser's other policies remain in effect.

This is partial support. Requests can pass before an extension initializes
its lists. Hostless rules, arbitrary redirects, header edits, full frame
inheritance, native rule counters and imperative webRequest callbacks are
outside this adapter. Electron reported unknown native permissions and API
binding warnings during the AdGuard run. The compatibility layer implements
some APIs separately, and the network checks do not establish parity with Chrome.
See `extension-live-store.json` for results and source hashes.

`extension-native-host-smoke.cjs` separately launches an actual disposable native
host and checks frame/worker one-shot messages, persistent-port ordering, UTF-8 and
split responses, permission refusal, scoped callback errors and website containment. Its evidence is in
`extension-native-host.json`. It does not verify any vendor's desktop pairing.

The [extension compatibility suite](../extension-compatibility.md) also
checks Bitwarden signed out. The startup self-message warning is reproduced
in a native fixture. The test allows that single warning and fails on
unexpected errors. Account and physical authenticator checks remain separate.
