# MCP relay protocol (browser side)

The relay in `apps/web/src/relay/` lets cloud assistants (claude.ai
connectors, ChatGPT, Gemini) reach a Kudium Browser that sits behind NAT. The
browser keeps one outbound WebSocket to the relay; the relay speaks ordinary
Streamable HTTP plus OAuth 2.1 to the cloud client and forwards each MCP
request over that socket. The relay holds no browser state and never stores
request bodies.

**Trust boundary.** TLS terminates at the relay for third-party cloud clients,
so the relay process sees plaintext JSON-RPC for those connectors. True
end-to-end encryption is impossible for clients that only speak HTTPS and
OAuth. The `e2e` frame type is reserved for Kudium's own clients, which can
carry ciphertext the relay never decodes. Users are told this in the
"Connect a cloud assistant" flow; the relay is off per device by default.

## Setup in Kudium

1. If signed out, select **Sign in to Kudium** in Cloud relay to open
   **Preferences → Sync**. Encrypted sync can stay off.
2. In **External AI**, enable external control with its main switch,
   open **Connection options**, then select
   **Connect cloud relay**. The main process creates a device at
   `https://browser.kudium.com`, enables it, and saves its credential in the
   owner-only relay store. Neither the account bearer nor device token is
   returned to the settings page.
3. Copy the connector URL into a cloud assistant and approve its request in
   Kudium. Use the path URL, which needs no wildcard DNS.

The relay switch appears only after a device is paired; it pauses or resumes
cloud connections for that device. Before pairing the card shows the next
available action instead. Missing account services, unavailable secure storage,
and private windows display a specific limitation. Private windows cannot use
the regular window's saved account to create relay devices. An isolated profile
needs its own account sign-in; copying project workspace files does not transfer
account credentials. Connection errors appear next to the relay heading.

Restart reuses the saved device credential as soon as the local MCP endpoint is
ready, without another account pairing request. Upgrade and protocol hello share
a 15-second deadline. A socket is Connected only after hello; missing heartbeats
trigger recovery after two advertised ping intervals plus five seconds (bounded
between 10 and 120 seconds). Automatic reconnect delays run from one to ten
seconds and reset after hello. Retry starts immediately with the same credential.
Waking from sleep reconnects when both external control and the relay are enabled.
Old callbacks and session cleanup cannot overwrite a replacement connection.

The connector URL stays available while reconnecting. Device diagnostics,
removal and Quick tunnel are under **Connection details**. There is no empty
connector list until a cloud client has been approved.

Normally choose **Connect cloud relay**; Kudium creates the private device
credential automatically. For **Manual pairing**, open the account dashboard →
**Devices → Browser connections → Create device token**. Paste the one-time
`kd_…` credential into Browser Preferences → External AI → Manual pairing.
For a custom relay, its administrator can create the token with
`POST /relay/devices`. Share the connector URL with an AI, never the device token.
The dashboard uses the existing device API with cookie session authentication,
same-origin mutation checks and account ownership enforcement. Device lists
never return tokens; removing a connection disconnects its browser and clients.
The old `relay.kudium.com` default is not required for account pairing.

**Quick tunnel** is a separate temporary fallback. Install `cloudflared`
(on macOS, `brew install cloudflared`), enable external control, then select
**Use quick tunnel**. Kudium waits for both the public URL and Cloudflare's
registered connection before selecting **Quick tunnel (HTTPS)** in Client
configuration. Copy that configuration, including its bearer token, to a
client supporting token headers. This is not the relay's OAuth connector flow.
Stopping the tunnel restores the local HTTP configuration.

Startup has a 45-second deadline; failure remains visible after the process
exits. The subprocess ignores named-tunnel configuration and `TUNNEL_*`
environment overrides, uses HTTP/2, and forwards the loopback Host header
required by the MCP server's DNS-rebinding protection. It never downloads a
binary or modifies the local server's authentication checks.

## Device lifecycle

1. **Pairing.** With the desktop sign-in credential (the same bearer the sync
   API uses), `POST /relay/devices {"name"}` returns `{ deviceId, deviceToken,
   enabled: false, urls: { host?, path } }`. `deviceToken` (`kd_…`) is shown
   once; keep it in the private store. `urls.host` is
   `https://<deviceId>.<RELAY_HOST>/mcp` when the deployment has wildcard
   DNS; `urls.path` (`https://browser.kudium.com/relay/d/<deviceId>/mcp`) uses the
   serving origin without wildcard DNS.
2. **Enable.** `POST /relay/devices/:id/enabled {"enabled": true}` with either
   the account bearer or the device token. Disabling closes the socket and
   drops every relay session at once (connectors must start a new MCP session).
3. **Connect.** Open a WebSocket to `wss://<relay>/relay/device` with
   `Authorization: Bearer <deviceToken>` (or `?token=` when headers cannot be
   set). The first frame is `hello`. Reconnect with backoff; a newer connection
   replaces an older one.
4. **Manage.** `GET /relay/devices/:id/connectors` lists connector tokens
   (never the secrets); `POST …/connectors/:tokenId {"ceiling","name"}` edits
   one; `POST …/connectors/:tokenId/revoke` revokes; `GET …/audit?limit=`
   returns rows `{ at, tokenId, method?, status, durationMs }`;
   `POST …/token` rotates the device token; `DELETE /relay/devices/:id`
   removes the device and all its tokens.

## Frames (JSON text messages)

Relay → device:

| type | fields | meaning |
| --- | --- | --- |
| `hello` | `version: 1, deviceId, urls, pingIntervalMs, idleTimeoutMs` | sent once per connection |
| `request` | `id, method: 'POST' \| 'DELETE', session?, body, connector: { id, name, ceiling }` | one MCP HTTP request; `body` is the raw JSON-RPC text (≤ 1 MB); `session` is the client's `Mcp-Session-Id` |
| `cancel` | `id` | the HTTP client went away or the 30 s deadline passed; abort the request if still running |
| `consent` | `id, client: { clientId, name, redirectUri, scope }` | a cloud client is asking for access: show the connector-approval dialog |
| `ping` | | sent every `pingIntervalMs`; answer with `pong` |
| `e2e` | `payload` | reserved |

Device → relay:

| type | fields | meaning |
| --- | --- | --- |
| `response` | `id, status, session?, contentType?, body` | answer to a `request`; `session` becomes the `Mcp-Session-Id` response header |
| `consent` | `id, approved, name?, ceiling?` | the human's answer; `name` labels the connector, `ceiling` (`ask` \| `standard` \| `full`, default connection choice `full`) caps the access mode the browser will grant it |
| `pong` | | keeps the socket alive |
| `e2e` | `payload` | reserved |

The browser must answer every `request` (any status is fine) and every
`consent` within 120 s; unanswered consents are treated as denied. A socket
that sends nothing for `idleTimeoutMs` (30 min) is closed by the relay; the
`pong` reply to `ping` is enough to stay connected. Requests arriving while
the browser is offline fail with `503 device_offline`.

## What the browser enforces

- **Ceiling.** Every forwarded request carries `connector.ceiling`. The
  browser treats a relay connector as capped at that mode even when the group
  is in Full access, and the trusted-group bypass never applies to a relay
  connector.
- **Identity.** `connector.id` is stable per connector token; stamp receipts
  and activity rows with it, and show `connector.name` in the status line.
- **Sessions.** Handle `request` frames exactly like local MCP POST/DELETE
  requests (`mcp.ts` request path), including `Mcp-Session-Id` in and out.
  When the socket closes, end those MCP sessions.
- **Consent.** The `consent` frame reuses the existing connector-approval
  dialog (`approveConnector`), with the client name and redirect host shown.
  Offer Ask first, Standard and Full access, with Full access selected by default.
  Reply with the ceiling the human chose; cancellation grants nothing. Existing
  lower saved limits are preserved. Full access follows the shared browser action
  policy, without routine action reviews when the browser is also in Full access.
  Project tools remains the explicit switch for remote files, scripts and terminals.

## OAuth 2.1 for cloud clients

Per device, the relay is the authorization server:

- Protected-resource metadata at `<issuer>/.well-known/oauth-protected-resource`
  (host form) or `/.well-known/oauth-protected-resource/relay/d/<id>/mcp`
  (path form). Unauthenticated `/mcp` calls get a `WWW-Authenticate: Bearer
  resource_metadata="…"` challenge so clients discover it.
- Authorization-server metadata at `<issuer>/.well-known/oauth-authorization-server`
  (or `/.well-known/oauth-authorization-server/relay/d/<id>`): `authorize`,
  `token`, `register` (RFC 7591 dynamic registration, public clients only,
  https redirect URIs or http://localhost), `revoke`; PKCE S256 required;
  grant `authorization_code`; scope `mcp`.
- `GET /authorize` validates the client and PKCE, pushes a `consent` frame to
  the device, waits for the answer, then redirects with a single-use code
  (5-minute lifetime). Offline device → `503 device_offline`.
- `POST /token` exchanges the code with the verifier for a bearer access
  token (`kr_…`, 30-day lifetime). The token's `ceiling` claim is what the
  human chose at consent.

## Limits and safety defaults

Off per device by default; device sockets expire after 30 minutes idle;
per-device limit 120 requests / 10 s and per-connector 60 / 10 s (`429`);
request bodies ≤ 1 MB (`413`); 30 s forward deadline (`504`); audit rows kept
per device (last 500) without bodies; disabling a device detaches its socket
immediately; revoked or expired tokens get `401`.

## Deployment notes

`RELAY_HOST` (for example `relay.kudium.com`) enables the host form; without
it only the path form is advertised. Production uses `PostgresRelayStore` with the existing application database.
Migration `0015_pink_sway.sql` stores device identities, registered OAuth clients,
hashed authorization codes and access tokens, connector permissions, and the
last 500 audit records per device. The deployment runs migrations before starting
HTTP. MemoryRelayStore is only an explicitly injected test fixture.

Browser and relay process restarts preserve the device URL and unexpired connector
authorizations. An offline browser returns `503 device_offline`; a connector can
retry and initialize a new MCP session after the browser reconnects. WebSockets,
pending requests and MCP sessions remain transient. Run one active relay instance:
persistent credentials do not provide cross-instance socket routing.

The desktop bounds connection attempts and retries transient network failures.
A saved device rejected with 401 or missing with 404 stops automatic retries and
shows **Reconnect required**. It retains local credentials until the user chooses
Reconnect, rather than silently rotating device IDs. The diagnostic request has
a three-second deadline and stale replies cannot replace a newer connection.

A device already forgotten by an older in-memory deployment cannot be recovered
from its local token alone. After deploying the database migration, reconnect that
device and its assistant once. Subsequent service restarts retain its identity.
Explicitly removed devices and revoked or expired connector tokens still require
fresh authorization.

## Account session health

Account sign-in and encrypted sync share one OS-encrypted credential. The desktop
checks the existing signed session at startup and hourly while running, including
when encrypted sync is off. Focus and wake trigger a fresh check, coalescing any
request already in flight. The existing Better Auth session endpoint renews valid
sessions according to its daily renewal policy. Network failures retain sign-in
and retry after a minute; they never discard the credential or enable encrypted sync.

A rejected or expired session is retained as account identity with an explicit
sign-in-required state, including after restart. Signing in again to the same
account preserves its encryption key and device identity. This does not revive
expired or revoked credentials, use another group's website cookies, or replace
an existing relay device. A paired relay uses its independent device token and
can remain connected while account sign-in needs renewal.

Account changes update relay settings through a shared main-process subscription.
Failed pairing is published as status feedback. Settings status requests have a
five-second deadline and pairing controls have a forty-second deadline; either
failure leaves recovery controls available. Socket connection and heartbeat
checks retain their independent deadlines, retry backoff and saved device identity.

## Simple relay controls

Cloud relay shows **Sign in** for a signed-out account and one on/off switch for
an available account. Sign in starts the existing desktop account authorization
in this section, showing the same approval code and cancellation controls as Sync.
It never enables encrypted sync or remote access automatically. Account updates
replace the sign-in controls with the switch without reopening Preferences.

Turning the switch on starts the existing External control service if needed,
then links the account-backed device on first use. Later toggles reuse its saved
identity and connector permissions. A rejected device is linked again only after
an explicit enable or retry. Turning it off drops local remote access immediately.
Manual pairing, Project tools, connector permissions and device management remain
in the collapsed Connection details disclosure. The connector URL stays available
while enabled. No separate Pair or Connect step is required in the normal flow.

## Connecting an assistant

Cloud relay is a remote MCP server using Streamable HTTP over HTTPS and OAuth
2.1. Cloud sync is a separate encrypted data synchronization feature and does
not expose browser tools to assistants. An assistant application or MCP client
must support remote MCP with OAuth; the model itself does not connect directly.

Turn Cloud relay on, copy its Connector URL, and add that URL in the assistant’s
remote MCP or connector settings. Complete the requested sign-in and approve the
connection in Kudium, choosing its access limit. Keep Kudium running with the
relay on while using the assistant. Third-party clients use the relay’s OAuth
flow, not the private device token. The UI keeps these steps in the collapsed
Connect an assistant guide beside the URL.

In External AI → MCP connection, choose **Cloud relay (OAuth)** from
**Client configuration** to copy the remote MCP snippet. It contains the
connector URL only, with no local bearer token or private device credentials.
Turning relay off clears the snippet. The assistant completes OAuth and the
existing Kudium approval flow when it connects.

The client configuration picker shows controls for the selected connection only.
**HTTPS / tunnel** offers Cloudflare (a temporary address using installed
`cloudflared`) or a custom endpoint, with requirements in the shared info hint.
**Cloud relay (OAuth)** shows account sign-in and the relay switch in place.
Connection state and drafts are retained when switching options. Cloud relay hides its MCP snippet until account sign-in completes. The snippet
area otherwise stays visible, with compact setup guidance
until the selected connection has an endpoint. It then displays the generated
configuration automatically. Copying remains disabled while it is off or starting.

MCP connection settings stay visible near the External control switch, before
coding-agent setup and personal agents. Only connection diagnostics use a
collapsed disclosure; transport selection and the available snippet do not.

Public MCP URLs use HTTP(S), while the browser device connection uses WS(S).
Upgrade requests must map their WebSocket scheme back to HTTP(S) when advertising
connector URLs. Kudium also normalizes older relay hello URLs before exposing
status or copying a snippet, preserving URL validation and local-only HTTP.
