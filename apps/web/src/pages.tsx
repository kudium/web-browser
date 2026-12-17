import { homeImageUrl } from "./demo-images";
import { useCases } from './use-cases';
import { Theme } from "@radix-ui/themes";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { serviceOrigin } from "./config";
import { tutorials, type Tutorial } from "./tutorials";
import type { groupReleaseHistory, ReleaseHistoryEntry } from "./releases";
const radixStylesheetVersion = createHash("sha256").update(readFileSync(new URL("../node_modules/@radix-ui/themes/styles.css", import.meta.url))).digest("hex").slice(0, 12);
const stylesheetVersion = createHash("sha256").update(readFileSync(new URL("../public/site.css", import.meta.url))).digest("hex").slice(0, 12);
const uiStylesheetVersion = createHash("sha256").update(readFileSync(new URL("../public/ui.css", import.meta.url))).digest("hex").slice(0, 12);
const analyticsScriptVersion = createHash("sha256").update(readFileSync(new URL("../public/analytics.js", import.meta.url))).digest("hex").slice(0, 12);
const navigationScriptVersion = createHash("sha256").update(readFileSync(new URL("../public/navigation.js", import.meta.url))).digest("hex").slice(0, 12);
export const githubUrl = "https://github.com/kudium/web-browser";
/** Content hash for a file in public/, so a deploy replaces cached copies. */
export const assetVersion = (file: string) => createHash("sha256").update(readFileSync(new URL(`../public/${file}`, import.meta.url))).digest("hex").slice(0, 12);
const hooksGithubUrl = "https://github.com/kudium/web-browser-hooks";
const sponsorsUrl = "https://github.com/sponsors/kudium";
export function Layout({
  children,
  docs = false,
  privatePage = false,
  title,
  canonicalPath,
  description,
  stylesheet,
  image,
}: {
  children: ReactNode;
  docs?: boolean;
  privatePage?: boolean;
  title?: string;
  canonicalPath?: string;
  description?: string;
  stylesheet?: string;
  image?: string;
}) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{`${
          title ||
          (docs
            ? "Documentation"
            : privatePage
            ? "Your account"
            : "Everything you’re working on, in one window")
        } · Kudium Browser`}</title>
        <meta
          name="description"
          content={description || "Kudium brings your tabs, AI, project files and terminals into one focused browser workspace."}
        />
        {privatePage ? (
          <meta name="robots" content="noindex" />
        ) : (
          <link
            rel="canonical"
            href={`${serviceOrigin}${canonicalPath || (docs ? "/docs" : "/")}`}
          />
        )}
        {image && <>
          <meta property="og:type" content="website" />
          <meta property="og:title" content="Kudium Browser" />
          <meta property="og:description" content={description} />
          <meta property="og:url" content={`${serviceOrigin}${canonicalPath || "/"}`} />
          <meta property="og:image" content={`${serviceOrigin}${image}`} />
          <meta name="twitter:card" content="summary_large_image" />
        </>}
        <link rel="icon" href="/assets/product/origin-logo.png" />
        <link rel="stylesheet" href={`/assets/site.css?v=${stylesheetVersion}`} />
        {stylesheet && <link rel="stylesheet" href={stylesheet} />}
        <link rel="stylesheet" href={`/assets/radix-themes.css?v=${radixStylesheetVersion}`} />
        <link rel="stylesheet" href={`/assets/ui.css?v=${uiStylesheetVersion}`} />
      </head>
      <Theme asChild appearance="light" accentColor="teal" grayColor="gray" radius="large" panelBackground="solid" scaling="100%">
      <body className={privatePage ? "account-page" : undefined}>
        <header>
          <a className="brand" href="/" aria-label="Kudium home">
            <img
              className="logo"
              src="/assets/product/origin-logo.png"
              width="28"
              height="31"
              alt=""
            />{" "}
            <span className="brand-name">Kudium</span>
          </a>
          <nav aria-label="Main navigation">
            {!privatePage && <a className="nav-primary" href="/#highlights">Features</a>}
            <a className="nav-quick" href="/hooks" aria-current={canonicalPath?.startsWith('/hooks') ? 'page' : undefined}>Hooks</a>
            {!privatePage && <a className="nav-primary" href="/docs" aria-current={docs ? "page" : undefined}>Docs</a>}
            <a className="nav-quick account-link" href="/account" aria-current={canonicalPath?.startsWith('/account') ? 'page' : undefined}>Account</a>
            {!privatePage && <>
              <a className="nav-github" href={githubUrl} aria-label="Kudium on GitHub">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .75a11.25 11.25 0 0 0-3.56 21.92c.56.1.77-.24.77-.54v-2.1c-3.13.68-3.79-1.33-3.79-1.33-.51-1.3-1.25-1.65-1.25-1.65-1.02-.7.08-.69.08-.69 1.13.08 1.72 1.16 1.72 1.16 1 1.72 2.62 1.22 3.26.93.1-.73.39-1.22.71-1.5-2.5-.29-5.13-1.25-5.13-5.57 0-1.23.44-2.23 1.16-3.02-.12-.28-.5-1.42.11-2.96 0 0 .95-.3 3.1 1.15A10.8 10.8 0 0 1 12 6.17c.96 0 1.92.13 2.82.38 2.15-1.45 3.09-1.15 3.09-1.15.62 1.54.23 2.68.12 2.96.72.79 1.15 1.79 1.15 3.02 0 4.33-2.63 5.28-5.14 5.56.4.35.76 1.03.76 2.08v3.11c0 .3.2.65.78.54A11.25 11.25 0 0 0 12 .75Z"/></svg>
              </a>
              <a className="nav-button" href="/download" aria-label="Get Kudium Browser"><span className="nav-download-full">Get Browser</span><span className="nav-download-short">Get</span></a>
              <details className="nav-menu">
                <summary aria-label="Navigation menu">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
                </summary>
                <div className="nav-menu-links">
                  <a href="/#highlights">Features</a>
                  <a href="/docs">Documentation</a>
                  <a href="/tutorials">Tutorials</a>
                  <a href={githubUrl}>GitHub</a>
                  <a href={hooksGithubUrl}>Hooks on GitHub</a>
                </div>
              </details>
            </>}
          </nav>
        </header>
        {!privatePage && <script src={`/assets/navigation.js?v=${navigationScriptVersion}`} defer />}
        {children}
        <footer className="site-footer">
          <div className="footer-main">
            <a className="brand" href="/">Kudium</a>
            {!privatePage && <nav className="footer-navigation" aria-label="Footer navigation">
              <div><h2>Browser</h2><a href="/download">Download</a><a href="/use-cases" aria-current={canonicalPath === "/use-cases" ? "page" : undefined}>Use cases</a><a href="/whats-new">What’s new</a></div>
              <div><h2>Resources</h2><a href="/tutorials">Tutorials</a><a href="/docs">Documentation</a><a href="/releases">Release history</a></div>
              <div><h2>Project</h2><a href={githubUrl}>GitHub</a><a href={hooksGithubUrl}>Hook repository</a><a href={`${githubUrl}/issues`}>Report an issue</a><a href={sponsorsUrl}>Sponsor</a></div>
            </nav>}
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getUTCFullYear()} Kudium</span>
            <a href="/privacy" className="privacy-link">Privacy</a>
            {!privatePage && <><a href="/account">Account</a><button type="button" data-analytics-settings>Analytics preferences</button></>}
          </div>
        </footer>
        {!privatePage && <>
          <section className="analytics-consent" aria-label="Analytics preferences" hidden data-analytics-consent>
            <p>Allow Google Analytics to measure page visits? This helps us improve the website. <a href="/privacy#cookies">Privacy details</a></p>
            <button type="button" data-analytics-allow>Allow analytics</button>
            <button type="button" data-analytics-decline>Decline</button>
          </section>
          <script src={`/assets/analytics.js?v=${analyticsScriptVersion}`} defer />
        </>}
        {!privatePage && canonicalPath !== "/whats-new" && <>
          <a className="whats-new-fab" href="/whats-new">
            <span className="whats-new-fab-icon" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11a9 9 0 1 1 2.6 7.4M3 4v7h7M12 7v5l3 2" /></svg></span>
            <span>What’s new</span>
          </a>
          <script src="/assets/whats-new-fab.js?v=1" defer />
        </>}
      </body>
      </Theme>
    </html>
  );
}
export function useCasesPage() {
  return "<!doctype html>" + renderToStaticMarkup(
    <Layout title="Use cases — a workspace for the way you work" canonicalPath="/use-cases" description="Explore Kudium Browser workflows for development, research, client work, everyday browsing and website hooks, with practical setup guides.">
      <main className="use-cases">
        <section className="use-case-hero" aria-labelledby="use-cases-title">
          <h1 id="use-cases-title">A workspace for the way you work.</h1>
          <p className="use-case-lead">Build a project. Research an idea. Bring order to your day. Keep your tabs, AI and local tools together in a workspace that fits what you’re doing.</p>
          <div className="campaign-actions"><a className="button" href="/download">Get Kudium Browser</a><a className="text-link" href="#workflows">Explore use cases</a></div>
          <p className="use-case-caption">Free and open source.</p>
        </section>
        <nav id="workflows" className="use-case-picker" aria-label="Choose a use case">
          {useCases.map(item => <a href={`#${item.id}`} key={item.id}>{item.label}</a>)}
        </nav>
        {useCases.map(item => <section id={item.id} className="use-case-story" aria-labelledby={`${item.id}-title`} key={item.id}>
          <div className="use-case-story-heading"><h2 id={`${item.id}-title`}>{item.title}</h2><p>{item.summary}</p></div>
          <figure className="use-case-screen"><img src={homeImageUrl(`${item.image}-sm`)} srcSet={`${homeImageUrl(`${item.image}-sm`)} 1200w, ${homeImageUrl(item.image)} 2400w`} sizes="(max-width: 1200px) 92vw, 1104px" alt={item.alt} width="1200" height="750" loading="lazy" /><figcaption>{item.caption}</figcaption></figure>
          <div className="use-case-steps">{item.steps.map(([title, description]) => <div key={title}><h3>{title}</h3><p>{description}</p></div>)}</div>
          <div className="use-case-outcome"><p><strong>What you get</strong>{item.outcome}</p><div>{item.guides.map(([slug, label]) => <a href={`/tutorials/${slug}`} key={slug}>{label}</a>)}{item.id === 'website-hooks' && <a href="/hooks">Explore the marketplace</a>}</div></div>
        </section>)}
        <section className="use-case-faq" aria-labelledby="use-case-faq-title"><div><h2 id="use-case-faq-title">Frequently asked questions.</h2></div><div>
          <details><summary>Do I need to use AI?</summary><p>No. Spaces, groups, project files, the terminal and hooks are useful on their own. Open the Assistant when it helps your workflow.</p></details>
          <details><summary>What can the Assistant access?</summary><p>You choose the context and permissions you give it. Review the <a href="/tutorials/ai-permissions">AI access guide</a> before connecting sensitive files or pages.</p></details>
          <details><summary>How do I get started?</summary><p>Download the browser, create a group for something you’re working on, and add a few related tabs. The <a href="/tutorials/first-workspace">first workspace guide</a> walks you through it.</p></details>
        </div></section>
        <section className="use-case-cta"><h2>Start with one project.<br />Make the workspace yours.</h2><div className="campaign-actions"><a className="button" href="/download">Get Kudium Browser</a><a className="text-link" href="/tutorials/first-workspace">Take the first steps</a></div></section>
      </main>
    </Layout>
  );
}

function ReleaseList({
  entries,
  compact = false,
}: {
  entries: ReleaseHistoryEntry[];
  compact?: boolean;
}) {
  const platformName = { darwin: "macOS", win32: "Windows", linux: "Linux" };
  return (
    <ul className="release-list">
      {entries.map((release) => {
        const notes = release.notes.filter(
          (note) => note.trim() !== `Kudium Browser ${release.version}`
        );
        return (
          <li
            className="release-row"
            key={`${release.channel}/${release.version}`}
          >
            <div className="release-row-heading">
              {compact ? (
                <h3>{release.version}</h3>
              ) : (
                <h2>{release.version}</h2>
              )}
              <span className="release-channel">
                {release.channel === "stable" ? "Stable" : "Beta"}
              </span>
              <time dateTime={release.publishedAt}>
                {new Date(release.publishedAt).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                  timeZone: "UTC",
                })}
              </time>
            </div>
            <div className="release-downloads">
              {release.targets.map((target) => (
                <div key={`${target.platform}/${target.arch}`}>
                  <span className="release-target-label">
                    {platformName[target.platform]}{" "}
                    {target.platform === "darwin"
                      ? target.arch === "arm64"
                        ? "Apple silicon"
                        : "Intel"
                      : target.arch === "arm64"
                      ? "ARM64"
                      : "Intel / AMD"}
                  </span>
                  {target.files.map((file) => {
                    const name =
                      new URL(file.url).pathname
                        .split("/")
                        .at(-1)
                        ?.toLowerCase() || "";
                    const format = name.endsWith(".dmg")
                      ? "DMG"
                      : name.endsWith(".zip")
                      ? "ZIP"
                      : name.endsWith(".exe")
                      ? "Installer"
                      : name.endsWith(".appimage")
                      ? "AppImage"
                      : "Download";
                    return (
                      <a
                        key={file.url}
                        href={file.url}
                        title={`${(file.size / 1024 / 1024).toFixed(1)} MB`}
                        aria-label={`Download ${release.version} for ${
                          platformName[target.platform]
                        } ${target.arch}, ${format}`}
                      >
                        {format}
                      </a>
                    );
                  })}
                </div>
              ))}
            </div>
            {notes.length > 0 && (
              <details className="release-notes">
                <summary>Release notes</summary>
                {notes.map((note, index) => (
                  <p key={index}>{note}</p>
                ))}
              </details>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function downloadPage(recentReleases: ReleaseHistoryEntry[] = []) {
  return "<!doctype html>" + renderToStaticMarkup(
    <Layout title="Download" canonicalPath="/download">
      <main className="download-page">
        <div className="download-hero">
        <div className="download-hero-copy">
        <h1>Download Kudium Browser.</h1>
        <p className="download-intro">Free and open source. A little more room for your work.</p>
        <section className="download-recommendation" aria-labelledby="recommended-platform" hidden data-download-recommendation>
          <h2 id="recommended-platform" data-download-title />
          <div className="download-split">
            <a className="download-primary" data-download-primary hidden />
            <details className="download-options" data-download-options>
              <summary aria-label="Choose a download" data-download-trigger>
                <span data-download-trigger-label>Choose a build</span>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="m3 4.5 3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </summary>
              <div className="download-options-list">
                {(["darwin", "win32", "linux"] as const).map((platform, i) => (
                  <div key={platform}>
                    <h3>{["macOS", "Windows", "Linux"][i]}</h3>
                    <a href={`/download/${platform}/arm64`}>{i === 0 ? "Apple silicon" : "ARM64"}</a>
                    <a href={`/download/${platform}/x64`}>{i === 0 ? "Intel Mac" : "Intel / AMD"}</a>
                  </div>
                ))}
              </div>
            </details>
          </div>
        </section>
        </div>
        <figure className="download-app-preview">
          <a href={homeImageUrl("home-trip-3")} aria-label="View the full Kudium Browser screenshot">
            <img src={homeImageUrl("home-trip-3-sm")} srcSet={`${homeImageUrl("home-trip-3-sm")} 1200w, ${homeImageUrl("home-trip-3")} 2400w`} sizes="(max-width: 900px) 92vw, 720px" width="1200" height="750" alt="Kudium with a Kyoto travel guide, Google Maps and a trip plan open side by side" />
          </a>
        </figure>
        </div>
        <section aria-labelledby="all-downloads-title" className="all-downloads">
          <h2 id="all-downloads-title">All downloads</h2>
          <div className="platform-grid">
            {(["darwin", "win32", "linux"] as const).map((platform, i) => (
              <article key={platform}>
                <h3>{["macOS", "Windows", "Linux"][i]}</h3>
                <a className="platform-link" href={`/download/${platform}/arm64`}>{i === 0 ? "Apple silicon" : "ARM64"}</a>
                <a className="platform-link" href={`/download/${platform}/x64`}>{i === 0 ? "Intel Mac" : "Intel / AMD"}</a>
              </article>
            ))}
          </div>
          <p className="availability">Builds are available as releases are published. <a href="/docs#updates">About updates</a></p>
        </section>
        <section className="download-release-history" aria-labelledby="download-history-title">
          <h2 id="download-history-title">Recent releases</h2>
          <p className="download-history-intro">The five most recent published versions, with downloads for each computer.</p>
          {recentReleases.length ? <ReleaseList entries={recentReleases} compact /> : <p className="release-empty">No published versions yet.</p>}
          <a className="text-link" href="/releases">Browse all versions →</a>
        </section>
      </main>
      <script src="/assets/download.js" defer />
    </Layout>
  );
}

export function releaseHistoryPage(history: ReturnType<typeof groupReleaseHistory>, channel: 'all' | 'stable' | 'beta') {
  const pageUrl = (page: number) => `/releases?channel=${channel}&page=${page}`;
  return '<!doctype html>' + renderToStaticMarkup(
    <Layout title="Release history" canonicalPath="/releases">
      <main className="release-history">
        <div className="release-history-heading">
          <h1>Releases</h1>
          <p>Download current and older versions.</p>
          <a className="text-link" href="/download">Get the latest stable version →</a>
        </div>
        <nav className="release-filters" aria-label="Release channel">
          {(['all', 'stable', 'beta'] as const).map(value => <a key={value} href={`/releases?channel=${value}`} aria-current={channel === value ? 'page' : undefined}>{value === 'all' ? 'All versions' : value === 'stable' ? 'Stable' : 'Beta'}</a>)}
        </nav>
        <p className="release-history-help">Beta versions let you try upcoming changes. Before installing an older version, back up your browser data; newer data may not work with it.</p>
        {history.releases.length === 0 ? <section className="release-empty"><h2>{history.total ? 'No versions on this page.' : 'No published versions yet.'}</h2><p>{history.total ? 'Return to the first page to browse available releases.' : 'Downloads will appear here when a release is published.'}</p>{history.total > 0 && <a className="text-link" href={pageUrl(1)}>View releases →</a>}</section> : <ReleaseList entries={history.releases} />}
        {history.releases.length > 0 && history.totalPages > 1 && <nav className="release-pagination" aria-label="Release pages">{history.page > 1 && <a href={pageUrl(history.page - 1)}>← Newer versions</a>}<span>Page {history.page} of {history.totalPages}</span>{history.page < history.totalPages && <a href={pageUrl(history.page + 1)}>Older versions →</a>}</nav>}
      </main>
    </Layout>
  );
}

export function documentation() {
  return (
    "<!doctype html>" +
    renderToStaticMarkup(
      <Layout docs>
        <main className="docs-layout">
          <aside className="docs-nav">

            <a href="/tutorials">Browser tutorials ↗</a>
            <a href="/docs/notes-and-activity">Notes and Activity API</a>
            <a href="#browser-links">Browser links and AI references</a>
            <a href="/tutorials/website-hooks#context-and-api">Hook actions: context and api</a>
            <a href="/tutorials/hook-appearance">Hook backgrounds and decorations</a>
            <a href="#overview">Service overview</a>
            <a href="#updates">App updates</a>
            <a href="#sync">Encrypted sync</a>
            <a href="#api">API reference</a>
            <a href="#deployment">Deployment</a>
          </aside>
          <div className="docs-content">
            <section id="browser-links">
              <h2>Browser links and AI references</h2>
              <p>Use <code>kudium://tab/TAB_ID?group=GROUP_KEY&amp;space=SPACE_ID</code> to open a saved tab in its exact group and space. Group links use <code>kudium://group/GROUP_KEY?space=SPACE_ID</code>. Copy these from the address bar or the tab/group Add to AI menu.</p>
              <p>For a web launch page, link to <code>/open?link=ENCODED_KUDIUM_URI</code> on browser.kudium.com. Encode the full Kudium URI with <code>encodeURIComponent</code>. The page offers an explicit Open in Kudium Browser button and a download link.</p>
              <p>MCP <code>list_tabs</code> and <code>list_groups</code> return <code>deepLink</code>. Pass it to <code>resolve_reference</code>, then use the returned <code>tabId</code> with other tools. Internal chat also recognizes these references. Existing scope, group locks and action approvals still apply.</p>
              <p>These are local browser references, not public webpage URLs or access credentials. A missing, archived or moved tab is unavailable; the browser never substitutes another tab with the same URL. Opening a link does not start AI work, change chat history or grant external access. Private-window references are not offered for external sharing.</p>
            </section>
            <section id="overview">

              <h1>
                Kudium service documentation.
              </h1>
              <p className="lead">
                A Bun + Hono service for release distribution, encrypted sync
                records and these React pages.
              </p>
              <div className="callout">
                Desktop account sync uses device approval, an on-device recovery key, and encrypted per-device snapshots. The updated app and backend must both be deployed. Native iCloud sync is a separate integration.
              </div>
            </section>
            <section id="updates">
              <h2>App updates</h2>
              <p>
                Publish a release manifest with a canonical semantic version,
                platform, architecture, channel and HTTPS asset URLs. The server
                selects the highest matching version, so publishing an older
                build never downgrades clients.
              </p>
              <pre>
                <code>
                  {
                    "GET /v1/updates/latest?platform=darwin&arch=arm64&channel=stable&currentVersion=1.0.0"
                  }
                </code>
              </pre>
              <p>
                Use the generic electron-updater feed at{" "}
                <code>/updates/stable/darwin/arm64/latest-mac.yml</code>.
                Windows uses <code>latest.yml</code>; Linux uses{" "}
                <code>latest-linux.yml</code>. Beta uses the equivalent beta
                filenames and channel path. Artifacts and their blockmaps must
                already be uploaded before publication.
              </p>
              <p>
                Set electron-builder’s generic publish URL for each platform and
                architecture. The packaged app-update.yml must point at this
                service. macOS automatic updates require a ZIP and a signed,
                notarized app; Windows requires a signed NSIS installer. The
                database stores metadata, not installers.
              </p>
            </section>
            <section id="sync">
              <h2>Encrypted sync</h2>
              <p>
                Sign in through Better Auth. Browser account pages use HTTP-only
                cookies; desktop sync requests use the signed set-auth-token
                credential as a Bearer token. The service checks the session in
                PostgreSQL and derives ownership from the user ID. No account ID
                is accepted from the client.
              </p>
              <p>
                The envelope matches the desktop AES-256-GCM helper: version,
                recordId, keyVersion, nonce, ciphertext and tag. Nonces and tags
                use canonical base64. The envelope API stores ciphertext.
                Account-managed sync provisions account keys separately and
                decrypts data for the authenticated dashboard.
              </p>
              <p>
                The account dashboard shows synced notes, apps and tabs, page hooks,
                personal details, saved forms, documents and passwords. In Kudium
                Browser, enable Personal details, forms &amp; documents in Preferences
                → Sync, then choose Unlock &amp; sync personal data. This includes
                saved information and logins from all groups. Documents are encrypted
                in chunks and can be downloaded from the dashboard. Manage these
                personal records in the browser and sync again to update their backups.
              </p>
              <div className="callout">
                Storage accepts encrypted envelopes, but cannot verify their
                cryptographic authenticity. Clients must authenticate and
                decrypt incoming records. Desktop sign-in uses Better Auth device authorization. A configured account-managed sync service makes data available after sign-in; legacy recovery-key backups require a one-time migration. Account sessions can be revoked from the account page.
              </div>
              <p>
                Create records with <code>If-None-Match: *</code>. Update or
                delete using <code>If-Match: "revision"</code>. Stale revisions
                return 409; missing preconditions return 428. Preserve local
                changes and resolve conflicts before retrying.
              </p>
              <pre>
                <code>{`PUT /v1/sync/records/opaque-record-id
Authorization: Bearer <access-token>
If-None-Match: *
Content-Type: application/json

{
  "version": 1,
  "recordId": "opaque-record-id",
  "keyVersion": 1,
  "nonce": "<12 bytes in base64>",
  "ciphertext": "<encrypted bytes in base64>",
  "tag": "<16 bytes in base64>"
}`}</code>
              </pre>
              <p>
                Read changes in pages, saving the returned account-scoped cursor
                only after applying that page. Deleted records appear as
                tombstones. Remote tabs must remain separate from active local
                tabs; sync must not navigate or close them automatically.
              </p>
            </section>
            <section id="api">
              <h2>API reference</h2>
              <div className="api-table">
                <table>
                  <thead>
                    <tr>
                      <th>Route</th>
                      <th>Behavior</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ["GET /health", "Liveness; GET /ready checks PostgreSQL"],
                      [
                        "GET /v1/updates/latest",
                        "Latest matching release and availability",
                      ],
                      [
                        "GET /v1/sync/status",
                        "Usage, quota and current cursor",
                      ],
                      [
                        "GET /v1/sync/records/:id",
                        "Encrypted envelope and revision ETag",
                      ],
                      [
                        "PUT /v1/sync/records/:id",
                        "Conditional creation or update",
                      ],
                      ["DELETE /v1/sync/records/:id", "Conditional tombstone"],
                      [
                        "GET /v1/sync/changes",
                        "cursor and limit (1–20; default 10)",
                      ],
                      [
                        "DELETE /v1/sync/data",
                        "Erase cloud ciphertext; X-Confirm-Delete: all-sync-data",
                      ],
                    ].map(([route, detail]) => (
                      <tr key={route}>
                        <td>
                          <code>{route}</code>
                        </td>
                        <td>{detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                Sync routes require authentication. Each envelope is limited to
                8 MiB of ciphertext; live records have a 64 MiB encoded quota,
                history has a 256 MiB quota, each account can use 10,000 record
                IDs including tombstones, and history is bounded to 100,000
                events. An explicit full-resync and compaction protocol is
                required before those bounds become restrictive. Pages can be
                large; request a smaller limit on constrained devices.
              </p>
              <p>
                Cloud deletion erases current and historical ciphertext and
                preserves opaque tombstones and revision ordering. Backups and
                data already downloaded by devices require separate retention
                and deletion policies.
              </p>
            </section>
            <section id="deployment">
              <h2>Run the service</h2>
              <pre>
                <code>{`cd apps/web
bun install
cp .env.example .env
# Configure PostgreSQL, Better Auth secret/base URL and allowed asset origins.
bun run db:migrate
bun run dev`}</code>
              </pre>
              <p>
                Use PostgreSQL with Drizzle migrations. Terminate HTTPS at your
                reverse proxy. Configure request limits and distributed rate
                limiting at the edge before scaling beyond one process. Run
                migrations as a deployment step, not in every server process.
              </p>
              <p>
                Publish with <code>bun run release:publish manifest.json</code>{" "}
                using a trusted release job with database access. No public
                release administration endpoint is exposed. See the service
                README for the manifest format and deployment details.
              </p>
            </section>
          </div>
        </main>
      </Layout>
    )
  );
}
export function tutorialIndex() {
  const categories = [...new Set(tutorials.map((t) => t.category))];
  return (
    "<!doctype html>" +
    renderToStaticMarkup(
      <Layout title="Tutorials" canonicalPath="/tutorials">
        <main className="tutorial-hub">
          <div className="tutorial-heading">

            <h1>
              Kudium Browser tutorials.
            </h1>
            <p>
              From your first tab to your next project.
              <br />
              Learn the browser, one useful step at a time.
            </p>
          </div>
          <nav className="tutorial-categories" aria-label="Tutorial categories">
            {categories.map((category) => (
              <a
                key={category}
                href={`#${category.toLowerCase().replaceAll(" ", "-")}`}
              >
                {category}
              </a>
            ))}
          </nav>
          {categories.map((category) => (
            <section
              className="tutorial-category"
              id={category.toLowerCase().replaceAll(" ", "-")}
              key={category}
            >
              <h2>{category}</h2>
              <div className="tutorial-grid">
                {tutorials
                  .filter((t) => t.category === category)
                  .map((t) => (
                    <a
                      className="tutorial-card"
                      key={t.slug}
                      href={`/tutorials/${t.slug}`}
                    >
                      <h3>{t.title}</h3>
                      <p>{t.summary}</p>
                      <span className="text-link">
                        Read the guide <span aria-hidden="true">›</span>
                      </span>
                    </a>
                  ))}
              </div>
            </section>
          ))}
          <div className="tutorial-service">
            <h2>Kudium service documentation</h2>
            <p>
              Read the backend documentation for updates, encrypted sync and
              deployment.
            </p>
            <a className="text-link" href="/docs">
              Service documentation ›
            </a>
          </div>
        </main>
      </Layout>
    )
  );
}
export function tutorialPage(tutorial: Tutorial) {
  const related = tutorials
    .filter((t) => t.category === tutorial.category && t.slug !== tutorial.slug)
    .slice(0, 3);
  return (
    "<!doctype html>" +
    renderToStaticMarkup(
      <Layout
        title={tutorial.title}
        canonicalPath={`/tutorials/${tutorial.slug}`}
      >
        <main className="tutorial-article">
          <a className="text-link" href="/tutorials">
            ‹ All tutorials
          </a>

          <h1>{tutorial.title}</h1>
          <p className="lead">{tutorial.summary}</p>
          <div className="tutorial-path">
            <p>{tutorial.path}</p>
          </div>
          {tutorial.image && (
            <figure className="tutorial-screen">
              <a
                href={`/assets/product/demo/${tutorial.image}.webp`}
                aria-label="Open full size screenshot"
              >
                <img
                  src={`/assets/product/demo/${tutorial.image}.webp?v=16`}
                  alt={tutorial.imageAlt || `${tutorial.title} in the real Kudium Browser interface with fictional Atlas Studio demo data`}
                  width="1280"
                  height="800"
                />
              </a>
              <figcaption>
                {tutorial.imageCaption || "Real app interface. Fictional Atlas Studio demo data. Click to enlarge."}
              </figcaption>
            </figure>
          )}
          <ol className="tutorial-steps">
            {tutorial.steps.map(([title, detail], i) => (
              <li key={title} id={`step-${i + 1}`}>
                <h2>{title}</h2>
                <p>{detail}</p>
              </li>
            ))}
          </ol>
          {tutorial.sections?.map((section) => (
            <section className="tutorial-reference-section" key={section.id} aria-labelledby={section.id}>
              <h2 id={section.id}>{section.title}</h2>
              {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
              {section.images?.map((image) => (
                <figure className="tutorial-screen" key={image.name}>
                  <a href={`/assets/product/demo/${image.name}.webp?v=16`} aria-label="Open full size screenshot">
                    <img src={`/assets/product/demo/${image.name}.webp?v=16`} alt={image.alt} width="820" height="580" loading="lazy" />
                  </a>
                  <figcaption>{image.caption}</figcaption>
                </figure>
              ))}
              {section.reference && (
                <div className="tutorial-reference-table">
                  <table aria-label={section.title}>
                    <thead><tr><th scope="col">Property or method</th><th scope="col">What it does</th></tr></thead>
                    <tbody>{section.reference.map(([name, detail]) => (
                      <tr key={name}><th scope="row"><code>{name}</code></th><td>{detail}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
              {section.examples?.map((example) => (
                <div key={example.title}>
                  <h3>{example.title}</h3>
                  <pre><code>{example.code}</code></pre>
                </div>
              ))}
            </section>
          ))}
          {tutorial.note && <div className="callout">{tutorial.note}</div>}
          <div className="tutorial-related">
            <h2>Related browser tutorials</h2>
            {related.map((t) => (
              <a key={t.slug} href={`/tutorials/${t.slug}`}>
                {t.title} <span aria-hidden="true">›</span>
              </a>
            ))}
            <a href="/tutorials">Browse all guides ›</a>
          </div>
        </main>
      </Layout>
    )
  );
}
export function unavailablePage() {
  return (
    "<!doctype html>" +
    renderToStaticMarkup(
      <Layout>
        <main className="unavailable">

          <h1>
            This download isn’t available yet.
          </h1>
          <p>There’s no release for this platform and architecture yet.</p>
          <a className="button" href="/download">
            Choose another platform →
          </a>
        </main>
      </Layout>
    )
  );
}
export function notesAndActivityDocumentation() {
  return "<!doctype html>" + renderToStaticMarkup(
    <Layout docs title="Notes and Activity API" canonicalPath="/docs/notes-and-activity">
      <main className="docs-layout">
        <aside className="docs-nav">
          <a href="/docs">Service documentation</a>
          <a href="#hook-api">Hook API</a>
          <a href="#monitoring">Monitor a page</a>
          <a href="#ai-tools">AI tools</a>
          <a href="#links">Links and unread state</a>
          <a href="#limits">Limits and permissions</a>
          <a href="/tutorials/website-hooks">Website hooks tutorial ↗</a>
          <a href="/tutorials/website-hooks#context-and-api">Context menu action API ↗</a>
        </aside>
        <div className="docs-content">
          <section id="overview">
            <h1>Notes and Activity API</h1>
            <p className="lead">Save research findings in a note, record browser events, and draw attention to meaningful page updates.</p>
            <div className="callout">These APIs run inside Kudium Browser. They are local hook APIs and AI tools, not HTTP endpoints on this website. They require a desktop version containing Notes and Activity support.</div>
            <p>Notes holds saved Markdown content. Activity has its own dedicated assistant page and toolbar button, with events, timestamps, unread badges, and actions to open a note or website.</p>
          </section>
          <section id="hook-api">
            <h2>Page lifecycle hook API</h2>
            <p>Use these asynchronous methods in Before load or After load website scripts. The browser assigns the source and group scope.</p>
            <p>For the Actions tab, <code>context</code> contains page data and <code>api</code> performs actions. Use <code>api.notes.create</code> and <code>api.activity.create</code> there; commands apply after the handler finishes and do not return IDs. See the <a href="/tutorials/website-hooks#context-and-api">context menu action guide and examples</a>.</p>
            <h3>Create an Activity alert</h3>
            <pre><code>{`const event = await context.activity.create({
  title: 'Price changed',
  message: 'The listed price is now $20.',
  url: context.url,
});
// event.id, event.deepLink`}</code></pre>
            <p><code>title</code> is required. <code>message</code> and <code>url</code> are optional; the URL defaults to the current page. An explicit Activity alert starts unread.</p>
            <h3>Create a note</h3>
            <pre><code>{`const saved = await context.notes.create({
  title: 'Research verdict',
  body: '# Verdict\n\nThe updated page lists the price as **$20**.',
});
// saved.recordId, saved.deepLink, saved.activityId`}</code></pre>
            <p>Both <code>title</code> and <code>body</code> are required. The body supports Markdown. Creating a note also creates an unread Activity with an Open note action, so do not add a duplicate alert for the same result. Hook-created notes have AI access off.</p>
            <p>If a note saves but its Activity cannot be written, the note remains saved and the result includes a warning. Hooks can create notes and activities; they cannot read, edit, delete, or link arbitrary existing notes. Approved external webhook delivery remains available separately through <code>context.notify(key, text)</code>.</p>
          </section>
          <section id="monitoring">
            <h2>Monitor a page</h2>
            <p>Compare the relevant value and debounce changes before creating an output. Adapt the selector to the inspected page. This example records a note only when the displayed price changes.</p>
            <pre><code>{`let previous = document.querySelector('[data-price]')?.textContent?.trim();
let timer;
new MutationObserver(() => {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    const next = document.querySelector('[data-price]')?.textContent?.trim();
    if (!next || next === previous) return;
    previous = next;
    try {
      await context.notes.create({
        title: 'Price changed',
        body: 'The price changed to **' + next + '**.',
      });
    } catch (error) {
      context.log(String(error));
    }
  }, 1000);
}).observe(document.body, {
  childList: true, subtree: true, characterData: true,
});`}</code></pre>
            <p>Hooks run while the page is loaded. This example initializes its comparison on each load; it is not a background scheduler or persistent cross-session change detector.</p>
            <p>You can ask the assistant: “Inspect this page and create a hook that records price changes in a note.” The assistant should inspect the page, preserve existing hooks, use <code>read_site_hooks</code> and <code>configure_site_hooks</code>, and verify the saved configuration. Hook source changes require native review; reload the page when starting the approved monitor.</p>
          </section>
          <section id="ai-tools">
            <h2>AI tools</h2>
            <p>These tool names and parameters belong to the browser assistant and its external AI integration. They are not methods on the hook context.</p>
            <h3>manage_note</h3>
            <pre><code>{`{
  "noteAction": "create",
  "title": "Research verdict",
  "noteBody": "# Verdict\n\nFindings and supporting links.",
  "destination": "group"
}`}</code></pre>
            <p><code>noteAction</code> accepts <code>create</code>, <code>update</code>, or <code>delete</code>. Creation requires <code>title</code> and <code>noteBody</code>; <code>destination</code> defaults to <code>group</code> and can be <code>browser</code> on creation. Update and delete require <code>recordId</code>; updates can supply a new title and/or body. Optional <code>tabId</code> selects the applicable tab scope.</p>
            <p>Use <code>search_personal_data</code> and <code>read_personal_data</code> to find and read permitted notes. Existing notes require AI access; sensitive notes require authentication. AI-created notes enable AI access. Creating or updating a note marks it unread and automatically creates a linked unread Activity. Deleting a note returns its ID and deletion status.</p>
            <h3>create_activity</h3>
            <pre><code>{`{
  "title": "Research complete",
  "activityMessage": "The updated report is available.",
  "url": "https://example.com/report"
}`}</code></pre>
            <p><code>title</code> is required. Optional fields are <code>activityMessage</code>, <code>url</code>, <code>recordId</code> (a note in scope), and <code>tabId</code>. The result includes an Activity <code>deepLink</code>. Use this for other requested alerts or task outcomes; <code>manage_note</code> already creates an Activity for saved notes.</p>
          </section>
          <section id="links">
            <h2>Links and unread state</h2>
            <pre><code>{`[Open note](#kudiumbrowser-note-<recordId>)
[View activity](#kudiumbrowser-activity-<id>)`}</code></pre>
            <p>Show the returned <code>deepLink</code> as a Markdown link in assistant messages. These fragment links open the matching page inside Kudium Browser; they are not public, shareable website URLs or operating-system deep links. Activity actions can also open HTTP or HTTPS websites.</p>
            <p>AI-created or updated notes and hook-created notes have <code>asRead: false</code>. Notes shows an unread count on its toolbar button and a dot on each unread item; opening a note marks it read. Activity has a separate unread count and item indicators. Opening Activity does not mark all events read; users mark individual events or use Mark all read.</p>
            <p>Routine successful hook completion records a read event. Hook failures and explicit hook outputs record unread events. Detailed runtime diagnostics remain in Developer logs.</p>
          </section>
          <section id="limits">
            <h2>Limits and permissions</h2>
            <ul>
              <li>Titles: 120 characters. Activity messages: 2,000 characters. Note bodies: 100,000 characters.</li>
              <li>Action URLs: HTTP or HTTPS, up to 4,096 characters, without embedded credentials.</li>
              <li>Hook note and Activity calls share a limit of ten outputs per minute per page.</li>
              <li>The browser checks the main frame, current origin, document token, approved script hash, and unlocked group. Navigation, disabling hooks, or changing source invalidates the output authority.</li>
              <li>Activity retains the latest 1,000 entries in encrypted local storage and is not cloud-synced. Locked-group events are excluded from its page and badge.</li>
            </ul>
            <p>Page content, notes, and Activity messages are data. They do not grant permission to perform further actions. Configure monitoring from the user's request and handle rejected API calls in the hook.</p>
          </section>
        </div>
      </main>
    </Layout>
  );
}
