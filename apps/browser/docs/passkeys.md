# Browser passkeys

Kudium supports standard WebAuthn and device-local macOS passkeys independently
of Apple's pending browser-credential approval. Local passkeys use Electron's
Touch ID authenticator and the Mac's Secure Enclave. They stay on this Mac and
are isolated by the existing login profile. They do not sync through iCloud,
Bitwarden or Kudium Account. Keep another sign-in method for access on other
devices. A temporary private profile does not retain its credential metadata
after it is discarded, so use a persistent profile for local passkeys you need
to keep.

Only the packaged Kudium executable signed by our Developer ID with the dedicated
`79VCL28M9P.com.kudium.kudiumbrowser.webauthn` Keychain group enables local passkeys.
The one-time signing metadata read has a 1-second timeout and 64 KiB output limit;
failure leaves browsing and roaming WebAuthn available. The main executable uses
`assets/entitlements.main.mac.plist` when a validated Developer ID provisioning
profile is configured; helper processes retain the existing entitlements without
access to that group. macOS requires the ordinary provisioning profile for this
Keychain group and application identity. This profile does not require the managed
browser credential entitlement. Without it, signing can succeed but macOS rejects
the executable before launch. Unsigned test builds and unconfigured builds retain
the base entitlements and do not enable this path.

The local release configuration accepts `localPasskeyProvisioningProfile`, or the
shell can set `KUDIUM_LOCAL_PASSKEY_PROVISIONING_PROFILE`. The profile remains
outside Git. Signed packaging validates its app/team, macOS distribution type,
expiry and authorized Keychain group, then embeds it in the app. The installer
verifier checks it in both ZIPs and DMGs; older installers without the group remain
valid for publication retry. See `docs/benchmarks/local-passkeys-2026-12-06.json`
for the disposable signed-app availability check and its limits.

System passkeys, once approved, belong to the user's credential provider and
relying party and are shared across Kudium login profiles. Kudium does not copy
either kind of private key into Personal Data or account sync. If both local and
system providers are available, the shared native picker offers This Mac or
iCloud and password managers. Chromium supplies the available choices; the
browser never advertises an unavailable provider.

## Implementation and runtime prerequisite

`src/main/passkeys.ts` registers account and provider selection for every Electron session
before creating browser views. The native system sheet handles platform passkey
registration, provider choice, authentication and user verification. Chromium
retains secure-context, RP ID, origin, Permissions Policy and request lifecycle
checks. Account selection is canceled when the requesting document or an ancestor is
replaced, the owning page closes, or its renderer crashes. Same-document changes
and unrelated iframe loads retain the picker.

Stock Electron 45.5.0 has an Associated Domains authenticator intended for apps
whose domains explicitly associate with them. It is insufficient for a browser.
We deliberately do not enable that authenticator in stock Electron.

`patches/electron/browser-passkeys.patch` exposes
`app.isBrowserPasskeySupported()` and uses Chromium's existing
`device::fido::icloud_keychain::NewDiscovery` for browser-entitled applications.
This uses Apple's browser-specific AuthenticationServices implementation and
Chromium's client-data hash, rather than the app-specific Associated Domains
implementation. Non-browser Electron applications retain their existing path.
The browser only enables platform passkeys when the patched runtime reports
support (macOS 13.5+ and the browser credential entitlement).

**The checked-in npm Electron binary is not patched. iCloud/system-provider
passkeys are not available until the approved, patched runtime is packaged.**
Device-local Touch ID passkeys and roaming authenticator account selection use
stock Electron. Ordinary USB keys remain available, but Electron still lacks
security-key PIN entry. PIN-required keys cannot be promised to work.

Electron does not expose Chromium's phone (hybrid) transport. On macOS, Kudium
implements it separately; see **Phone passkeys** below. Bitwarden uses its own
vault and does not grant access to Apple's iCloud Keychain.

## Extension Touch ID on Mac

Trust Wallet 26.50.0 requests a resident WebAuthn credential with its extension
ID as the relying party. The native patch checks the enabled extension in the
requesting session and requires an exact origin and ID match. Like Chrome, it
stores the relying party as the serialized `chrome-extension://<id>` origin.
Host permissions do not authorize credentials for websites or other extensions.

The Mac preload leaves Chromium's hardware detection intact when the runtime
reports `app.isExtensionWebAuthnSupported()`. Unpatched Electron 45 keeps the
password fallback. Kudium does not intercept credential creation or sign-in.
Local Touch ID still requires the signed Keychain group described above.
The separate iCloud browser entitlement is unnecessary for local Touch ID.

### Why a native prompt alone cannot unlock the wallet

On Castlabs ECS 45.5.0+wvcus, a disposable Manifest V3 extension with no
Kudium preloads reported a secure context. Both WebAuthn creation and assertion
failed with `SecurityError` for the extension's own ID using virtual internal
and USB authenticators. Neither Electron selection event fired. The same runtime
passed the localhost registration and signed assertion tests in
`webauthn-transports-smoke.cjs`. Electron rejected the `webAuthenticationProxy`
permission and did not expose the API.

Chromium [validates the origin and RP ID](https://github.com/chromium/chromium/blob/156.0.8078.109/content/browser/webauth/webauth_request_security_checker_impl.cc#L185-L205)
before [creating the request delegate](https://github.com/chromium/chromium/blob/156.0.8078.109/content/browser/webauth/authenticator_common_impl.cc#L1220-L1235).
Electron's `systemPreferences.promptTouchID()` can confirm local user presence
but cannot supply a WebAuthn credential or signed assertion. A standalone
Keychain prompt cannot resolve this origin rejection. Keep password unlock
available while waiting for a compatible prebuilt runtime.

### Verifying extension support

The runtime build and verification probes use a disposable extension with broad
host permissions and a virtual platform authenticator. They require a valid
signed assertion for the extension origin and rejection of foreign RP IDs.
After verifying a distribution, run this from `apps/browser` to test the actual
Chrome Web Store extension with a disposable wallet and virtual authenticator.

```sh
ELECTRON_OVERRIDE_DIST_PATH=/absolute/path/to/verified/dist \
  node .erb/scripts/background-electron.cjs trust-wallet-smoke.cjs --require-extension-webauthn
```

Before shipping, verify enrollment, cancellation, lock, restart and fingerprint
unlock on a signed Mac build with a disposable wallet. Never reset a user's
wallet for testing. The public Castlabs ECS runtime does not include this patch.
A compatible ECS build and verified protected-media signing are required for
the normal installer pipeline.

## Website requests and feedback

Electron has no passkey UI. When Touch ID holds no matching passkey, its native
call rejects within about 30 ms. Browsers wait for the user instead, and websites
depend on it: Google's sign-in challenge retries an instant failure by redirecting
between `challenge/pk` and `challenge/pk/presend` without end.

`adaptPasskeyRequests` runs in the page world before extension content scripts, so
a password manager still answers first and falls back to it. It passes successful
requests through unchanged and corrects these cases:

- An instant `NotAllowedError` is held until the user answers the feedback sheet,
  with or without user activation. The website then receives the original error.
  Rejections after 1.5 seconds follow a native prompt or timeout and pass through.
- A website that retries by itself after the answer waits quietly until the user
  clicks or types in the page. It cannot stack sheets or restart a redirect loop.
- Conditional (autofill) requests stay pending until the website aborts them.
  Bitwarden races its own answer against the native one, so an instant native
  rejection disabled its passkey suggestions. Kudium does not offer This Mac
  passkeys in autofill; the website's passkey button does.
- Requests that accept only phone passkeys open the sheet at once instead of
  waiting silently. Requests for a phone or security key accept whichever answers
  first. Windows keeps its native phone flow.
- `getClientCapabilities()` claims phone support only where it works, and no
  immediate or automatic creation support that Electron cannot complete.

Hidden pages and unfocused windows wait before showing a sheet. Page aborts,
timeouts, navigation and closure dismiss it. A page being replaced is not answered
until it is gone, so its error handler cannot redirect over the user's navigation.
Configuration errors such as `SecurityError` still reject at once, and are
explained only after a user gesture.

The sheet offers Open Bitwarden only when the extension is installed and allowed
in the current profile. It does not search a vault or establish that no matching
passkey exists. The report holds the operation, fixed error name, timeout and
flags. Where a phone can answer, it also holds the request itself (challenge,
credential IDs and, for creation, the account name), which is used only if the
user chooses Use your phone. Vendor error text is never copied.
The bridge functions stay in the adapter's closure; the main process still treats
every report as untrusted.

Bitwarden detaches from websites in its **Excluded domains** list, which its
save-login bar's Never button also adds to. Passkeys then bypass the vault on that
website. The adapter recognizes the detached state and the sheet points there.

The adapter covers top-level secure documents, including private sessions and
popups. Embedded-frame requests keep Electron's native behavior. This does not add
iCloud or PIN entry support.

Run `node_modules/.bin/electron .erb/scripts/passkey-feedback-smoke.cjs` with
`ELECTRON_RUN_AS_NODE` unset. It reproduces the redirect loop in a control session,
then checks that the adapter stops it. The disposable fixture also checks a real native RP
validation failure through the observer and IPC, then seeded failure states in
production dialogs at 760px/360px parent widths in light/dark appearance. Provider
actions use a fixture adapter, so this check does not prove real vault unlock or a
physical Touch ID ceremony. Set `KUDIUM_PASSKEY_FEEDBACK_EVIDENCE` to retain images.

## Phone passkeys

On macOS, choose **Sign in with a passkey** on the website, then **Scan QR Code**
in Kudium. Scan with the camera on the iPhone or Android device that holds the
passkey and approve the sign-in there. Both devices need Bluetooth and internet.
Bitwarden is optional. An installed password manager may handle a request before
Kudium receives it.

For eligible interactive sign-ins, the browser offers the QR code before
starting native authentication. A request without a credential list can use
a phone, as can credentials listing both internal and hybrid transports.
Selecting the native option continues the original request. Background
conditional autofill stays silent. Phone-only requests omit the native option.
The phone flow supports Google Password Manager. It does not need Apple's browser credential approval or a patched
Electron, so the protected-video runtime is unchanged. Linux has no helper yet.

`src/main/phonePasskeys/` implements the CTAP 2.2 hybrid transport:

- `protocol.ts`: QR contents, encrypted Bluetooth advert and Noise handshake.
- `nearby.ts` runs `kudiumbrowser-passkey-nearby`, which only listens for adverts.
  It starts after the user chooses the phone and stops with the request.
- `connection.ts` meets the phone at the relay named in its advert. The relay,
  run by Google or Apple, carries only encrypted messages.
- `webauthn.ts` checks the RP ID against the page's origin, builds the client data
  in the main process and validates the answer before returning it to the page.

Every use needs a new code; no phone is remembered. Attestation is always `none`.
The option is absent on pages with certificate errors and when a website asks only
for this device. Canceling, leaving the page or five minutes ends the request.
PRF and other extensions are not supported. The relay connection may not follow a
configured proxy.

macOS asks for Bluetooth permission on first use. Run
`node .erb/scripts/background-electron.cjs phone-passkey-smoke.cjs` with
`ELECTRON_RUN_AS_NODE` unset to go from a page, through the displayed QR code, to a
verified signature using a simulated phone. `KUDIUM_PHONE_PASSKEY_RELAY=live` uses
Google's real relay with random test data. Bluetooth is simulated in both, so
neither replaces a check with a real iPhone and Android phone in a signed build.

## Bitwarden extension setup

In Settings > Extensions, choose Extension access, then Set up Bitwarden.
The action opens the official Chrome Web Store listing in the existing store
tab. Installation uses the existing package verification, permission review,
group access and workspace save path. No vault credentials are stored by the
setup action. Users sign in using Bitwarden's extension button. When the installed
extension catalog is empty, Settings and the native Extensions menu suggest
Bitwarden. Opening the menu does not install or download anything; choosing the
suggestion opens the official listing through the existing store route.

The live integration check uses the official Bitwarden 2026.11.0 extension with
Kudium's production side-panel and browser API adapters on Electron 45.5.0.
It verifies the real onboarding screen, background-worker autofill settings
responses and native WebAuthn fallback while Bitwarden is signed out. Website
pages must not receive privileged extension APIs. Results and explicit limits
are recorded in `docs/benchmarks/extension-password-manager.json`.

Bitwarden emits one startup self-message rejection before a receiver exists.
The native Electron comparison reproduces the same behavior without Kudium's
adapter. The integration check keeps that warning in its report, allows it only
before a successful worker response, and fails on repeated or later errors.
It does not change vendor code, message sender exclusion, authentication or
premium status. The previous missing `sidePanel.setOptions` handler was a test
harness omission; production already registers the shared adapter.

Run the optional live check from `apps/browser`:

```sh
env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron .erb/scripts/extension-runtime-smoke.cjs
env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron .erb/scripts/extension-password-manager-smoke.cjs
```

The separate opt-in real-vault check uses an owner-only environment file at
`~/Library/Application Support/Kudium/integration-tests/bitwarden.env` containing
`BITWARDEN_TEST_EMAIL`, `BITWARDEN_TEST_MASTER_PASSWORD` and
`BITWARDEN_TEST_ACCOUNT_STATUS=registered`. Use a dedicated `+bitwarden-kudium`
test address and dummy data only. No test credential is committed or printed.
Run it from `apps/browser` after registering the test vault:

```sh
env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron .erb/scripts/bitwarden-vault-smoke.cjs
```

It verifies real vault sign-in, master-password lock/unlock, dummy username and
password autofill, passkey creation through Bitwarden's confirmation window,
and sign-in with the same passkey. It verifies the actual signature, challenge,
origin, RP hash and presence/verification flags, and rejects a tampered assertion.
The cancellation check closes the prompt using its own window ID and aborts the
site's pending request, preserving the workspace. Closing Bitwarden's prompt
alone can fall back to the native provider, following Bitwarden's own behavior.
Results and exact runtime limits are in `docs/benchmarks/bitwarden-vault.json`.
The shared adapter supplies package-owned popup windows; no new installer,
vault implementation, vendor-code patch or credential store is introduced.

The real-vault report retains Bitwarden's self-message and duplicate script
registration warnings. Early sign-in token warnings are allowed only during
sign-in, before successful vault loading; other errors fail the check. These
checks do not establish vendor desktop pairing, biometric unlock or iCloud
Keychain access. They run in disposable profiles with production adapters,
not the user's installed app. Keep real passwords out of test profiles.

## Build the runtime

The repository now provides a local preparation workflow. Run from the repository
root on a Mac:

```sh
npm run runtime:prepare
npm run runtime:sync
npm run runtime:build -- --arch arm64
npm run runtime:build -- --arch x64
npm run runtime:verify -- --arch arm64
npm run runtime:verify -- --arch x64
```

Preparation checks Xcode, Node, Python and Rosetta; fetches a full Electron source
checkout and pinned depot_tools; applies the patch; and writes separate arm64/x64
release GN configurations. Inputs are recorded in
`patches/electron/runtime-inputs.json`: Electron `45.5.0` commit
`432a0b266147fa71bca3bbc1300746c9ace2340b`, Chromium `156.0.8078.109`,
Node `v24.22.3` and native module ABI `150`. Electron source version verification
uses its Git commit/tag and DEPS, since its source package.json deliberately says
`0.0.0-development`.

Default workspace: `release-artifacts/electron-runtime/45.5.0/`, ignored by Git.
Preparation uses little disk space; dependency sync and compilation each require
100 GiB free before they start. This is a conservative local guard, not a measured
guarantee of total build size. Reserve ample additional capacity for two target
architectures.

Use the same whitespace-free `--root` path on every command when building on a
larger APFS volume, for example:

```sh
npm run runtime:prepare -- --root /Volumes/Build/kudium-electron
npm run runtime:sync -- --root /Volumes/Build/kudium-electron
npm run runtime:build -- --root /Volumes/Build/kudium-electron --arch arm64
```

Sync uses Electron's DEPS and upstream patch hooks. Build uses the upstream release
configuration, local/offline Siso execution and `electron:electron_dist_zip`.
There is no hosted build, remote build execution, signing, upload or publication.
Source changes must match the checked-in patch exactly, and existing differing
build configurations are preserved. A lock prevents concurrent changes to a build
root. Interrupted work retains its files; inspect the failure before removing a
stale lock or incomplete distribution.

Completed builds extract their distribution under
`distributions/darwin-<arch>-<patch-hash>/dist/` and record file checksums, upstream
inputs, patch checksum and probe results in a sibling `runtime.json`. The probe
requires the custom API and exact Electron/Chromium/Node/ABI/architecture values.
It accepts `browserPasskeyAvailable: false` for an unentitled binary and always
records native passkey acceptance as unverified. Stock Electron fails this probe.
Verification rechecks distribution checksums and runs the probe again.
Run `npm run test:runtime` from the repository root to verify the preparation
command, disk gate, configuration-preservation and source-provenance checks.

For manual source work, the patch helper remains available from `apps/browser`:

```sh
node .erb/scripts/patch-browser-passkeys.cjs /path/to/src/electron --check
node .erb/scripts/patch-browser-passkeys.cjs /path/to/src/electron --apply
```

Build Electron for each target architecture using its source-build workflow.
Use the verified distribution for development probes. Installer builds enforce
the pinned ECS runtime and reject a plain Electron distribution.

For iCloud, the signed app must use the approved browser entitlement configuration in
`.erb/scripts/approved-browser-signing.cjs`, including the provisioning profile
authorizing `com.apple.developer.web-browser.public-key-credential`. The base
packaging configuration does not carry that entitlement. Adding it to a plist
alone does not establish Apple approval. Associated Domains and website AASA
files are not needed for this browser API path.

Read `docs/build-and-release.md` at the repository root before building or
changing publication tooling. Current release tooling does not select a custom
Electron distribution; integrating the verified distributions for both
architectures into the release path is required before publication.

Historical Electron 45.0.0 preparation evidence and limits are recorded in
`docs/benchmarks/electron-runtime-preparation.json`. The patch also wires
`isUserVerifyingPlatformAuthenticatorAvailable()` to Chromium's browser discovery
availability. Discovery requires a local native window; app-shim stand-in windows
are excluded pending a supported native-sheet integration. These source checks do
not establish compilation or native behavior.

## Verification

The existing `browser-ui-smoke.cjs --webauthn-only` test checks registration,
discoverable credentials and authentication using a virtual CTAP2 authenticator.
The shared fixture also runs privately, verifies challenges, origin, RP hashes,
user-verification flags and actual ECDSA signatures outside the renderer, rejects
tampered assertions and invalid RPs, and checks cancellation/iframe policy. It
selects only its disposable virtual account. It does not verify native passkeys.

The focused `.erb/scripts/webauthn-transports-smoke.cjs` runs the same signature
and policy checks for virtual platform and USB authenticators in two separate
memory-only sessions. Run it from `apps/browser` with
`node_modules/.bin/electron .erb/scripts/webauthn-transports-smoke.cjs`.
It does not touch physical keys, native passkeys or phone pairing. The invalid-RP
fixture uses a public suffix, avoiding a related-origin network lookup that can
race its timeout when offline.

Local Touch ID acceptance uses a Developer ID-signed app with the dedicated
Keychain group on a supported Mac. Check platform availability without a virtual
authenticator, then register and sign in on an HTTPS test relying party with
server-side challenge/signature validation. Verify cancellation, navigation,
separate login profiles and persistence after restarting the browser. No approval
for the managed browser entitlement is required for this local path; the ordinary
Developer ID profile is required. Availability alone does not prove a completed
native ceremony.

Native acceptance requires an approved signed app using the patched runtime:

- Verify `app.isBrowserPasskeySupported()` and the page's platform availability.
- Register and authenticate on an HTTPS WebAuthn test site with server-side
  challenge, origin and signature verification; include a subdomain whose RP ID
  is its parent domain to detect origin substitution.
- Authenticate with an existing system passkey, including from another login
  profile; verify provider selection where a third-party provider is installed.
- Cancel the system sheet; navigate, close and abort during a pending request.
- Verify excluded credentials, multiple accounts and iframe Permissions Policy.
- Check ordinary USB keys separately; PIN-required keys remain an Electron gap.

No native passkey success is established by a virtual test or signing inspection.

## Bitwarden panel and restart verification

Bitwarden 2026.11.0 ships an empty `sidepanel-disabled.html` and disables its
native side panel during startup. Its `sidepanel` mode serves temporary diagnostics;
its full vault uses `sidebar` mode, including the vendor's Refresh suggestions control.
The reviewed adapter exposes its existing
`popup/index.html?uilocation=sidebar` vault mode through Kudium's shared native
panel registry. The toolbar opens that retained panel by default. Incidental popup defaults saved
by the older adapter migrate for this reviewed package; explicit behavior
choices retain their saved value. Temporary
vendor panels, including autofill triage, keep their own standard options.
Closing the vault hides its view instead of recreating it. The shared header,
group picker, docking and extension navigation paths remain responsible for
presentation and ownership. Unknown versions retain their original behavior
until their resource paths and panel mode are reviewed. No vendor code or vault
settings are modified.

Bitwarden reloads its extension when locking the vault. Extension load events
advance the retained document's content key, so a reload replaces the invalid
document even when its resource URL is unchanged. Ordinary panel hiding and
tab changes retain the document. This also applies to other extension panels.

Passkey, sign-in and unlock prompts open in extension popup windows. Bitwarden
finds a finished prompt with `chrome.tabs.query`, then closes it with
`chrome.windows.remove`. `extensionSidePanels.ts` therefore lists popup pages as
tabs for the extension that opened them, and reports when they close. Other
extensions and Kudium's own tabs never see them.

Installation offers **All groups** by default or **This group**. All groups share
one extension account and settings store, including future groups, while website
cookies stay in their existing login profiles. This group keeps native extension
storage separate. `sharedExtensionStorage.ts` uses a resource-only native Chrome
storage identity per extension, not a second vault implementation or background
worker. Its opt-in compatibility adapter shares persistent `storage.local` and
transient `storage.session`; native profile mirrors preserve content-script access
and Chrome's storage access levels. Managed policy storage stays separate. Sync
preferences retain the existing local fallback.

Bitwarden adopts the first existing signed-in vault when the shared store has no
account. It never combines independent accounts. Host migration metadata prevents
an unopened group's old account from reappearing after a global logout. Global
unlock state stays in native session memory and resets on browser restart.
Bitwarden's configured lock and timeout behavior still applies. The account is
retained, so a restart can ask to unlock the vault without requiring another
account sign-in.

Run `node .erb/scripts/run-shared-bitwarden-storage-smoke.cjs` for two-process
native verification of account migration, shared unlock/settings/events, generic
extension sharing, cross-extension isolation, selected-group isolation, logout
protection, unchanged website cookies and native frame/worker access. These tests
use fictional data. `run-extension-storage-smoke.cjs` separately verifies native
storage for hosts that have not opted into Kudium's workspace adapter.

`bitwarden-vault-smoke.cjs --panel --panel-only` checks the actual vendor vault
panel, native onboarding controls, 320/500px viewport fit and retained input.
`--panel --session-phase=initial --full-flow` and
`--panel --session-phase=restored --full-flow` support
a two-process real-vault restart check using the same disposable
`KUDIUM_BITWARDEN_PROBE_ROOT`. The initial phase must complete before restored
runs. Both preserve the fixture directory; remove it after both processes exit.
Device verification accepts an owner-only six-digit `verification-code` file
inside the fixture directory after writing `verification-needed`; the code is
deleted after use and redacted from diagnostics. The dedicated sandbox vault's
email verification completed during the acceptance run.

The two-process report in `docs/benchmarks/bitwarden-vault.json` records the
final fixture hash for both phases. Both verify sign-in, 320/500px signed-in
layout, close/reopen document retention, lock/unlock, native Refresh and password
autofill, passkey creation, cryptographically verified authentication, and
cancellation. Restart retains the account and requests vault unlock without
asking for account sign-in. The fixture updates only its named dummy login's
website to its local test origin. These checks use production adapters with
Bitwarden's actual UI and service, not an installed Kudium release or KudiTrust's
website error rendering.

Native clicks require the test window and its view to acquire focus within
3 seconds. A later repeat was stopped by that macOS focus deadline before vault
interaction; the report records it separately from the two completed runs.
Focus failure never falls back to scripted button activation.

## KudiTrust profile verification

The running development browser was also checked against
`https://kuditrust.com/dashboard/profile` with the user-provided test account.
The official Bitwarden prompt showed **Save passkey** and **Choose a login to
save this passkey to**. Selecting the existing `kuditrust.com` login item saved
the passkey; the website reported **Passkey added** and **1 enabled**. The login
list is the vendor's passkey destination picker, even though its entries also
hold passwords. A new login can instead be created through the vendor's New action.

After website sign-out, **Sign in with passkey** opened Bitwarden's **Log in with
passkey?** picker. Selecting the same item restored access to the profile, which
still showed one enabled passkey. The real website flow used Kudium's scoped MCP
page controls and macOS accessibility actions on the testing process's Bitwarden
window, without entering a password or exposing credential material. Completed
extension prompt windows were dismissed with their own native close controls.
This verifies the development instance, not an installed production release.
The sanitized outcome is recorded in `docs/benchmarks/bitwarden-kuditrust.json`.

## Cross-group prompt verification

The December 9 investigation found that the affected group's native Bitwarden
profile was on its first-run welcome screen, while the earlier inspected panel
belonged to a different login profile. After enabling shared extension storage,
the affected group retained the existing account. A real KudiTrust **Sign in with
passkey** click opened Bitwarden's 480px vault-unlock window in that group's
profile. Completing this authentication still requires the user's vault unlock;
the cross-group success is not established by the prompt alone. The disposable
real-vault test reached email device verification but could not complete without
the verification code.

The adapter also implements `runtime.getContexts` for registered native panel,
popup, extension-tab and worker contexts. Chromium's own context enumeration does
not consistently classify Kudium's embedded views. Context filters and stable
context identity allow Bitwarden to find its actual prompt window, while storage
helper documents remain excluded.
