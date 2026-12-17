import { HookSource } from "./components/hook-source";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileUp,
  FishingHook as HookIcon,
  GitBranch,
  Globe,
  Heart,
  ImagePlus,
  Link as LinkIcon,
  Plus,
  Search,
  X,
} from "lucide-react";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  Button,
  Field,
  FormGroup,
  Input,
  PageHeading,
  Segmented,
  Select,
  Textarea,
} from "./components/web-ui";
import {
  actionContexts,
  actionTemplates,
  type HookAction,
} from "../../../packages/hooks/actions";
import { renderToStaticMarkup } from "react-dom/server";
import { Layout } from "./pages";
import {
  hookLicenses,
  type HookPackage,
} from "../../../packages/hooks/package";
import type { MarketplaceStore, HookQuery, HookCardItem, RelatedHooks } from "./hook-marketplace";
type ListingPage = Awaited<ReturnType<MarketplaceStore["list"]>>;
type Detail = Awaited<ReturnType<MarketplaceStore["detail"]>>;
const hookStylesheetVersion = createHash("sha256")
  .update(readFileSync(new URL("../public/hooks.css", import.meta.url)))
  .digest("hex")
  .slice(0, 12);
const hookScriptVersion = createHash("sha256")
  .update(readFileSync(new URL("../public/hooks.js", import.meta.url)))
  .digest("hex")
  .slice(0, 12);
const render = (
  content: React.ReactNode,
  title: string,
  path: string,
  privatePage = false,
  editorNonce?: string,
) =>
  "<!doctype html>" +
  renderToStaticMarkup(
    <Layout
      title={title}
      canonicalPath={path}
      privatePage={privatePage}
      stylesheet={`/assets/hooks.css?v=${hookStylesheetVersion}`}
    >
      {content}
      <template data-hook-button-template>
        <Button type="button" size="1" />
      </template>
      <template data-hook-textarea-template>
        <Textarea />
      </template>
      <script src={`/assets/hooks.js?v=${hookScriptVersion}`} defer />
      {editorNonce !== undefined && (
        <script
          src="/assets/hook-editor.js"
          type="module"
          nonce={editorNonce}
          data-hook-editor-script
        />
      )}
    </Layout>,
  );
type HookScope = Pick<HookPackage, "applicability" | "sites">;
const stageNames = { before: "Before the page loads", after: "After the page loads", css: "Styles" } as const;
const statusNames: Record<string, string> = { approved: "Published", pending: "In review", rejected: "Not approved" };
const authorDisplayName = (name: string) =>
  name.replace(
    /(^|\s)(\p{L})/gu,
    (_, space: string, letter: string) =>
      space + letter.toLocaleUpperCase("en"),
  );
const authorLink = (username: string) =>
  `/hooks?q=${encodeURIComponent("@" + username)}`;
/** The website's own icon, or the hook mark when it works anywhere. */
function HookMark({ scope, size }: { scope: HookScope; size: number }) {
  if (scope.applicability === "general" || !scope.sites[0])
    return <HookIcon size={size} strokeWidth={1.5} aria-hidden="true" />;
  const host = scope.sites[0].host;
  return (
    <>
      <img
        data-hook-site-icon
        src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
      />
      <span aria-hidden="true">{host.slice(0, 1).toUpperCase()}</span>
    </>
  );
}
function ActionFields({ action }: { action?: HookAction }) {
  return (
    <details data-hook-action className="hook-action" open={!action}>
      <summary>
        <ChevronRight size={16} aria-hidden="true" />
        <span data-action-title>{action?.name || "New action"}</span>
      </summary>
      <div className="hook-action-fields">
        <Field label="Menu name">
          <Input
            data-action-name
            defaultValue={action?.name || "New action"}
            maxLength={120}
            required
          />
        </Field>
        <fieldset className="hook-action-contexts">
          <legend>Show when right-clicking</legend>
          {actionContexts.map((c) => (
            <label key={c}>
              <Input
                type="checkbox"
                data-action-context
                value={c}
                defaultChecked={
                  action ? action.contexts.includes(c) : c === "page"
                }
              />
              {c}
            </label>
          ))}
        </fieldset>
        <div className="ui-field">
          <span className="ui-field-label">Code</span>
          <Textarea
            aria-label="Action code"
            data-code-editor="action"
            data-action-source
            defaultValue={action?.source || "api.showResult(context.title);"}
            rows={8}
            maxLength={20000}
            spellCheck={false}
          />
        </div>
        <Input type="hidden" data-action-id defaultValue={action?.id || ""} />
        <Button type="button" size="2" color="red" data-remove-action>
          Remove action
        </Button>
      </div>
    </details>
  );
}
function Card({
  item,
  mine = false,
  admin = false,
  heading: Heading = "h2",
}: {
  admin?: boolean;
  item: HookCardItem;
  mine?: boolean;
  heading?: "h2" | "h3";
}) {
  const { hook, author, package: scope } = item;
  return (
    <article className="hook-card">
      <div className="hook-tile">
        {hook.images?.[0] ? (
          <img
            src={`/hook-images/${hook.images[0]}/thumb.webp`}
            alt=""
            loading="lazy"
          />
        ) : (
          <span className="hook-tile-mark">
            <HookMark scope={scope} size={32} />
          </span>
        )}
      </div>
      <Heading>
        <a className="hook-card-title" href={`/hooks/${hook.id}`}>
          {hook.name}
        </a>
      </Heading>
      <p>{hook.description}</p>
      <div className="hook-card-meta">
        {mine ? (
          <>
            <span className="hook-status" data-status={hook.status}>
              {statusNames[hook.status] || hook.status}
            </span>
            <a href={admin ? `/hooks/${hook.id}` : `/hooks/${hook.id}/edit`}>
              {admin ? "Review" : "Edit"}
            </a>
          </>
        ) : (
          <>
            <a href={authorLink(author.username)}>@{author.username}</a>
            {scope.applicability === "site" && (
              <span className="hook-card-site">
                {scope.sites.map((s) => s.host).join(", ")}
              </span>
            )}
          </>
        )}
        {hook.likes > 0 && (
          <span className="hook-likes" aria-label={`${hook.likes} ${hook.likes === 1 ? "like" : "likes"}`}>
            <Heart size={13} aria-hidden="true" />
            {hook.likes}
          </span>
        )}
      </div>
      {mine && hook.statusReason && (
        <p className="hook-card-reason">{hook.statusReason}</p>
      )}
    </article>
  );
}
export function hookIndexPage(
  page: ListingPage,
  query: HookQuery,
  mine = false,
  admin = false,
) {
  const path = admin ? "/hooks/admin" : mine ? "/account/hooks" : "/hooks";
  const sort = query.sort || "newest";
  const filtered = !!query.q || !!query.site || query.kind !== "all";
  // Defaults stay out of the address so shared links are short.
  const link = (change: Partial<HookQuery> & { cursor?: string }) => {
    const next = { ...query, sort, ...change };
    const params = new URLSearchParams();
    if (next.q) params.set("q", next.q);
    if (next.kind !== "all") params.set("kind", next.kind);
    if (next.site) params.set("site", next.site);
    if (next.sort !== "newest") params.set("sort", next.sort);
    if (next.cursor) params.set("cursor", next.cursor);
    return params.size ? `${path}?${params}` : path;
  };
  return render(
    <main className="hooks-page hooks-browse" data-hook-marketplace>
      <PageHeading
        title={admin ? "Moderation" : mine ? "Your hooks" : "Hooks"}
        description={
          admin
            ? "Review submissions and reports."
            : mine
              ? "Everything you’ve published."
              : "Small add-ons that change how websites look and work."
        }
      >
        <Button asChild primary>
          <a href="/hooks/new">
            <Plus size={16} aria-hidden="true" />
            New hook
          </a>
        </Button>
      </PageHeading>
      <div className="hook-toolbar">
        <Segmented
          label="Hooks"
          items={[
            { href: "/hooks", label: "Explore", active: !mine && !admin },
            { href: "/account/hooks", label: "Your hooks", active: mine && !admin },
            ...(admin
              ? [{ href: "/hooks/admin", label: "Moderation", active: true }]
              : []),
          ]}
        />
        <form
          id="hook-search-form"
          className="hook-search"
          role="search"
          method="get"
          action={path}
        >
          {sort !== "newest" && <Input type="hidden" name="sort" defaultValue={sort} />}
          {query.kind !== "all" && <Input type="hidden" name="kind" defaultValue={query.kind} />}
          <button type="submit" aria-label="Search">
            <Search size={17} strokeWidth={2} aria-hidden="true" />
          </button>
          <input
            name="q"
            type="search"
            aria-label={mine ? "Search your hooks" : "Search hooks or @username"}
            placeholder={mine ? "Search your hooks" : "Search hooks or @username"}
            defaultValue={query.q}
            maxLength={120}
            enterKeyHint="search"
          />
        </form>
      </div>
      <div className="hook-filters">
        <nav className="hook-chips" aria-label="Filter hooks">
          {(
            [
              ["all", "All"],
              ["general", "Any website"],
              ["site", "Specific websites"],
            ] as const
          ).map(([kind, label]) => (
            <a
              key={kind}
              className="hook-chip"
              href={link({ kind, site: kind === "site" ? query.site : "" })}
              aria-current={query.kind === kind ? "true" : undefined}
            >
              {label}
            </a>
          ))}
        </nav>
        {query.site ? (
          <a
            className="hook-chip"
            href={link({ site: "" })}
            aria-current="true"
            aria-label={`Stop filtering by ${query.site}`}
          >
            {query.site}
            <X size={14} aria-hidden="true" />
          </a>
        ) : query.kind === "site" && (
          <details className="hook-popover" data-hook-popover>
            <summary className="hook-chip">
              Choose website
              <ChevronDown size={14} aria-hidden="true" />
            </summary>
            <div className="hook-popover-panel">
              <Field label="Website">
                <Input
                  name="site"
                  form="hook-search-form"
                  placeholder="github.com"
                  maxLength={253}
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </Field>
              <Button type="submit" size="2" form="hook-search-form">
                Show hooks
              </Button>
            </div>
          </details>
        )}
        <nav className="hook-sort" aria-label="Sort hooks">
          {(
            [
              ["newest", "Recent", "Most recently updated"],
              ["trending", "Popular", "Most liked, with recently updated first for ties"],
            ] as const
          ).map(([value, label, title]) => (
            <a
              key={value}
              href={link({ sort: value })}
              title={title}
              aria-current={sort === value ? "true" : undefined}
            >
              {label}
            </a>
          ))}
        </nav>
      </div>
      {query.q && (
        <p className="hook-search-context">
          Results for “{query.q}” <a href={link({ q: "" })}>Clear</a>
        </p>
      )}
      <div className="hook-grid">
        {page.items.map((item) => (
          <Card
            key={item.hook.id}
            item={item}
            mine={mine || admin}
            admin={admin}
          />
        ))}
      </div>
      {!page.items.length && (
        <div className="hook-empty">
          <HookIcon size={36} strokeWidth={1.25} aria-hidden="true" />
          <h2>
            {filtered
              ? "No matching hooks"
              : admin
                ? "Nothing to review"
                : "No hooks yet"}
          </h2>
          <p>
            {filtered
              ? "Try another word or clear the filters."
              : admin
                ? "New submissions appear here."
                : "Share a script or style you’ve made for Kudium."}
          </p>
          {filtered && (
            <Button asChild>
              <a href={path}>Clear filters</a>
            </Button>
          )}
        </div>
      )}
      {page.nextCursor && (
        <Button asChild className="hook-more">
          <a data-hook-more href={link({ cursor: page.nextCursor })}>
            Show more
          </a>
        </Button>
      )}
    </main>,
    admin ? "Hook moderation" : mine ? "Your hooks" : "Hooks",
    path,
    mine || admin,
  );
}
export function hookDetailPage(detail: Detail, viewer?: string, admin = false, related?: RelatedHooks) {
  const { hook, package: pkg } = detail;
  const packageURL = `/v1/hooks/${hook.id}/versions/${hook.version}/package`;
  const source = [
    ...(pkg.actions || []).map((action) => ({
      key: action.id,
      title: action.name,
      note: `Right-click menu · ${action.contexts.join(", ")}`,
      code: action.source,
      css: false,
    })),
    ...(["before", "after", "css"] as const)
      .filter((stage) => pkg.lifecycle[stage]?.trim())
      .map((stage) => ({
        key: stage,
        title: stageNames[stage],
        note: stage === "css" ? "CSS" : "JavaScript",
        code: pkg.lifecycle[stage],
        css: stage === "css",
      })),
  ];
  return render(
    <main
      className="hooks-page hook-detail"
      data-hook-id={hook.id}
      data-viewer={viewer || ""}
      data-liked={String(detail.liked)}
      data-admin={String(admin)}
    >
      <a className="hook-back" href="/hooks">
        <ChevronLeft size={16} aria-hidden="true" />
        Hooks
      </a>
      <div className="hook-hero">
        <span className="hook-hero-mark">
          <HookMark scope={pkg} size={36} />
        </span>
        <div className="hook-hero-title">
          <h1>{hook.name}</h1>
          <div className="hook-hero-meta">
            <a href={authorLink(detail.author.username)}>
              {authorDisplayName(detail.author.name)}
            </a>
            <span>
              {pkg.applicability === "general"
                ? "Works on any website"
                : pkg.sites.map((site) => site.host).join(", ")}
            </span>
          </div>
        </div>
        <div className="hook-hero-actions">
          <Button
            type="button"
            className="hook-like"
            aria-label="Like this hook"
            data-hook-like
            aria-pressed={detail.liked}
          >
            <Heart size={16} aria-hidden="true" /> <span data-like-count>{hook.likes}</span>
          </Button>
          <Button type="button" data-copy-package={packageURL}>
            <LinkIcon size={16} aria-hidden="true" />
            Copy link
          </Button>
          <Button asChild primary>
            <a data-hook-install href={packageURL}>
              Open in Kudium
            </a>
          </Button>
        </div>
      </div>
      <p className="hook-feedback" role="status" data-hook-feedback />
      {hook.status !== "approved" && (
        <p className="hook-notice">
          <strong>{statusNames[hook.status] || hook.status}</strong>
          {hook.statusReason && ` · ${hook.statusReason}`}
        </p>
      )}
      {!!hook.images?.length && (
        <section className="hook-gallery" aria-label="Hook screenshots">
          {hook.images.map((key, index) => (
            <a
              key={key}
              href={`/hook-images/${key}/main.webp`}
              target="_blank"
              rel="noopener"
              data-hook-screenshot
              aria-label={`View ${hook.name} screenshot ${index + 1}`}
            >
              <img
                src={`/hook-images/${key}/main.webp`}
                alt={`${hook.name} screenshot ${index + 1}`}
                loading={index ? "lazy" : "eager"}
              />
            </a>
          ))}
          <dialog className="hook-image-viewer" aria-label={`${hook.name} screenshots`} data-hook-image-viewer>
            <div className="hook-image-viewer-toolbar">
              <span data-image-caption aria-live="polite" />
              <button type="button" data-image-close aria-label="Close image viewer" autoFocus>×</button>
            </div>
            <div className="hook-image-viewer-stage">
              <button type="button" data-image-previous aria-label="Previous screenshot">‹</button>
              <img data-image-full alt="" />
              <p data-image-error role="status" hidden>Unable to load this screenshot.</p>
              <button type="button" data-image-next aria-label="Next screenshot">›</button>
            </div>
          </dialog>
        </section>
      )}
      <div className="hook-detail-layout">
        <div className="hook-detail-content">
          <section>
            <h2>About</h2>
            <p className="hook-description">{hook.description}</p>
          </section>
          <section>
            <h2>Code</h2>
            <p>Look through it before you install. A hook only runs where you turn it on.</p>
            <div className="hook-disclosures">
              {source.map((item) => (
                <details key={item.key}>
                  <summary>
                    <ChevronRight size={16} aria-hidden="true" />
                    {item.title}
                    <span>{item.note}</span>
                  </summary>
                  <HookSource
                    source={item.code}
                    language={item.css ? "css" : "javascript"}
                  />
                </details>
              ))}
            </div>
          </section>
          <section className="hook-discussion">
            <h2>Discussion</h2>
            {viewer ? (
              <form data-hook-comment>
                <Textarea
                  aria-label="Share feedback or ask a question"
                  placeholder="Share feedback or ask a question"
                  name="body"
                  maxLength={2000}
                  required
                  rows={3}
                />
                <Button size="2">Post</Button>
              </form>
            ) : (
              <p>
                <a
                  href={`/sign-in?next=${encodeURIComponent(
                    `/hooks/${hook.id}`,
                  )}`}
                >
                  Sign in
                </a>{" "}
                to like this hook or join the discussion.
              </p>
            )}
            <div data-hook-comments />
            <Button type="button" className="hook-more" data-comment-more hidden>
              Show more
            </Button>
          </section>
        </div>
        <aside className="hook-detail-sidebar">
          <h2>Information</h2>
          <dl>
            <div>
              <dt>Works on</dt>
              <dd>
                {pkg.applicability === "general"
                  ? "Any website you choose"
                  : pkg.sites
                      .map(
                        (s) =>
                          `${s.host}${s.includeSubdomains ? " + subdomains" : ""}`,
                      )
                      .join(", ")}
              </dd>
            </div>
            {pkg.path !== "/*" && (
              <div>
                <dt>Pages</dt>
                <dd><code>{pkg.path}</code></dd>
              </div>
            )}
            {pkg.testUrl && (
              <div>
                <dt>Try it on</dt>
                <dd>
                  <a href={pkg.testUrl} target="_blank" rel="noreferrer">
                    {pkg.testUrl.replace(/^https?:\/\/(www\.)?|\/$/g, "")}
                  </a>
                </dd>
              </div>
            )}
            <div>
              <dt>Requires</dt>
              <dd>Kudium {pkg.minimumBrowserVersion} or later</dd>
            </div>
            <div>
              <dt>License</dt>
              <dd>{pkg.license}</dd>
            </div>
          </dl>
          <h2>Versions</h2>
          <ul className="hook-versions">
            {detail.versions.map((v) => (
              <li key={v.version}>
                {v.status === "approved" ? (
                  <a href={`/v1/hooks/${hook.id}/versions/${v.version}/package`}>
                    Version {v.version}
                  </a>
                ) : (
                  <span>
                    Version {v.version} · {statusNames[v.status] || v.status}
                  </span>
                )}
                <time dateTime={new Date(v.createdAt).toISOString()}>
                  {new Date(v.createdAt).toLocaleDateString("en", {
                    year: "numeric",
                    month: "short",
                    day: "numeric",
                  })}
                </time>
              </li>
            ))}
          </ul>
          {viewer && (
            <div className="hook-management">
              {hook.authorId === viewer && (
                <Button asChild size="2">
                  <a href={`/hooks/${hook.id}/edit`}>Edit hook</a>
                </Button>
              )}
              <Button type="button" size="2" data-report-hook>
                Report
              </Button>
            </div>
          )}
          {admin && (
            <form data-hook-moderate>
              <h2>Moderation</h2>
              <Field label="Status">
                <Select name="status" defaultValue={hook.status}>
                  {Object.entries(statusNames).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Reason">
                <Textarea name="reason" maxLength={2000} />
              </Field>
              <Button size="2">Save decision</Button>
            </form>
          )}
        </aside>
      </div>
      {related && (
        <div className="hook-related">
          {!!related.author.length && (
            <section aria-labelledby="hook-author-heading">
              <div className="hook-related-heading">
                <h2 id="hook-author-heading">More from @{detail.author.username}</h2>
                <a href={authorLink(detail.author.username)}>
                  See all
                  <ChevronRight size={15} aria-hidden="true" />
                </a>
              </div>
              <div className="hook-grid">
                {related.author.map((item) => <Card key={item.hook.id} item={item} heading="h3" />)}
              </div>
            </section>
          )}
          {!!related.similar.length && (
            <section aria-labelledby="hook-similar-heading">
              <div className="hook-related-heading">
                <h2 id="hook-similar-heading">Similar hooks</h2>
              </div>
              <div className="hook-grid">
                {related.similar.map((item) => <Card key={item.hook.id} item={item} heading="h3" />)}
              </div>
            </section>
          )}
        </div>
      )}
    </main>,
    hook.name,
    `/hooks/${hook.id}`,
    hook.status !== "approved",
  );
}
export function hookPublishPage(
  detail?: Detail,
  editorNonce = "",
  username = detail?.author?.username || "",
) {
  const pkg = detail?.package;
  return render(
    <main className="hooks-page hook-publish">
      <a className="hook-back" href="/account/hooks">
        <ChevronLeft size={16} aria-hidden="true" />
        Your hooks
      </a>
      <PageHeading
        title={detail ? "Update hook" : "New hook"}
        description={
          detail
            ? "People who installed it can review your changes before updating."
            : "Describe it, add the code, then share it with everyone."
        }
      >
        <label className="rt-reset rt-BaseButton rt-Button rt-r-size-2 rt-variant-soft hook-import" data-accent-color="gray" data-radius="full">
          <FileUp size={15} aria-hidden="true" />
          Import file
          <Input
            type="file"
            accept="application/json,.json"
            data-import-hook
            className="visually-hidden"
            form="hook-publish-form"
          />
        </label>
        <Button asChild size="2">
          <a href="/hooks/repository">
            <GitBranch size={15} aria-hidden="true" />
            From GitHub
          </a>
        </Button>
      </PageHeading>
      <form
        id="hook-publish-form"
        data-hook-publish
        data-images={JSON.stringify(detail?.hook.images || [])}
        data-id={detail?.hook.id || ""}
        data-version={detail?.hook.version || ""}
      >
        <div className="hook-form">
          <FormGroup title="About">
            <Field label="Name">
              <Input
                name="name"
                defaultValue={pkg?.name}
                maxLength={120}
                required
                placeholder="Quiet reading"
              />
            </Field>
            <Field label="Description">
              <Textarea
                name="description"
                defaultValue={pkg?.description}
                maxLength={4000}
                required
                rows={3}
                placeholder="What does it change, and when is it useful?"
              />
            </Field>
          </FormGroup>
          <FormGroup title="Where it runs">
            <div className="hook-choices">
              {(
                [
                  ["site", "Specific websites", "Made for sites you name.", LinkIcon],
                  ["general", "Any website", "People choose where to use it.", Globe],
                ] as const
              ).map(([value, title, note, Icon]) => (
                <label key={value} className="hook-choice">
                  <Input
                    type="radio"
                    name="applicability"
                    value={value}
                    defaultChecked={(pkg?.applicability || "site") === value}
                  />
                  <Icon size={20} strokeWidth={1.6} aria-hidden="true" />
                  <span>
                    <strong>{title}</strong>
                    <small>{note}</small>
                  </span>
                </label>
              ))}
            </div>
            <Field
              label="Websites"
              hint={<>Separate with commas. Start with <code>*.</code> to include subdomains.</>}
            >
              <Input
                name="sites"
                defaultValue={pkg?.sites
                  .map((s) => (s.includeSubdomains ? "*." : "") + s.host)
                  .join(", ")}
                placeholder="github.com, *.example.com"
                autoCapitalize="none"
                spellCheck={false}
              />
            </Field>
            <details className="hook-more-options">
              <summary>
                <ChevronRight size={16} aria-hidden="true" />
                More options
              </summary>
              <div>
                <Field
                  label="Pages"
                  hint={<><code>/*</code> means every page. <code>/articles/*</code> means only articles.</>}
                >
                  <Input
                    name="path"
                    defaultValue={pkg?.path || "/*"}
                    required
                    maxLength={500}
                    spellCheck={false}
                  />
                </Field>
                <div className="hook-form-grid">
                  <Field label="Page to try it on">
                    <Input
                      type="url"
                      name="testUrl"
                      defaultValue={pkg?.testUrl || ""}
                      maxLength={4096}
                      placeholder="https://example.com"
                    />
                  </Field>
                  <Field label="Oldest Kudium version">
                    <Input
                      name="minimumBrowserVersion"
                      defaultValue={pkg?.minimumBrowserVersion || "1.0.0"}
                      required
                    />
                  </Field>
                </div>
              </div>
            </details>
          </FormGroup>
          <FormGroup title="Code" className="hook-code-fields" data-code-stages>
            {(["before", "after", "css"] as const).map((phase) => (
              <details
                key={phase}
                className="hook-source-stage"
                open={!!pkg?.lifecycle[phase]?.trim() || phase === "after"}
              >
                <summary>{stageNames[phase]}</summary>
                <label className="hook-source-label">
                  <span className="visually-hidden">{stageNames[phase]} code</span>
                  <Textarea
                    name={phase}
                    data-code-editor={phase === "css" ? "css" : "lifecycle"}
                    defaultValue={pkg?.lifecycle[phase]}
                    rows={9}
                    maxLength={20000}
                    spellCheck={false}
                  />
                </label>
              </details>
            ))}
          </FormGroup>
          <FormGroup
            title="Right-click actions"
            description="Optional. Add commands people can run from the right-click menu."
            data-hook-actions
            data-action-templates={JSON.stringify(actionTemplates)}
          >
            <div data-action-list>
              {pkg?.actions?.map((action) => (
                <ActionFields key={action.id} action={action} />
              ))}
            </div>
            <template data-action-template>
              <ActionFields />
            </template>
            <div className="hook-action-toolbar">
              <Select data-action-example aria-label="Start with">
                <option value="custom">Blank action</option>
                {actionTemplates.map((a, i) => (
                  <option key={a.name} value={i}>
                    {a.name}
                  </option>
                ))}
              </Select>
              <Button type="button" data-add-action>
                <Plus size={16} aria-hidden="true" />
                Add
              </Button>
            </div>
          </FormGroup>
          <FormGroup
            title="Screenshots"
            description="The first one is shown in the marketplace."
          >
            <div data-image-previews className="hook-image-previews"></div>
            <label className="hook-dropzone">
              <ImagePlus size={24} strokeWidth={1.5} aria-hidden="true" />
              <strong>Choose or drop images</strong>
              <small>Up to 3. PNG, JPG or WebP, 5 MB each.</small>
              <Input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                multiple
                data-hook-images
                aria-label="Add screenshots"
              />
            </label>
            <p data-image-feedback role="status" aria-live="polite"></p>
          </FormGroup>
          <FormGroup title="Publisher">
            <div className="hook-form-grid">
              <Field label="Username" hint="Shown publicly on every hook you publish.">
                <Input
                  name="username"
                  defaultValue={username.startsWith("publisher-") ? "" : username}
                  minLength={3}
                  maxLength={30}
                  pattern="[A-Za-z][A-Za-z0-9_]{2,29}"
                  title="3–30 letters, numbers or underscores, starting with a letter."
                  required
                  placeholder="atlas_studio"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </Field>
              <Field label="License">
                <Select name="license" defaultValue={pkg?.license || "MIT"}>
                  {hookLicenses.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </Select>
              </Field>
            </div>
            <label className="hook-license-confirm">
              <Input type="checkbox" required />
              <span>I have the right to share this code under this license.</span>
            </label>
          </FormGroup>
        </div>
        <aside className="hook-publish-aside">
          <div className="hook-preview" aria-hidden="true">
            <div className="hook-card" data-hook-preview>
              <div className="hook-tile">
                <img
                  data-preview-image
                  alt=""
                  hidden={!detail?.hook.images?.[0]}
                  src={detail?.hook.images?.[0] ? `/hook-images/${detail.hook.images[0]}/thumb.webp` : undefined}
                />
                <span className="hook-tile-mark" data-preview-mark hidden={!!detail?.hook.images?.[0]}>
                  <HookIcon size={32} strokeWidth={1.5} />
                </span>
              </div>
              <h3 data-preview-name>{pkg?.name || "Your hook"}</h3>
              <p data-preview-description>
                {pkg?.description || "Its description appears here."}
              </p>
            </div>
          </div>
          <div className="hook-publish-actions">
            <Button primary type="submit">
              {detail ? "Publish update" : "Publish hook"}
            </Button>
            <p data-hook-feedback role="status" />
          </div>
        </aside>
      </form>
    </main>,
    detail ? "Update hook" : "New hook",
    "/hooks/new",
    true,
    editorNonce,
  );
}

export function hookRepositoryPage() {
  return render(
    <main className="hooks-page hook-publish hook-repository">
      <a className="hook-back" href="/hooks/new">
        <ChevronLeft size={16} aria-hidden="true" />
        New hook
      </a>
      <PageHeading
        title="Publish from GitHub"
        description="See what changed in the repository, then publish it."
      />
      <form data-hook-repository>
        <section className="ui-group hook-repository-source" aria-label="Repository source">
          <div>
            <a href="https://github.com/kudium/web-browser-hooks" target="_blank" rel="noreferrer">
              kudium/web-browser-hooks
              <ArrowUpRight size={15} aria-hidden="true" />
            </a>
            <p>Latest version on main. Only hooks you own are published.</p>
          </div>
          <Button type="submit" primary data-repository-preview>Check for updates</Button>
          <details className="hook-more-options">
            <summary>
              <ChevronRight size={16} aria-hidden="true" />
              Use a specific version
            </summary>
            <div>
              <Field label="Commit SHA" hint="Leave blank to use the latest version.">
                <Input name="commit" pattern="[a-f0-9]{40}" title="40 characters, using 0–9 and a–f." maxLength={40} placeholder="40 characters" autoComplete="off" spellCheck={false} />
              </Field>
            </div>
          </details>
        </section>
        <section className="ui-group hook-repository-review" aria-label="Review changes" aria-busy="false">
          <div className="hook-repository-review-heading"><h2>Changes</h2><span data-repository-version /></div>
          <p data-hook-feedback role="status" aria-live="polite">Nothing is published until you confirm.</p>
          <div className="hook-repository-counts" data-repository-counts hidden />
          <ul data-repository-changes className="hook-repository-changes" />
          <details data-repository-unchanged hidden><summary>Unchanged hooks</summary><ul data-repository-unchanged-list className="hook-repository-changes" /></details>
          <div className="hook-repository-confirm" hidden data-repository-confirm>
            <p>Links, screenshots and version history are kept.</p>
            <Button type="button" primary data-repository-sync disabled>Publish changes</Button>
          </div>
        </section>
      </form>
    </main>,
    "Publish from GitHub",
    "/hooks/repository",
    true,
  );
}
