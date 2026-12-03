# Kudium Account workspace continuity

Account sign-in and key enrollment, with workspace sync enabled, now continue
the same saved workspace on another computer. The browser automatically applies
downloaded changes; device backups remain available as an explicit recovery-copy
action. Repeated sync or restart does not create new groups or append “Synced” to
space names.

## Identity and data

Space, collection, group and tab IDs remain stable. Login profiles are created
locally for new groups and retained for existing ones. A tab link therefore keeps
its saved identity across computers, while the link still resolves only inside
the current user's authorized workspace. It never identifies someone else's
browser installation or grants an AI permission.

Selected workspace fields include space/collection names and appearance, group
names, AI aliases, group display and session-sharing mode, favorites, pins,
archived state, tab titles, defaults, order and current web URLs. Selected portable
preferences use the existing search-engine, spelling, zoom, font and shortcut
allowlist. Remote preferences are validated and applied through the ordinary
main-process preference path. Local selection is retained; on initial restoration
an empty device selects a restored space containing tabs.

Cookies, website login storage, private/non-web tabs, permission grants, AI trust,
extension targets, project paths, scripts and live processes are excluded. Notes,
Personal Data and saved-password records retain their separate unlock and restore
flows; this change does not silently weaken those protections.

## Encrypted reconciliation

`main/sync/workspace.ts` owns the shared reconciliation logic. Each device uploads
an AES-GCM `workspace_<deviceId>` record using the existing account key, fixed
service origin and conditional revision checks. The envelope is unchanged; the
server continues storing opaque encrypted records, so no server migration is
required. Existing `device_<deviceId>` backup records retain the old wire fields
for older clients and the account dashboard.

Registers represent spaces, collections, tabs, current URLs and individual
portable preference keys. Individual fields get monotonically increasing logical
clocks; the device ID breaks ties. Different fields merge independently, so a
website title update does not overwrite a pin or alias edit. Concurrent edits to
the same field resolve consistently to the later logical change, with a stable
device tie-break. Ordering has its own clock, so removing/reordering an adjacent
tab does not overwrite that tab's content edit. Structured preference values are
atomic; this is not a collaborative text editor.

Deletions are retained as tombstones. An offline device cannot restore a removed
tab simply by uploading its older copy. A deliberate later recreation is a newer
change. Tombstones are not silently pruned while offline devices may still need
them. Registers are bounded to 20,000; live snapshot limits and the existing 8 MiB
encrypted-record limit still apply. Quota/transport failures retain local changes
and use the existing retry scheduler.

Local baselines and pending registers are persisted in the existing OS-encrypted
account file, including before an upload succeeds. A restarted client rediscovers
the account feed and merges it with its pending changes. Selected-category changes
do not manufacture deletion events. Fresh device defaults cannot replace existing
synced choices. Legacy device backups seed shared identities; already-migrated
devices' legacy backups cannot resurrect deleted objects.

## Applying safely

A completed background sync sends a change signal to trusted workspace windows.
The renderer submits its current saved workspace and receives a proposed merged
layout. It ignores responses when local data changes before delivery, writes
through `AppManager`/`SpaceManager` and acknowledges the proposal only after both
stores succeed. Full-workspace writes preserve the existing normalization,
storage-recovery and group-lock checks while supporting windows scoped to one
group. Temporary/private window content does not publish a workspace.

Protected groups block changes until unlocked. Failed application is reported
as action required, and a failed spaces write rolls back the apps write. Remote
URLs awaiting the native view's state update do not get overwritten by its stale
pre-navigation URL. Sync does not initiate a task, unlock a group, overwrite local
credentials or enable a previously disabled category.

## Migration and verification

Previously restored copies have unrelated IDs. They are retained rather than
guessed to be duplicates from their names or URLs. Users can remove unwanted
copies normally; future sync uses the original stable identities.

`workspaceContinuity.test.ts` exercises two encrypted clients against a paginated
in-memory server with conditional revisions: bootstrap, metadata and profiles,
independent offline edits, tombstones, restart, legacy migration, preference
continuity, opt-out and deterministic conflicts. Renderer tests cover storage
application, stale responses, protected groups and cross-window saved data.

Run `node .erb/scripts/run-browser-ui-smoke.cjs --workspace-continuity-only`
from `apps/browser` after building for the actual Electron renderer/preload
integration. It uses two disposable clients, synthetic credentials and local demo
pages to verify automatic restore, initial space selection, remote edits, reload
without copies and deletion. It does not use the production account or establish
two-physical-computer end-to-end verification.

This implementation requires a desktop release. A successful local fixture does
not prove that the user's installed production version has the new behavior.
