# Extension compatibility checks

Run `npm run test:extension-compatibility` from `apps/browser`. To repeat specific
checks, use group names, for example `npm run test:extension-compatibility -- wallet productivity`.
The runner launches background Electron checks sequentially. Each group has a
new temporary directory and independent profiles. The runner removes that
directory after the group exits and continues after a failed group. Any failed
check makes the command exit unsuccessfully. Reports go in
`release/local-extension-compatibility-<timestamp>/`. Keep the summary and
individual reports together. The tests require network access except for the
permissions fixture.

| Group | What is checked | Limits |
| --- | --- | --- |
| permissions | A local Manifest V3 extension declares a default filter and optional host permission. Denial lets a loopback request through, approval blocks it and revocation lets it through again. A disabled list stays disabled on reload. | The fixture controls approval responses. |
| blockers | uBlock Origin Lite and AdGuard download from the store. A local server counts requests with production listeners active and built-in blocking off. Both run together and separately. | See [network coverage](benchmarks/extension-live-store.md). |
| passwords | Compare native and adapted messaging before testing Bitwarden onboarding, worker responses and signed-out website WebAuthn with a virtual authenticator. | No user vault, desktop pairing, OTP or account autofill. |
| wallet | Trust Wallet creates an empty disposable wallet, locks and unlocks, exits locked, restarts with the same package and profile, unlocks again, resets and returns to onboarding. | The virtual extension WebAuthn result is separate. No transactions, real credentials or physical Touch ID. |
| productivity | Muse loads its worker and panel, opens its sign-in form in the same profile and moves the panel to a floating window. | Stops before login or submitting any information. |

Read the capability fields separately from the pass status. A wallet run
requires fresh onboarding after reset. If the extension does not open it
automatically, the test reopens the popup once and records
`automaticReopen: false`. It never repeats the reset. `virtualExtensionWebAuthn`
records the virtual authenticator probe. A false value on stock Electron is
expected. Muse can report `blockedEmbed` when the vendor's frame policy blocks
embedding. The separate sign-in tab must still load. Bitwarden can report one
startup self-message warning only if the native comparison reproduces it.

## Shared behavior

The authenticated extension router owns the active grants in each session.
The adapter checks declarations, requests only missing permissions through
Kudium's existing approval callback and emits added and removed events for the
calling extension. A stale approval cannot change a reloaded extension.
Optional grants last for that loaded extension in that profile. The network
adapter checks the current grants for the page, initiator and destination.

On first installation, if a package has no background worker and Chromium
reports no enabled lists, Kudium initializes the static lists marked enabled
in its manifest. Startup, updates, later group changes and reloads do not
reset the user's filter choices. Workers manage their own list initialization.

When adding coverage, keep the existing permission and profile boundaries.
Use `runElectron` from the background launcher, fresh storage and an observable
outcome. Do not pass real profile directories or account secrets to this suite.
