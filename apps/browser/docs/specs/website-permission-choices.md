# Website permission choices

Ordinary HTTP/HTTPS links, including email verification links and web redirects,
stay in the browser. Electron's `openExternal` permission concerns a link to
another app through a protocol such as `mailto:` or an app's registered scheme.
Page navigations, redirects and new-window requests for app protocols use
`externalAppLinks.ts` to reach this same permission flow before the ordinary
navigation guard rejects them. Approval hands the link to the operating system
without navigating the website or creating an empty tab. Duplicate pending
requests launch once. Subframe navigation and local browser UI cannot use this
website launch path. Launch failure gives a short explanation and keeps the
website's browser fallback available.

The website must supply the correct web callback if it intends to stay in the
browser; allowing an app link does not turn that link into a web URL.

Website prompts use the shared browser dialog with an unchecked **Remember my
choice** box. Checked Allow/Deny choices are saved through the existing site
settings path, scoped to the login profile, requesting origin and permission.
Private-profile choices remain in memory. Site settings allow changing or
resetting saved choices.

External-app choices additionally include the exact protocol, stored as
`openExternal:<protocol>`. The dialog identifies the protocol without displaying
callback query strings, credentials or tokens. A missing protocol permits only a
one-time decision. Unsafe/local code schemes are denied. Legacy blanket approvals
do not grant every app protocol; legacy blocks remain effective until reset.

Unchecked Allow grants normal website access only for the current document;
navigation or destruction clears it. Unchecked Deny is not saved. External-app
one-time decisions apply only to that request. Pending dialogs are aborted on
document replacement/destruction, and late replies cannot save access. Global
and site blocks take precedence even if settings change while a prompt is open.

Concurrent identical requests from one document share a single pending dialog
and decision. Matching requires the profile, requesting origin and unresolved
permissions; external app links must also match the exact target URL. Requests
for other websites, profiles, permissions or app targets are kept separate.
Cancellation resolves all waiting callbacks once, clears the pending entry and
cannot carry an approval into a replacement document. Already remembered grants
and active document grants skip prompt construction entirely.

Verification: `websitePermissions.test.ts`, `dialogs.test.ts`, site settings tests,
and `node_modules/.bin/electron .erb/scripts/website-permission-acceptance.cjs`
(unset `ELECTRON_RUN_AS_NODE`). The native fixture checks checkbox results,
protocol persistence, light/dark layout, cancellation and real HTTP redirects
using a disposable profile. It never launches an external app and does not
verify a real email provider's callback chain.

`externalAppLinks.test.ts` covers approval, denial, profile-specific grants,
duplicate launch prevention, stale documents, unsafe targets and launch failures.
`browser.test.ts` verifies routing of navigation, redirect and new-window events.
These tests mock the OS launch; they do not prove a particular desktop app is installed.
