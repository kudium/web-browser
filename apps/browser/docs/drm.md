# Protected media playback

## Implementation

The working tree now uses Castlabs Electron for Content Security (ECS)
45.5.0+wvcus for Mac development and packaging. This has not been published as a
Kudium release. Windows/Linux source builds still use stock Electron and their
protected playback remains unverified.

`src/main/protectedMedia.ts` starts one Widevine component installation/update in
the background at application startup. It never delays window creation or
changes website permission handlers, user-agent identity, or group/private
session partitions. Initialization has a 30 second reporting deadline. Ordinary
browsing continues on failure; late successful completion is reported without
starting another installation. ECS retains its component-update policy and
`--disable-component-update` behavior. A protected page opened before the first
installation finishes may need reloading.

`.erb/scripts/browser-runtime.cjs` downloads Mac arm64/x64 archives from the
pinned official ECS release and verifies their SHA-256 before installation or
packaging. The npm Electron dependency stays pinned to base 45.5.0 for tooling
and ABI-compatible native headers. Electron patch updates therefore wait for a
matching Castlabs `+wvcus` release: check
`gh api repos/castlabs/electron-releases/releases` before moving the npm pin, and
update `version`, `baseVersion` and both checksums in `browser-runtime.cjs`
together. On 2026-12-18 npm had Electron 45.8.2 but the newest ECS was
45.5.0+wvcus, so the app stays on 45.5.0. npm Git and remote package dependencies are
blocked in this workspace, so the implementation selects verified binary archives
without changing npm's dependency-fetch policy.

Postinstall, predev and prebuild install the selected runtime into the ignored
Electron distribution directory. The cache is
`~/Library/Caches/Kudium/electron-runtime/45.5.0+wvcus/`. Both ordinary packaging and
local release packaging use the same archive selector. An after-extraction gate
rejects Electron Builder's fallback to stock Electron, removes its default app,
and records the selected runtime/architecture/checksum inside Kudium's resources.

## Signing and installer verification

`.erb/scripts/drm-signing.cjs` provides noninteractive EVS preflight, VMP signing
and verification. Signed local releases check EVS authentication before building.
VMP signing happens after package contents and updater metadata are finalized,
before Apple code signing. Both final ZIP and DMG applications must have a valid
runtime manifest and VMP signature, in addition to the existing Developer ID,
hardened runtime, notarization, Gatekeeper and updater metadata checks.
Publication retry repeats the final verification without requiring a new signing
request. No public release or installed signed app is modified by the experiment.

The local EVS client is installed in
`~/Library/Application Support/Kudium/evs/` using `castlabs-evs==1.3.4`. The signing
helper automatically uses its Python interpreter when present.
`KUDIUM_EVS_PYTHON` overrides it. The Kudium EVS account has now been created and confirmed, and authentication
preflight passes. A separate Kudium arm64 package now passes VMP signing and
verification using the supported security fuse preset. Account credentials
stay in the client's local storage outside Git and are never printed in release
logs.

To establish the account locally, use the EVS CLI's signup or reauthentication
flow and complete its email confirmation. Do not put passwords into command
arguments or chat:

```sh
"$HOME/Library/Application Support/Kudium/evs/bin/python3" -m castlabs_evs.account signup
# For an existing account:
"$HOME/Library/Application Support/Kudium/evs/bin/python3" -m castlabs_evs.account reauth
```

The free EVS service accepts Castlabs' fixed security fuse preset. Kudium now
matches it, including cookie encryption. The initial package lacked that fuse
and was rejected with `400: Binary signature denied`; the untouched vendor binary
signed successfully. Comparison found five changed VMP-covered bytes, all fuse
settings. Adding cookie encryption completed the supported preset and signing
then passed. See the [ECS fuse FAQ](https://github.com/castlabs/electron-releases/wiki/FAQ#can-i-use-electronfuses-with-the-free-version-of-ecs-and-evs).

Electron Builder applies fuses after its `afterPack` hook. Kudium invokes the
builder's same fuse implementation before VMP signing, verifies the supported
wire, and keeps the normal later flip. Repeating the identical fuse settings was
verified to preserve the VMP signature. The Mac entitlement files also include
`com.apple.security.cs.disable-library-validation`, as required by ECS to load
Google's CDM under Apple's hardened runtime.

Both signed Mac test targets completed on December 14, 2026. Their ZIP and DMG
applications pass VMP verification, Developer ID signing, hardened runtime,
notarization, Gatekeeper, updater metadata and installer checksum checks. Retained
installer pairs are in
`release-artifacts/drm-spike/signed-macos/installers/darwin-arm64/` and
`darwin-x64/`. These are local version 1.0.0 test artifacts, not published releases.
They must not replace the user's current installation automatically.

Old disposable build copies and compiled caches were removed with the user's
authorization, recovering enough space for both targets. Source edits and source
history backups were retained. Superseded unsigned installers were removed.

## Verification and limits

The signed Apple Silicon application installed Widevine CDM 4.10.3112.0 and played
Google's protected H.264 Tears of Steel sample through the production Widevine
proxy. Both folder videos advanced for more than one second and decoded 29 frames. The
license response reported `PLATFORM_SOFTWARE_VERIFIED`, establishing production
VMP acceptance for this signed application and sample. This does not establish
Netflix or Spotify compatibility or a service's maximum resolution.

Earlier unsigned UAT playback reported `PLATFORM_TAMPERED`. That result is retained
as historical evidence and is superseded by the signed production-proxy test.
The initial runtime probe also created Widevine MediaKeys in three separate
in-memory partitions, representing two groups and a private session. Capability
availability alone does not prove account or license-state isolation.

The signed test browser uses an isolated disposable profile, with update downloads
and installation disabled. Both native folders played protected video with
production software verification. Their cookies and local storage remained separate before and after playback.
This check does not prove license-cache isolation or private-session cleanup.
Any automation connection uses the browser's normal native approval flow; test setup does not grant Full mode or bypass safeguards.
The Intel app was launched under Rosetta on an Apple Silicon Mac running
macOS 27.0.1. macOS displayed its Intel-component compatibility warning for
macOS 28, so that test was stopped; Intel playback remains unverified. The
Apple Silicon test app's main executable is native arm64. Netflix and Spotify checks were
skipped at the user's request and their playback remains unverified.
No installed user application or public feed has changed.

Full local reports and build logs are retained in `release-artifacts/drm-spike/`.
The current signed playback report is `live-media/results.json`; a failed overall
result means the complete two-folder check has not passed even when an individual
video played. TypeScript and 23 focused lifecycle/packaging regression tests pass.
Generated `release/local-*` directories are excluded from TypeScript's source
scope. The lifecycle tests cover initialization coalescing, failure, deadline and
late completion. Packaging tests cover archive corruption, fallback rejection,
target metadata, noninteractive signing and verification failure.

## Reproduce

From `apps/browser`, `npm run test:media` measures the installed runtime using
sandboxed loopback documents and temporary profiles. Unsupported key systems are
recorded as capability results. Exit status indicates whether the probe completed.

```sh
npm run test:media -- --initialize-widevine --widevine-playback
```

`--initialize-widevine` invokes Kudium's production initialization module in a
disposable profile. `--widevine-playback` loads Castlabs' public
[Widevine VMP Lab](https://castlabs.github.io/wv-vmp-lab/) and plays its H.264 sample
through UAT, without a real account. The test requires advancing playback and
nonzero decoded frames within 30 seconds. UAT success does not require valid VMP,
so inspect the recorded license response. The Electron process has a 90 second
deadline, the runner a 100 second deadline, and the parent removes the profile
after process exit, including failure. `KUDIUM_MEDIA_ELECTRON` can select a
separate executable and `KUDIUM_MEDIA_OUTPUT` selects the JSON report path.

From the repository root, `npm run release:test` builds an unsigned local Mac
installer. It exercises ECS packaging without production VMP signing and creates
no version, tag or publication.

## Licensing route and remaining acceptance

[Google's overview](https://developers.google.com/widevine/drm/overview) says a
license agreement is required and Widevine does not assess fees for its products
or services. Direct integration still requires the appropriate rights and
approval. Do not redistribute a CDM copied from another browser.

[ECS](https://github.com/castlabs/electron-releases) provides the component
installer and VMP support. Its
[EVS service](https://github.com/castlabs/electron-releases/wiki/EVS) is documented
as free for applications derived from official ECS releases, with signup
required. The vendor says this route does not require obtaining our own Google
VMP signing certificate. Confirm applicable terms and browser eligibility during
onboarding. Custom Chromium/Electron adaptations use a separate commercial 3PL
audit route, so future Kudium passkey source patches require separate assessment.

Remaining acceptance:

1. Complete native folder/session isolation, private cleanup, offline startup and
   first-install reload acceptance. Initialization failure/deadline unit tests pass.
2. Test Intel runtime playback on Intel hardware, or clearly label a Rosetta test.
   Both architecture installer signatures and notarization already pass.
3. Test actual Netflix and Spotify playback using authorized accounts and record
   service-specific behavior and resolution limits before publication.
4. Confirm applicable distribution terms and publish an accurate support matrix.
   EVS signup, authentication and both package signatures are complete.

## Prepared onboarding inquiry

This is draft text, not a sent message:

> Subject: Kudium Browser eligibility for ECS and EVS
>
> Hello Castlabs team,
>
> We develop Kudium Browser, an open-source productivity browser for content
> creators and developers. Our public macOS installers target Apple Silicon and
> Intel, and our website is https://browser.kudium.com.
>
> We integrated your official ECS 45.5.0 runtime and tested Widevine initialization
> and encrypted H.264 playback through your UAT sample. We are preparing VMP signing
> of the final Kudium package before Apple code signing.
>
> Can you confirm whether a general-purpose browser derived from official ECS
> releases qualifies for the free EVS service, what distribution terms apply,
> and the required onboarding steps? We also have separate future Electron source
> patches for native passkeys. Please clarify when those changes would require
> commercial 3PL certification.
>
> Thank you.
