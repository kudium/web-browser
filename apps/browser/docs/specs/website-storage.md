# Website storage management

Settings → Storage provides a compact manager for available persistent browser
profiles. The shared GroupPicker searches profile names and their group names.
Storage is also available beside Downloads in Browser options, and beside
Settings in the native application menu (File on Windows and Linux).
All profiles counts each Electron session once, even when multiple groups share
it. Private sessions are excluded. Open a group to make its profile available.

The page shows profile disk-use estimates, separately measured HTTP cache bytes,
and website entries ordered by reported usage. Search filters cached rows;
expanding a row shows its IndexedDB, offline-cache, local-storage and other
reported categories, cookie count and affected groups. Row and profile menus
are built lazily through NativeContextMenu and perform no measurements on open.
The summary labels distinguish Total on disk from its Included cache. Website
data excludes HTTP cache and cookie file sizes, so rows do not add up to the
profile total. A zero quota summary shows a spinner until local-storage details
have been measured; it does not claim the website consumes zero profile space.

Measurements start only when this Settings section opens, the selected profile
changes, or Refresh is chosen. The renderer requests two profiles concurrently,
up to 50, and shows each result as it finishes. Changing selection or unmounting
stops further scheduling and ignores pending responses. Refresh retains the
current list; clearing refreshes only the affected profile. Search filters all
cached entries, while the list initially renders 100 rows with a Show more action.
Repeated workspace tab URLs are parsed once per distinct address.

Profile files are counted in a worker, without
following symlinks, with a 50,000-entry/5-second budget. The worker reads only
origin metadata from Chromium's QuotaManager database and legacy IndexedDB
directory names. Cookie domains and saved workspace website origins supplement
discovery. Each profile returns at most 500 origins; the metadata query is capped
at 1,000 rows. Cookie discovery is capped at 10,000 records. The worker is
terminated after 6.5 seconds. Profile reads are cached/coalesced for 60 seconds;
refresh and clear invalidate their reviewed snapshots.

An owned sandboxed WebContentsView queries Chromium quota usage from about:blank,
with four concurrent bounded requests and no website navigation. Logical local
storage is measured automatically after profile summaries finish, with two
concurrent website reads across the page. Results update progressively, with
progress and pending-row spinners. Requests are cached and coalesced per reviewed
origin. Refreshes retain the concurrency slots occupied by stale work until it
settles, and unmounting stops further scheduling. Failed details can be retried
by expanding their row. For this detailed probe, network requests are intercepted and
fulfilled with a local blank document, website JavaScript is disabled, and
existing service workers and HTTP cache are bypassed. The probe never attaches
to an existing page debugger.
Only totals reach the Settings renderer; cookie and local-storage values are
not exposed. Each probe is closed after completion, with a 6-second deadline and
750ms command bounds. The legacy all-profile API retains its 30-second scheduling
deadline, although the page uses progressive individual-profile requests.

Website sizes are estimates, not exact physical disk attribution. Quota usage can
include Chromium padding; local storage uses logical UTF-16 key/value sizes.
Website totals exclude HTTP-cache bytes, cookie bytes and shared database
overhead. Profile totals use file sizes and include shared databases and
extension data within the profile folder. Unreferenced local-storage-only sites
without cookies may be missing; partitioned third-party storage may not be fully
attributed. Such partitioned entries, measurement failures, time limits and
truncation indicate partial coverage. Missing measurements show Unavailable.

Clear cached files removes HTTP/offline caches while retaining cookies and site
data. Clear site data removes caches, cookies, local storage, IndexedDB, service
workers and other supported website stores. Both work per reviewed origin or
for the selected whole profile. Neither exposes a destructive All profiles
action. Whole-profile operations exclude installed extension origins; project
files and the encrypted personal-data vault are outside these sessions.

Clearing requires native confirmation naming the affected groups. Site-data
confirmation warns about sign-outs, offline data and related addresses sharing
cookies. Main validates the profile, reviewed snapshot and website origin,
reuses saved workspace group/profile mappings and lock checks, and rechecks
owner/session/revision/membership after confirmation. Website callers and stale
documents cannot invoke this API. Concurrent clears are refused; snapshots are
invalidated even after a failed clear attempt.

Verification: `storageManagement.test.ts` covers deduplication, private exclusion,
confirmation, stale/foreign origins, changed shared-group membership and locked
groups. `storageSettings.test.tsx` covers loading, sorting, search, lazy menus,
reviewed clear requests, progressive loading, rendering limits, automatic details,
bounded concurrency across refreshes and cancellation on unmount
and stale UI responses. `extensionWorkspaceGroups.test.ts` checks reuse of the
saved mapping, locks and URL deduplication across 10,000 tabs.
`.erb/scripts/site-storage-smoke.cjs`
uses real disposable Chromium stores to verify origin discovery, local storage,
IndexedDB, CacheStorage, no measurement network requests, cache-only login
preservation, scoped deletion and extension preservation. The native UI fixture
`.erb/scripts/storage-ui-review.cjs` checks 340/640/900px layouts in both themes.
The disposable native fixture measured 122 origin summaries in 159ms, including
120 empty origins, without navigating through websites. Expanding one row made
one local document navigation; reopening it used cached details. This controlled
fixture does not establish timing for large existing profile databases.
