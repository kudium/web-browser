# Developer Git changes

Developer uses a compact vertical tool rail: Files first, Pages and hooks, then Git,
followed by Terminal, Editor, Scripts, Links and project settings. The selected
view fills the remaining width. Primary view buttons support arrow keys and
Home/End; their labels remain available to assistive technology and tooltips.
The existing group picker and shared panel header remain the navigation host.

Repository discovery uses bounded steps and eight metadata workers. Active
Developer views continue unfinished searches through the existing workspace
watcher, retaining completed folders and pending reads. Background progress adds no banner
and requires no repeated Refresh clicks; closing the view stops background updates.

Staged/Unstaged section and folder menus stage/unstage their contents or stash
selected changes. File menus also offer Show diff, Jump to source, Copy as patch,
Save patch, Show Git history, Reveal in Finder and Move to Trash. Discard applies
only to tracked unstaged changes and restores the index version, preserving
staged work. A native confirmation warns that this operation cannot be undone
by Git. New files use Trash instead. Git stash includes both staged and working
changes for the selected paths; unrelated paths retain their changes.

Jump to source switches to Files, selects the file and opens its preview through
the existing file service. Drafts and existing editor/open-tab controls are reused.
File history shows the latest 25 commits for that path. Patch export is bounded
by the existing diff limits and does not silently export a truncated or binary
preview. Saving opens a native save dialog only after the action is chosen.
Scripts preload once for the available project and refresh on shared change events; opening their menu does not load values. Menus are constructed lazily, read cached metadata, and perform no Git or
filesystem work on opening. Mutations revalidate the reviewed status and linked
folder authority. Async history and source work cannot open in a newly selected
project. The Editor chooser lives in the Files toolbar. Its first explicit opening
loads installed editors; reopening reuses that list, with Refresh editors available
for rediscovery. Jump to Source opens Files, expands only the target's ancestors,
and selects, focuses and scrolls to the file in the tree.

The Developer tool rail has **Links** for project web links and **Git** for local
source control. Links currently contains the configured repository URL; the
main-process link catalog can add other named links later. Opening Links uses
cached project metadata and performs no network or filesystem work.

Git has Staged and Unstaged trees, grouped by folder. Plus stages a file,
folder, or section; minus unstages it. Selecting a file opens its read-only
diff. Choose **Combined** or **Side by side** in the diff header's layout menu.
The changes/diff divider resizes these panes; Side by side also has an adjustable
Before/After divider, with shared vertical scrolling. Layout choices and split
ratios are remembered. The preview includes the complete file context within the
inline size limits, opens at the first change, and lets users scroll through the
unchanged content before, between and after changes. Its scroll region supports
keyboard navigation. New files show only After; deleted files show only Before,
using the full preview width. A partially staged file appears in both sections: Staged compares
the index with HEAD, and Unstaged compares the working file with the index.
New files, deletions, and renames are supported. Unstaging never deletes a
working file, including before the first commit.

Editing the working file reuses the same preview frame without nested content
borders. Preview/Source, Save, Refresh and file options share one compact 28px
toolbar; the formatted preview and source editor fill the remaining height.

The commit message stays in memory for each linked group/project while switching
views or groups. **Commit** commits the index only. **Commit and Push** creates
the commit then pushes the current branch to its configured remote. Push uses
existing local Git credentials without a terminal password prompt. Configure
credentials and identity using the project terminal if necessary. Detached HEAD
cannot push. Push is never forced. A failed push leaves the successful commit
intact and offers the separate Push action for retry.

**Amend** retrieves the last commit's complete message on selection. Clearing
it restores the normal draft. Commit then amends that reviewed HEAD, including
message-only changes when nothing is staged. A changed HEAD is rejected.
Amending rewrites history and never enables force-push: an already-published
commit can therefore fail a normal push. For linked subfolders, amending a
commit containing changes outside that folder is blocked. Amend mode and its
draft stay associated with the linked group/project.

**Generate message** asks the currently configured AI to prefill the editor.
It defaults to Commitizen / Conventional Commits such as `feat(browser): add
tab previews`, and asks the model to follow an explicit repository convention
when provided. The result is editable and is never committed automatically.
The shared [feature AI request service](ai-text-requests.md) uses the current
provider without adding chat-history messages or browser tools.

Generation sends staged patch data only; amend mode also includes the previous
commit's safe patches and message. It does not send unstaged file content.
Known guidance files (`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.czrc`, and the
Commitizen/commitlint fields of `package.json`) are read from the linked folder
and relevant descendants on request, without executing configuration. Guidance
is capped at 32 KiB, each file at 8 KiB, and 12 files across at most eight
directories are inspected. Patch content is capped at 96 KiB and 50 files per
set; omitted/truncated content is marked. Known environment, key and credential
files are omitted; common token and secret-assignment patterns are redacted.
These filters cannot identify every possible secret in arbitrary source code;
review what is staged before sending it to a remote provider. Guidance and
patches are treated as untrusted data, and no tools are available to the model.

Git must be installed on the machine. `simple-git` 4.1.0 (MIT) wraps native Git
in the main process, retaining native repository, worktree, identity, hook,
and credential behavior. `react-diff-view` 3.3.3 (MIT) renders Git patches;
its renderer code and styles load only when a diff is selected. The existing
`react-arborist` virtualized tree handles large lists and keyboard navigation.
No second repository database or credential store is introduced.

Staged, Unstaged and their folders collapse independently and retain their open
state during refreshes. Right-click a file for View diff, Stage/Unstage file and
Copy relative path; folders have Stage/Unstage folder, Expand/Collapse and Copy
relative path. Section menus offer Stage/Unstage all changes and Expand/Collapse.
These native menus are constructed on request from the current cached tree;
opening them performs no filesystem or network work. Actions use the same
validated Git IPC path as the hover buttons.

The diff header is 32 px high, with 24 px controls. Generate sits beside Amend
in the compact message toolbar; its right side summarizes added, modified and
removed files, counted once across the two sections. Narrow panels show short
numeric status indicators with a descriptive accessible label and tooltip.

## Scope and safety

`site-developer-git` accepts typed status, watch, diff, stage, unstage, commit,
push, last-commit, generate-message and cancel-generation requests from the trusted workspace renderer only. The existing
source-tab/group resolver and linked-folder validation enforce group locks and
project access before and after asynchronous work. The renderer never supplies
a command, cwd, remote URL, or refspec. Paths are validated against the current
status and use literal Git pathspecs. Arbitrary traversal, `.git` paths, and
parent-symlink escapes are rejected. Untracked previews reject symbolic links,
check the opened file identity, and bound reads.

When a linked folder is inside a larger repository, only that folder's changed
files are shown. Outside staged files are counted without revealing their paths;
committing is blocked until the repository root is linked and reviewed. Renames
crossing the folder boundary cannot be staged or unstaged through that folder.
Merge conflicts block commits. Mutations are serialized per repository in this
process, and the reviewed HEAD/status/index version must still match. Native
Commit and generation use a HEAD/index snapshot so unrelated unstaged edits do
not invalidate the reviewed staged data. Git index locking remains responsible for other processes; there is no claim of
transactional isolation from external Git operations.

Repository-provided executable filesystem monitors are disabled for these
commands. Diff disables external diff and text conversion. Commit hooks and
existing credential helpers run for explicitly requested native operations.
Inherited Git override variables and pager/editor overrides are removed. Secret
URL credentials and common GitHub token formats are redacted from displayed
errors. No reset-hard, clean or force-push is exposed. Amend is available only
through the explicit checkbox and reviewed commit action.

## Responsiveness and lifecycle

Git reuses the shared project heading in its branch toolbar, keeping the project
name, alias copy control, branch/upstream status, Refresh and Push in one row.
Narrow panels collapse alias text and truncate labels while retaining actions.

Git status loads on selecting Git. Shared native watchers publish coalesced
changes after 200 ms; no interval polling or folder scans are introduced.
Initial loading shows a spinner and status. Once the list is visible, the footer
shows a spinner and Loading while the status request or progressive results are
still loading. Existing changes and drafts remain visible during refresh.
Hidden views unsubscribe and retain drafts. Focus and manual Refresh recover changes
when native watching is unavailable. Stale status and diff responses are ignored. Explicit actions take priority over in-flight background status reads.
Commit/push results survive switching Developer views. The tree is virtualized;
wide panels put the diff beside it, while narrow panels put the diff below.
Diffs are limited to 256 KiB and 4,000 lines. Every Git process has a 2 MiB
output ceiling. Local reads have a 30-second wall deadline; commit and push run
until completion or explicit cancellation. The footer shows Committing or Pushing
with an X Stop control before the status on the right. Stopping retains staged
changes and any commit already saved locally. The message splitter retains the
draft and diff, shrinks the commit section to 88px, and expands it to 90% of the
available height. The message header and footer use compact 22px and 24px controls.

## Verification

`.erb/scripts/developer-git-editor-smoke.cjs` checks the embedded editor's single
toolbar, borderless content, full-height scrolling, retained drafts and Save at
360/900px in both themes. Run it from `apps/browser` with
`env -u ELECTRON_RUN_AS_NODE npx electron .erb/scripts/developer-git-editor-smoke.cjs`.

`.erb/scripts/developer-git-diff-scroll-smoke.cjs` checks the production diff
component and stylesheet in Electron at 360/900px in light/dark appearance.
It verifies initial change focus, scrolling to both file ends, and keyboard
scrolling in Combined and Side by side layouts. Run it from `apps/browser` with
`env -u ELECTRON_RUN_AS_NODE npx electron .erb/scripts/developer-git-diff-scroll-smoke.cjs`.

`src/__tests__/projectGit.test.ts` exercises real disposable repositories,
partial staging, initial indexes, literal filenames, renames, deletion, linked
subfolders, stale snapshots, access revocation, bounded previews, shared watcher
cleanup, and a disposable local bare remote. It checks that a failed push keeps
the created commit. `.erb/scripts/browser-ui-smoke.cjs --project-git-only`
exercises trusted IPC and the actual Electron renderer, including Links, lazy
Git loading, diff selection, staging, retained commit drafts, index-only commits,
and narrow/wide panel bounds, all three splitters, message-only amend and
generation against a disposable local provider. It verifies current model
selection, staged-only data and unchanged chat histories. Tests never commit
or push the developer checkout or call a paid model.

The Git view uses the shared system-font and type-size tokens. Staged and Unstaged are semibold parent headings, with an 18 px indentation step for folders and files. Status labels, counts, and stage/unstage buttons appear on row hover or keyboard focus; touch layouts retain accessible controls. A vertical splitter between preview and commit sections uses the existing `react-resizable-panels` library, saves its layout, supports keyboard adjustment, and resets on double-click or Enter. Resizing keeps the selected diff and commit draft mounted.

## Folders containing multiple repositories

If the linked folder belongs to a repository, Git retains its existing root or
linked-subfolder scope. Git also continues discovering independent repositories below
it, including submodules and worktrees with a `.git` file. There is one **Staged** tree and one
**Unstaged** tree, each grouping files beneath their repository's relative folder
name. There is no repository picker and no duplicated commit form. The existing
shared diff, resizing, hover actions and lazy context menus remain in place.
Repository and folder groups start collapsed; Staged and Unstaged remain open.

Stage/Unstage all affects the respective files across roots; a repository or folder
action affects only its own files. File actions and Jump to source use the full
path within the linked folder. The shared commit message applies to repositories
with staged changes; untouched repositories are skipped. Commit and Push pushes
each resulting commit using its own upstream. Independent Git repositories cannot
commit atomically: a later failure retains successful commits and reports which
roots completed, leaving the remaining draft and staged changes available to retry.
AI generation makes one bounded request using guidance and staged changes from the
participating repositories. Amend is available when its target is unambiguous:
one repository, or one repository with staged changes.

Discovery skips symlinks and dependency/build directories. Its scan has a four-second
deadline, 32 folder levels, 10,000 queued/visited folders, 2,000 subdirectories per
directory, and 200 repositories. A visible notice reports incomplete results. Git validation
uses the existing command deadlines and linked-folder access checks. Status reads
have at most four repositories in flight. Opening context menus performs no scan.
Metadata reads run in batches of at most eight folders. Limit notices retain the
repositories already discovered and distinguish an incomplete search from a Git error.
Refresh Git bypasses the 60-second shared discovery cache; folder topology and Git-marker changes also
invalidate it. Ordinary file edits refresh status without rescanning the tree. Watchers and late
async responses are cleaned up when the linked project changes. Reviewed status
tokens include all repository identities and reviewed versions, and each mutation
revalidates the individual repository before acting.


## Working-file editing and preview latency

Diffs of HEAD and the index remain read-only. Edit working file opens the shared
DeveloperFiles editor inline, with its drafts, syntax support, versioned Save and
conflict checks. Saving does not stage changes or alter the reviewed index. The
inline editor loads only the selected file, without listing its parent folder.

Read-only workspace diff/history requests reuse the reviewed aggregate snapshot
for up to 60 seconds and validate the selected repository's current version and
scope. They do not run status in unrelated roots. Mutations still obtain fresh
aggregate review state. Repository identity metadata is bounded and cached; each
use rechecks access, real paths and Git markers, including new nested repositories.
Diffs also reuse a bounded 60-second repository review. They verify HEAD, index
metadata and the selected working file's metadata before reading its diff, rather
than running full status and statting unrelated changed files. A changed review
falls back to full validation. Mutations always run fresh status checks. Refreshing
the same file retains its visible diff while revalidating, instead of unmounting it.

### Progressive status loading

The trusted Files/Git IPC route streams read-only status snapshots while repository
discovery continues. Discovery queues at most four repository status reads at once;
completed roots are published at most once per 50 ms. A refresh retains previously
shown roots until their replacements arrive, then removes missing repositories in
the final snapshot. The renderer preserves the tree, selected preview and commit
message. It ignores progress after hiding or changing project context.

Partial snapshots are available for scoped diff previews without waiting for the
whole discovery scan. Mutating toolbar actions wait for a complete snapshot and
retain the existing fresh-version and project-access checks. Per-repository errors
are reported without discarding successfully loaded roots. This does not run
network commands or execute repository-provided filesystem monitors.

### Repository decisions

The compact Git header provides a clickable branch and a Repository menu for
pull requests, checks, local branches, and recent commit history. Pull requests
have their own tab in the Developer rail; the Repository menu opens that tab. With
multiple discovered repositories, the menu selects the repository these actions
operate on. Opening the menu builds cached metadata only, without Git reads or
network calls. Branches and history load when their actions are selected.

GitHub PR summaries use the locally authenticated `gh` integration in the main
process. Reads are coalesced and cached for 60 seconds, with a 15-second deadline
and 256 KiB output limit. Refresh PR status is explicit; there is no polling.
GitHub, GitLab, and Bitbucket repository links remain available without PR status.
The Pull requests tab lists up to 50 GitHub PRs with Open, Closed, and All filters,
search, review and check status, and a repository selector when needed. List reads
share the same bounded, cached main-process integration. Loading is visible,
refresh keeps the existing list, and hidden panels preserve search and content
while ignoring stale responses. Unsupported providers and unavailable GitHub
authentication offer the hosted pull-request link instead.
Each PR list row also has a separate browser-open action that opens the PR
directly without navigating into the detail view.
Selecting a PR opens a compact detail view inside the same tab. Back restores
the existing list, search, scroll position and row focus. The overview shows the
description, author, branches, review decision and GitHub merge state; a clean
merge state is labeled "No merge conflicts", not a promise that all requirements
have passed. Descriptions display as plain text with a collapsible, bounded area.
The description uses the shared default app text size, and a full-width View PR
button stays visible below the scrollable detail content.

Checks appear as compact rows. Failed GitHub Actions jobs expand on demand to
show failed-step names and plain-text logs, with a visible loading state. The
main process revalidates the current PR head and check identity, then confirms
the job's repository URL, ID, run and head SHA before reading failed-step output.
The job's attempt is selected when available. Renderer requests provide only
the PR number, displayed head and check identity, never a provider URL or path.
Other checks and unavailable, expired or oversized logs open the PR checks page
through the existing source-group tab path. Nothing reruns workflows or merges
the PR. Descriptions are capped at 32 Ki characters and check lists at 200 rows,
with truncation indicated. Each CLI read retains the 15-second deadline and
256 KiB output limit; detail and log caches retain entries for 60 seconds.
There is no background polling or eager log download. Hidden panels and changed
selections ignore stale responses; refresh clears previously expanded logs.
Links open through the existing tab creation path in the source project's group.
Credentials in remote URLs and authentication errors never reach the renderer.
Check results describe the PR head; a tooltip identifies a different local HEAD.
Unknown check results remain pending, and failures take precedence over pending.

The local branch picker lists up to 500 branches and requires a current reviewed
version before switching. Switching requires a linked repository root and a clean
working tree, including staged and untracked files. It never forces a checkout,
automatically stashes, or discards work. Git's own checks and the shared mutation
lock remain in effect. Drafts and unrelated views stay mounted. Async results are
ignored after the project, selected repository, or active panel changes.

Verification: `projectGitRepository.test.ts`, `projectRepository.test.ts`, and
`developerRepositoryActions.test.tsx` cover real local switches, dirty/stale
refusals, scope checks, URL validation, bounded/coalesced provider reads, lazy
menus and stale UI results. `.erb/scripts/developer-repository-review.cjs` checks
240/420/900px headers and branch dialogs in both themes with disposable mocked IPC.
It does not prove authentication or live GitHub availability.

`developerPullRequests.test.tsx` covers list loading, filters, retained content,
stale responses, and hosted-link fallback. The native fixture
`.erb/scripts/developer-pr-tab-review.cjs` checks the Files and Pull requests
headers and tab navigation at 280/420/900px in both themes. The Developer header
is 32px and the Files header is 28px, with the group picker sized to its content.
Editor selection lives in the rail; wrapping and discarding file edits live in
the file menu, leaving Save and Refresh as the primary file-header actions.
`developerPullRequestDetails.test.tsx` and `projectRepositoryDetails.test.ts`
cover on-demand reads, safe plain-text rendering, stale log responses, bounded
provider data, job/head validation and generic failure notices. The PR native
fixture also checks inline logs, hosted navigation and preserved list search.
