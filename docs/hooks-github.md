# GitHub hooks and marketplace sync

The public repository is https://github.com/kudium/web-browser-hooks.
Normal web publishing, JSON imports and existing browser installation remain
supported. Repository sync adds a second source workflow with explicit conflict
handling, not a replacement marketplace or a second execution-permission model.

## Repository contract

`catalog.json` has `schemaVersion: 1` and up to 100 hooks. Each entry contains
`slug`, `path: hooks/<slug>/manifest.json` and the manifest's raw-byte SHA-256.
Each manifest has `manifestVersion: 1`, a positive integer `version`, an
`author` object (`name`, optional `username` and HTTPS `url`), optional
`marketplaceId`, optional relative `screenshots`, and `hook` containing the
existing portable HookPackage. Marketplace sync requires `author.username`
to match an existing publisher account. Keep the existing ID when migrating.
Author details, version and identity belong in the manifest, not a separate
`marketplace.json`. The repository's root Node `package.json` is only tooling.

Legacy raw hook JSON and old catalog entries remain readable. Local grants and
settings never belong in the manifest. The browser shows direct-source author
details and version, and stores them with the installed source. This metadata
does not establish a verified publisher. Marketplace verification still uses
the existing authenticated marketplace envelope and content hash.

The initial repository import includes all 31 public listings, their approved
historical package versions, original publisher metadata and public screenshots.
No marketplace data is deleted. Screenshots remain managed by the web editor;
source sync retains them, along with likes, comments, authors and history.

## Sync

Sign in and open `/hooks/repository`, or choose **From GitHub** in the publish
editor. Choose **Check for updates** to load the latest `main` version automatically.
Review the new and updated hooks, then choose **Publish hooks**. Unchanged hooks
are collapsed and an up-to-date catalog needs no publication. No Git knowledge
or copied commit ID is required. The optional **Use a specific repository version**
section accepts a full commit SHA and explains what it means. Changing that value
invalidates the review. Confirmation publishes exactly the reviewed version, even
if GitHub changes in the meantime.

The authenticated API is `POST /api/hooks/repository-sync`, with JSON
`{"dryRun":true}` for latest-version preview, or an optional `commit` to choose
a specific full SHA. Confirmation requires `{"commit":"<reviewed SHA>","dryRun":false}`.
Publishing without a reviewed commit is rejected. The default ref lookup is a
fixed GitHub API request, capped at 16 KiB and 10 seconds; it sends no credentials.
Existing bearer and same-origin cookie authentication, ownership checks and
rate limits apply. Publishers sync their own entries. Administrators may sync
the entire catalog. No untrusted repository URL or publisher account ID is
accepted. The repository is fixed to `kudium/web-browser-hooks`.

All files are read from that single commit, without redirects or credentials.
Each read is capped at 256 KiB, the catalog at 8 MiB, and the entire fetch at
60 seconds. Packages pass normal package and source validation. Checksums are
validated before any database mutation. A transaction and advisory lock make
catalog sync atomic; repeated syncs do not create versions.

Same version and content adopts an existing listing unchanged. An update must
use exactly the next marketplace version. A new listing starts at version 1.
Changed source at an existing version, stale web edits, author mismatches and
identity changes produce conflicts. Export the latest public package and
reconcile in GitHub before retrying. Catalog removal never deletes a listing.

The source mapping records the slug, listing ID, synced commit, actor and time.
Neither repository source nor marketplace verification grants hook execution.
There is no scheduled polling or hosted Actions workflow.

## Direct installation

Browser installation accepts public HTTPS JSON URLs, GitHub `blob` file links,
GitHub Raw URLs and marketplace listing links. For an install link use:

```
kudium://install-hook?url=<URL-encoded public package URL>
```

Example package:
`https://github.com/kudium/web-browser-hooks/blob/main/hooks/session-keeper/manifest.json`.
Use a full commit in place of `main` to pin source. Repository root URLs and
GitHub HTML pages are not packages; select the actual JSON file. GitHub Raw
responses may be `text/plain`; only that exact host gets this MIME exception.
Other sources must return JSON. HTTPS, DNS pinning, public-address checks,
redirect validation, size limits, minimum browser version, review receipts,
destination scope and execution consent remain intact.

The new adapters require a browser build containing this change. The existing
stable v1.0.50 continues to install through the marketplace; publishing source
or deploying the website does not update an installed browser binary.

## Verification and deployment

Run the focused browser fetch/installation tests and web repository tests.
The native main-process install check is
`env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron .erb/scripts/hook-repository-install-smoke.cjs`
from `apps/browser`. It fetches a real GitHub package and exercises preview,
renderer ownership, installation, persisted source and one-use receipts in a
disposable profile without executing the hook against a website.
`hook-manifest-preview-smoke.cjs <manifest-file>` checks the production install
component and stylesheet with author metadata in light/dark and narrow layouts.
PostgreSQL integration requires a dedicated localhost `TEST_DATABASE_URL`.
Apply migration 0016 through the existing deployment migration command.

For a real GitHub-to-marketplace UI fixture, start:

```
TEST_DATABASE_URL=postgres://localhost:5432/kudium_hooks_repository_test \
  bun apps/web/scripts/hook-repository-test-server.ts <full GitHub commit SHA>
```

It seeds isolated Atlas Studio records from the public repository and serves
the production routes and styles at `http://localhost:4317/hooks/repository`.
Its fixture authentication is local only and must never be deployed. Preview
and sync the commit, repeat, and confirm source mappings and versions remain
unchanged. Normal web edits and transactional conflict recovery are covered
by the PostgreSQL integration tests.

With that fixture running, from `apps/browser` run
`env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron .erb/scripts/hook-authoring-ui-smoke.cjs`.
This checks production publishing/review layouts at desktop and mobile sizes,
real latest-version lookup and unchanged-state handling. Stubbed API responses
then test exact-version confirmation, edited-input invalidation and conflict
recovery without publishing any real marketplace hook. It saves screenshots
in a disposable temporary directory.
