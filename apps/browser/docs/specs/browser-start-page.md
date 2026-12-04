# Dedicated browser start page

The `kudium` start-page preference loads `https://browser.kudium.com/new-tab`
for an empty workspace or `about:blank`. The marketing homepage remains separate.
The blank/custom preferences and the local private-window page retain their
existing behavior. Change start page opens the existing Appearance preferences.

The hosted page is standalone: system typography, search, optional shortcut links,
and a small Customize popover with Mist, Sage and Dusk backgrounds. Settings live
in the page's own local storage. It has no analytics, account API or privileged
browser preload. The HTML is revalidated so website deployments can update the
page independently of an installer. Communication can be added as ordinary hosted
content without a new native capability. The page currently shows no announcements.

When embedded in Kudium, searches and links use a narrow postMessage bridge into
the existing workspace navigation model. The browser requires the exact hosted
origin, current iframe window and default start URL; only bounded HTTP(S) URLs
without credentials are accepted. Custom pages, previews and private windows
cannot use the bridge. Standalone visits use normal website navigation. No page
content can invoke IPC, change preferences, access files or execute browser tools.

The `/new-tab` CSP permits only the same explicitly supported browser frame origins
as the existing homepage. Other pages retain their framing restrictions. Its
assets are explicit routes, rather than an arbitrary filesystem path.

Verification covers preference changes, private/custom isolation, forged-message
rejection, safe search URLs, public assets, responsive desktop/mobile layouts and
persistent customization. Publication is separate from browser installation.
