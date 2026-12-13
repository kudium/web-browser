# iCloud Passwords compatibility investigation

Verified November 4, 2026 on macOS 27.0.1 with iCloud Passwords 3.4.0.

## Finding

The extension loads, but macOS rejects the Apple native helper when launched
from Kudium Browser's Electron runtime. This is an operating-system launch constraint,
not a missing extension permission or a missing helper installation.

- The extension uses `chrome.runtime.connectNative("com.apple.passwordmanager")`.
- `/Library/Google/Chrome/NativeMessagingHosts/com.apple.passwordmanager.json`
  exists as a symlink into Apple's Cryptex. Its `allowed_origins` includes the
  official extension ID `pejdijmoenmkgeppbflobdenhhabjlaj`.
- The helper executable exists and passes `codesign --verify --strict`.
- A capability-only request (`{"cmd":14}`) receives no reply; the input pipe
  reports EPIPE and the helper exits with SIGKILL. No password query, pairing,
  or credential access was attempted.
- macOS DiagnosticReports for this helper identify an Electron parent and
  `SIGKILL (Code Signature Invalid)`.
- The helper's embedded parent launch constraint (code-signature slot 9)
  accepts a browser credential entitlement or specified signing identifiers
  paired with specified developer team identifiers. Arc and Dia are listed;
  Kudium Browser and the Electron development runtime are not.

The existing EPIPE compatibility patch prevents the broken pipe from becoming
an uncaught Electron error. It does not authorize Kudium Browser to launch Apple's
helper and therefore cannot make iCloud Passwords connect.

## Application identity

Company: Kudium. Bundle ID: `com.kudium.kudiumbrowser`. Website: https://kudium.com.
Contact: hello@kudium.com. Use these values in the Apple entitlement request.

## Supported next step

The helper installed on this Mac accepts
`com.apple.developer.web-browser.public-key-credential` as an alternative to its
explicit browser signing-identity list. Apple documents this as a managed browser
capability that an organization's Apple Developer Account Holder must request.

- Documentation: https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.web-browser.public-key-credential
- Request: https://developer.apple.com/contact/request/macos-browsers-passkeys/

Apple's documented criteria include HTTP/HTTPS schemes in Info.plist, a URL
field/search/bookmarks on launch, and rendering the requested destination.
Kudium Browser now declares HTTP/HTTPS URL schemes and implements macOS external
URL opening (verified November 8). These application prerequisites are prepared. After approval, sign the main browser executable with
the managed entitlement and the appropriate provisioning profile, then test a
packaged build with the real helper. Normal Developer ID signing alone does not
satisfy the currently installed helper's constraint for Kudium Browser.

Do not add the managed entitlement to active development or release signing
configuration before it is granted. Renaming Electron to another browser,
changing the user agent, or copying the manifest does not supply that browser's
signing identity or team. Apple's helper and its launch constraints should
remain unchanged.

## Remaining validation after approval

Approval and an accepted helper launch are prerequisites, not proof of complete
extension compatibility. Test capability exchange, user-driven pairing, popup
state, frame-specific autofill, generated passwords, OTP handling, reconnects,
and independent session profiles. Also audit the native messaging transport for
UTF-8 byte lengths and fragmented/coalesced pipe frames before claiming full
password-manager support.

No saved passwords, extension storage, keychain databases, or pairing secrets
were read or modified during this investigation.

See [Apple integration readiness](apple-integration-readiness.md) for the current request details, capability checks and remaining acceptance work.

## Follow-up investigation, December 13, 2026

Read-only inspection of the installed `/Applications/Kudium Browser.app`
(version 1.0.50, bundle ID `com.kudium.kudiumbrowser`) found a valid signature
and an embedded provisioning profile, but no
`com.apple.developer.web-browser.public-key-credential` entitlement.
The Mac is still on macOS 27.0.1. The Apple native-host manifest is present,
allows the official extension ID, and points to the installed, signature-valid
PasswordManagerBrowserExtensionHelper. This inspection did not relaunch the
Apple helper, pair the extension or access credentials. The earlier helper
launch rejection remains the documented blocker; no current Apple portal
approval status was inferred from the local signature.

Apple's current entitlement documentation still requires an organization's
Account Holder to request the managed capability. The repository records a
pending correction request as of November 8, which must be checked in the
Apple Developer account before deciding whether another request is needed.
An ordinary Developer ID profile or CloudKit capability does not replace this
managed capability.

The official extension is the preferred live password route. After approval,
provision and sign the main browser executable with the approved capability,
then test capability exchange, local user authentication/pairing, username and
password filling, generated passwords, OTP, cancellation, reconnection and
independent sessions using synthetic credentials. This does not require
reading or copying Apple's password database. The browser-specific passkey
runtime patch is separate from the extension's password-autofill transport.

Local native-messaging regression checks pass for UTF-8 framing,
fragmented/coalesced responses, malformed/oversized frames and EPIPE handling.
All 12 native authority cases pass for sender ownership, extension permission,
unload/navigation cancellation and deadlines. These controlled fixtures do not
prove Apple helper launch or live extension compatibility.

Kudium's existing password CSV importer supports `Title,URL,Username,Password`
columns, and its Safari-format regression passes. A user-selected Passwords.app
CSV export can provide a one-time migration into Kudium's own vault. This is
separate stored data, not ongoing Passwords.app sync; the current importer does
not migrate passkeys, notes or verification-code configuration. No real export
was opened or imported in this investigation.

AuthenticationServices credential-provider identity stores describe identities
owned by a provider, not an API to enumerate Apple's stored passwords.
`performAutoFillAssistedRequests()` is documented for iOS/iPadOS, Mac Catalyst
and visionOS, not native macOS, so it is not a drop-in API for Electron inputs.
Do not promise arbitrary-website Apple Passwords access from these APIs.

References:
- https://developer.apple.com/documentation/bundleresources/entitlements/com.apple.developer.web-browser.public-key-credential
- https://developer.apple.com/contact/request/macos-browsers-passkeys/
- https://developer.apple.com/documentation/authenticationservices/ascredentialidentitystore
- https://developer.apple.com/documentation/authenticationservices/asauthorizationcontroller/performautofillassistedrequests()

### Live portal check completed

On December 13, 2026, Ego Lite's signed-in Kudium LTD account showed request
`XDL783F4J3` (November 8, 2026, Bundle) as **Submitted** in the Kudium Browser
App ID's Web Browser Public Key Credential Requests history. No approval or
rejection was displayed. The earlier recommendation to check the portal is now
complete; Apple approval remains unconfirmed. No new submission or capability
change was made.

## Alternatives and Keychain access, December 13, 2026

Apple stores credentials using protected Keychain infrastructure. Generic
`SecItemCopyMatching` access is limited to the caller's permitted items/access
groups. Traditional macOS Keychain items may also have item-level access controls;
this does not establish a supported way to enumerate Passwords.app's protected,
synchronized credential collection. User consent and system-enforced app identity
are separate requirements. `kSecAttrSynchronizable` does not grant access to
Apple's access groups or expose an Apple password change feed.

Apple's shared-web-credential API explicitly restricts requested domains to the
app's associated Web Credentials domains. It is not a browser-wide password
picker for unrelated sites. Credential-provider extensions publish and serve
their own credentials; they do not become readers of Apple's vault.

An experimental direct-fill candidate is a native AppKit text-input surface:
`NSTextField` and `NSTextView` implement `NSTextContent`, with username and password
content types available since macOS 11. System Password AutoFill participation
should be tested with a disposable signed native fixture before proposing it
as a Kudium feature. No current test demonstrates that it provides arbitrary-site
selection for Electron forms without the managed browser capability. Even if
successful, this would be explicit user-selected filling, not vault enumeration
or continuous synchronization. It could also add an extra surface to the form
flow, so it needs deliberate interaction and visual review.

The newer `ASCredentialDataManager` documentation describes submitting saved
credentials and credential lifecycle events to enabled managers, not retrieving
Apple passwords or subscribing to their changes. Its save API is also subject
to associated-domain or browser-entitlement requirements, and platform availability
must be checked per method. It is not a bidirectional-sync alternative.

Available interim approaches:
- A user-selected CSV export/import creates independent Kudium credentials.
  Re-import/update behavior needs explicit review; do not label it live sync.
- A user can copy from Passwords.app and paste into the desired Kudium field.
  A future explicit Fill copied password action can keep clipboard access in the
  main process, bind to a fresh selected field, and avoid submitting the form or
  copying the value into AI context. Do not monitor or import the clipboard
  automatically. This is manual filling using the current Apple-held value.
- A supported third-party password-manager extension can offer its own live sync
  after a user migrates credentials. It does not stay synced with Apple's vault.

Additional primary references:
- https://developer.apple.com/documentation/security/secitemcopymatching(_:_:)
- https://developer.apple.com/documentation/security/sharing-access-to-keychain-items-among-a-collection-of-apps
- https://developer.apple.com/documentation/security/secrequestsharedwebcredential(_:_:_:)
- https://developer.apple.com/documentation/appkit/nstextcontenttype/password
- https://developer.apple.com/documentation/authenticationservices/ascredentialdatamanager

## Native macOS surface investigation, December 13, 2026

Apple's macOS Passwords guide directs third-party browser users to Passwords >
Get Browser Extension. This is the documented browser integration route; a
native text-input wrapper is not documented there as an equivalent alternative.

Current Chromium source does support system context-menu augmentation:
`RenderWidgetHostViewCocoa` defaults `_supportsAutoFill` to `YES`. Its
`inputContext` implementation explicitly suppresses macOS-added AutoFill items
when that support is disabled while a native context menu is active. It also
returns no input context for fields flagged as password inputs. Consequently,
availability needs testing separately for username and password fields. This
source inspection does not prove Apple Passwords selection, credential delivery,
or entitlement-free filling in Kudium's installed Electron version.

Electron's `Menu.popup({ frame })` documentation recommends the requesting
`params.frame`, or `focusedFrame`, for OS-level features. At the start of this investigation, Kudium passed
`contents.mainFrame` only when `useFrame` was enabled by the shell context-menu
adapter. The regular browser menu did not enable it by default. A bounded experiment should first bind an existing native page menu to
its actual requesting frame, including an iframe, rather than adding duplicate
native login fields. This is a candidate for investigation, not a confirmed fix.

A disposable AppKit probe was compiled and run on this Mac using empty
`NSTextField` and `NSSecureTextField` controls with username/password content
types. Both accepted the hints and supplied native field editors and standard
menus. Neither unpresented menu contained a top-level AutoFill item. No window
or menu was presented, no credential request was made, and neither saved values
nor the clipboard were read. This result is inconclusive for runtime menu
augmentation and authenticated password selection.

Do not ship a native wrapper or label it iCloud support on this evidence. Any
next interactive fixture must use synthetic credentials and verify system-menu
availability, user cancellation, the selected frame/field, navigation races,
username and password delivery, and the effect of signing/entitlements. Do not
enumerate credentials or implement continuous synchronization. Prefer the
existing field menu over an additional dialog if the system route works.

Sources:
- https://support.apple.com/guide/passwords/get-extensions-mchlf7ac261e/mac
- https://chromium.googlesource.com/chromium/src/+/main/content/app_shim_remote_cocoa/render_widget_host_view_cocoa.mm
- https://chromium.googlesource.com/chromium/src/+/main/ui/views/cocoa/text_input_host.mm
- https://www.electronjs.org/docs/latest/api/menu#menupopupoptions
- https://developer.apple.com/documentation/appkit/nstextcontent
- https://developer.apple.com/documentation/authenticationservices/asauthorizationcontroller/performautofillassistedrequests()

### Native menu experiment completed

The production `showBrowserContextMenu` now passes its live requesting
`params.frame` to `Menu.popup` by default. It rejects null, destroyed, detached,
unrelated and unreadable frames instead of falling back to the main frame.
Existing callers can explicitly disable frame augmentation. No duplicate native
login surface, credential enumeration, clipboard monitoring or sync was added.

On this Mac, a disposable Electron 45.5.0 fixture rendered macOS's own
**AutoFill > Passwords…** menu on empty username and password fields. The
production menu was reviewed in light/dark appearance at 760/360px, both in the
main page and a cross-origin iframe: all 16 cases opened the system submenu.
The page behind the `WebContentsView` retained its original value, and all fixture
credential fields remained empty. Native pointer hover and keyboard submenu
navigation were exercised. The fixture compiles an isolated capture helper and
captures only its own process's menu windows. Electron's JavaScript menu model
does not expose the macOS-added items, so screenshots were reviewed separately.

An initial minimal-menu comparison also displayed AutoFill with and without an
explicit frame. Therefore this change is a target-binding correction, not proof
that the frame parameter enables AutoFill or bypasses Apple entitlement checks.
The earlier unpresented AppKit menu probe did not reflect runtime augmentation.

The fixture stops before selecting Passwords. Authenticated picker opening,
credential selection/delivery, picker cancellation and its navigation races
remain unverified. No real saved passwords were accessed. A synthetic-credential
test with local system authentication is required before calling this working
iCloud password filling. This is not a synchronization feature, and the installed
Kudium application has not been rebuilt or released with this change.

Reproduce the native review from `apps/browser` on a Mac with matching Electron
headers installed:

```sh
KUDIUM_NATIVE_AUTOFILL_EVIDENCE=/tmp/kudium-native-autofill-review node .erb/scripts/native-autofill-menu-smoke.cjs
```

Evidence from this investigation: `/tmp/kudium-native-autofill-menu-review-2/`.
Focused menu tests, TypeScript and lint pass. The existing native panel-menu
regression also passes, including retained tab state and stale actions.

### Shortcut in the Kudium Autofill popup

The isolated Autofill popup now has a compact key button before Settings in its header on macOS
Sonoma and later. Its accessible name and tooltip are **macOS AutoFill**.
Suggestions scroll separately so the header remains visible, without a footer.
Selecting it restores the original input's focus, hides the Kudium popup while
the request is pending, and presents an empty Electron native menu against that
page frame. macOS adds its own AutoFill submenu, including Passwords. This is a
shortcut to **AutoFill > Passwords…**, not a direct picker API or a prefiltered
website search. No private selectors or native credential database access are used.

The main-process request reuses Autofill sender, website and group-lock checks.
A targeted isolated-world probe returns only whether the focused editable field
is under the requested point, with a 60 ms deadline. Scope, page, frame ownership
and focus are rechecked after the probe. Navigation and destruction close the
native menu; dismissal removes its listeners. Failed requests restore the popup
with one visible error message, and pending buttons reject duplicate clicks.

A real Chromium fixture exercised the production popup-to-native-menu transition
at 700/360px in light/dark appearance, with a long suggestion list, pointer hover,
keyboard focus, pending state, failure/retry and native menu dismissal. The
second visual review corrected a footer overlap and an initially hidden error
message. All fixture fields stayed empty, and the system Passwords picker was
not opened. These checks verify the shortcut, not authenticated credential
delivery from this new entry point. The user separately reported that the earlier
native menu path worked.

Reproduce from `apps/browser` with matching Electron headers:

```sh
KUDIUM_NATIVE_AUTOFILL_EVIDENCE=/tmp/kudium-native-autofill-shortcut node .erb/scripts/native-autofill-menu-smoke.cjs --shortcut
```

Evidence: `/tmp/kudium-native-autofill-shortcut-final/`. All 100 focused tests,
TypeScript, lint and the existing Chromium popup placement smoke pass. The
installed app has not been rebuilt or released with this shortcut.
