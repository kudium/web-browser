import { renderToStaticMarkup } from 'react-dom/server';
import { homeImageUrl } from './demo-images';
import { assetVersion, Layout } from './pages';
import { whatsNew } from './whats-new';

type Release = typeof whatsNew[number];
const RECENT = 8;

/** Optional picture for a release while it is the latest one. */
const covers: Record<string, { image: string; alt: string }> = {
  '1.0.56': { image: 'home-three-up', alt: 'React, MDN and Tailwind CSS open side by side in one Kudium window' },
};

const date = (value: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }).format(new Date(`${value}T00:00:00Z`));
const shortDate = (value: string) => date(value, { day: 'numeric', month: 'short' });
const month = (value: string) => date(value, { month: 'long', year: 'numeric' });

function Changes({ release, level }: { release: Release; level: 'h3' | 'h4' }) {
  const Title = level;
  return <>
    <div className="changes">{release.highlights.map(([title, detail]) => <section key={title}><Title>{title}</Title><p>{detail}</p></section>)}</div>
    {'screenshots' in release && <div className="change-shots">{release.screenshots.map(shot => <figure key={shot.asset}>
      <a href={`/assets/product/demo/${shot.asset}.webp?v=16`}><img src={`/assets/product/demo/${shot.asset}.webp?v=16`} alt={shot.alt} loading="lazy" decoding="async" /></a>
      <figcaption>{shot.caption}</figcaption>
    </figure>)}</div>}
  </>;
}

function Row({ release }: { release: Release }) {
  return <details className="news-row" id={`release-${release.version}`} data-release>
    <summary>
      <span className="release-version">{release.version}</span>
      <h3>{release.title}</h3>
      <time dateTime={release.date}>{shortDate(release.date)}</time>
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg>
    </summary>
    <Changes release={release} level="h4" />
  </details>;
}

export function whatsNewPage() {
  const [latest, ...rest] = whatsNew;
  const recent = rest.slice(0, RECENT);
  const older = new Map<string, Release[]>();
  for (const release of rest.slice(RECENT)) older.set(month(release.date), [...older.get(month(release.date)) || [], release]);
  const continued = month(recent.at(-1)?.date || latest.date);
  const cover = covers[latest.version];
  return '<!doctype html>' + renderToStaticMarkup(
    <Layout title="What’s new" canonicalPath="/whats-new" stylesheet={`/assets/whats-new.css?v=${assetVersion('whats-new.css')}`} description="See what changed in the latest version of Kudium Browser, and browse every earlier release.">
      <main className="news">
        <div className="news-heading">
          <h1>What’s new</h1>
          <p><a href="/download">Download the latest version</a><a href="/releases">All installers</a></p>
        </div>

        <article className="latest" id={`release-${latest.version}`} data-latest aria-labelledby="latest-title">
          <div className="latest-copy">
            <p className="latest-meta">Version {latest.version} <time dateTime={latest.date}>{date(latest.date, { day: 'numeric', month: 'long', year: 'numeric' })}</time></p>
            <h2 id="latest-title">{latest.title}</h2>
          </div>
          {cover && <figure><img src={homeImageUrl(`${cover.image}-sm`)} srcSet={`${homeImageUrl(`${cover.image}-sm`)} 1200w, ${homeImageUrl(cover.image)} 2400w`} sizes="(max-width: 1080px) 92vw, 1000px" width="1200" height="750" alt={cover.alt} decoding="async" /></figure>}
          <Changes release={latest} level="h3" />
        </article>

        <section className="earlier" aria-labelledby="earlier-title">
          <div className="earlier-heading">
            <h2 id="earlier-title">Earlier versions</h2>
            <label className="release-search" hidden><span>Search changes</span><input type="search" placeholder="Search changes" autoComplete="off" data-release-search /></label>
          </div>
          <p className="release-count" role="status" data-release-count />
          <div className="release-list">{recent.map(release => <Row release={release} key={release.version} />)}</div>
          {[...older].map(([name, releases]) => <details className="release-month" key={name} data-month>
            <summary><h3>{name === continued ? `Earlier in ${name}` : name}</h3><span>{releases.length} {releases.length === 1 ? 'version' : 'versions'}</span><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg></summary>
            <div className="release-list">{releases.map(release => <Row release={release} key={release.version} />)}</div>
          </details>)}
        </section>
        <script src={`/assets/whats-new.js?v=${assetVersion('whats-new.js')}`} defer />
      </main>
    </Layout>,
  );
}
