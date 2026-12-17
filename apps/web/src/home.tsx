import { renderToStaticMarkup } from 'react-dom/server';
import { homeImageUrl, type HomeWindow } from './demo-images';
import { assetVersion, githubUrl, Layout } from './pages';

const homeStylesheet = `/assets/home.css?v=${assetVersion('home.css')}`;
const homeScript = `/assets/home.js?v=${assetVersion('home.js')}`;

const wide = '(max-width: 1250px) 94vw, 1180px';
const half = '(max-width: 800px) 90vw, 540px';

/** The whole browser window, never cropped. Phones get a button that opens it larger. */
function Window({ name, alt, sizes = wide, eager = false }: { name: HomeWindow; alt: string; sizes?: string; eager?: boolean }) {
  return <>
    <img
      src={homeImageUrl(`${name}-sm`)} srcSet={`${homeImageUrl(`${name}-sm`)} 1200w, ${homeImageUrl(name)} 2400w`} sizes={sizes}
      width="1200" height="750" alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" {...(eager ? { fetchPriority: 'high' as const } : {})}
    />
    <button type="button" className="home-enlarge" data-enlarge={homeImageUrl(name)} aria-label="Enlarge picture">
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8.5 1.5h4v4M12.5 1.5 8 6M5.5 12.5h-4v-4M1.5 12.5 6 8" /></svg>
    </button>
  </>;
}

const steps: { image: HomeWindow; title: string; text: string; alt: string }[] = [
  { image: 'home-trip-1', title: 'Open a page.', text: 'Tabs stay in groups.', alt: 'Wikivoyage’s Kyoto guide open in Kudium, with a Kyoto trip group in the sidebar' },
  { image: 'home-trip-2', title: 'Add a map.', text: 'Up to six sites fit.', alt: 'Wikivoyage’s Kyoto guide beside Google Maps in one Kudium window' },
  { image: 'home-trip-3', title: 'Write the plan.', text: 'Checkboxes are to-dos.', alt: 'The Kyoto guide, Google Maps and a note titled Three days in Kyoto, side by side' },
  { image: 'home-trip-4', title: 'Ask AI.', text: 'You choose what it sees.', alt: 'AI chat beside the Kyoto guide and map, with a question about temple opening times ready to send' },
];

const tiles: { image: HomeWindow; title: string; text: string; alt: string; href: string; link: string }[] = [
  { image: 'home-switcher', title: 'Every recent tab, in view.', text: 'Just press Ctrl-Tab.', alt: 'Recent tabs shown as large previews, including Linear, Kyoto, MacBook Air, Stripe and NASA', href: '/tutorials/tabs-and-archive', link: 'About tabs' },
  { image: 'home-search', title: 'Type it. Find it.', text: 'Groups, websites and the web.', alt: 'Typing kyoto in Kudium’s search box finds the Kyoto trip group and its websites', href: '/tutorials/space-search', link: 'About search' },
  { image: 'home-three-up', title: 'Side by side by side.', text: 'Up to six websites at once.', alt: 'React, MDN and Tailwind CSS open side by side in one Kudium window', href: '/tutorials/split-view', link: 'About split view' },
  { image: 'home-today', title: 'Today, sorted.', text: 'Your to-dos beside your work.', alt: 'Figma’s website beside a Today list with tasks for a trip, a code review and a design project', href: '/tutorials/notes', link: 'About notes' },
];

const looks = [
  { id: 'aurora', name: 'Aurora', image: 'home-look-aurora', alt: 'Kudium with a deep green and blue gradient frame around Linear’s website' },
  { id: 'dusk', name: 'Dusk', image: 'home-look-dusk', alt: 'Kudium with a plum gradient frame around Apple’s MacBook Air page' },
  { id: 'sand', name: 'Sand', image: 'home-look-sand', alt: 'Kudium with a warm sand frame around Stripe’s website' },
] as const;

const tools = [
  { id: 'terminal', name: 'Terminal', image: 'home-terminal', alt: 'MDN’s DOM guide beside project files and a terminal showing a finished validation run' },
  { id: 'git', name: 'Git', image: 'home-git', alt: 'Tailwind CSS beside a staged change to validate.mjs with a commit message ready' },
] as const;

export function homepage() {
  return '<!doctype html>' + renderToStaticMarkup(
    <Layout stylesheet={homeStylesheet} image={homeImageUrl('home-trip-3-sm')} description="Kudium is a free, open-source browser for Mac that keeps your websites, notes, AI and projects in one window.">
      <main className="home">
        <section className="home-hero" aria-labelledby="hero-title">
          <h1 id="hero-title">Everything. <span>In one window.</span></h1>
          <p>The browser for your websites, notes, AI and projects.</p>
          <div className="home-actions"><a className="home-button" href="/download">Download for Mac</a><a className="home-link" href="#highlights">See how it works</a></div>
          <figure className="home-window" data-hero-window><Window name="home-trip-3" eager alt="Kudium with a Kyoto travel guide, Google Maps and a trip plan open side by side" /></figure>
          <p className="home-small">Free and open source. macOS 13 or later.</p>
        </section>

        <section className="home-build" id="highlights" aria-labelledby="build-title" data-build>
          <div className="home-build-stage">
            <h2 id="build-title">Start with one page.</h2>
            <div className="home-build-steps">
              {steps.map(step => <div className="home-step" key={step.image} data-step>
                <figure className="home-window"><Window name={step.image} alt={step.alt} /></figure>
                <div className="home-step-copy"><h3>{step.title}</h3><p>{step.text}</p></div>
              </div>)}
            </div>
          </div>
        </section>

        <section className="home-tiles" aria-label="Features">
          <article className="home-tile home-tile-wide">
            <h2>Two Gmails. Both signed in.</h2>
            <p>Work and personal, kept apart.</p>
            <a className="home-link" href="/tutorials/spaces-and-groups">About separate accounts</a>
            <figure className="home-window" data-reveal><Window name="home-accounts" alt="Gmail and WhatsApp side by side, with Personal accounts and Work accounts groups in the sidebar" /></figure>
          </article>
          {tiles.map(tile => <article className="home-tile" key={tile.image}>
            <h2>{tile.title}</h2>
            <p>{tile.text}</p>
            <a className="home-link" href={tile.href}>{tile.link}</a>
            <figure className="home-window" data-reveal><Window name={tile.image} sizes={half} alt={tile.alt} /></figure>
          </article>)}
        </section>

        <section className="home-looks" data-switch aria-labelledby="looks-title">
          <h2 id="looks-title">Make it yours.</h2>
          <div className="home-stack">
            {looks.map(look => <figure className="home-window" key={look.id} data-panel={look.id} data-active={look.id === 'aurora' || undefined}><Window name={look.image} alt={look.alt} /></figure>)}
          </div>
          <div className="home-swatches" role="group" aria-label="Preview browser appearances">
            {looks.map(look => <button type="button" key={look.id} data-appearance={look.id} data-choice={look.id} aria-pressed={look.id === 'aurora'}><span aria-hidden="true" />{look.name}</button>)}
          </div>
        </section>

        <section className="home-code" id="developers" data-switch aria-labelledby="code-title">
          <h2 id="code-title">Your project. Right here.</h2>
          <p>Files, terminal and Git, beside the docs.</p>
          <div className="home-links"><a className="home-link" href="/tutorials/developer-project">Link a project</a><a className="home-link" href="/tutorials/external-ai">Connect a coding agent</a></div>
          <div className="home-tabs" role="group" aria-label="Preview developer tools">
            {tools.map((tool, index) => <button type="button" key={tool.id} data-choice={tool.id} aria-pressed={index === 0}>{tool.name}</button>)}
          </div>
          <div className="home-stack">
            {tools.map((tool, index) => <figure className="home-window" key={tool.id} data-panel={tool.id} data-active={index === 0 || undefined}><Window name={tool.image} alt={tool.alt} /></figure>)}
          </div>
        </section>

        <section className="home-end" id="download" aria-labelledby="end-title">
          <h2 id="end-title">Bring your browser with you.</h2>
          <p>Import from Arc, Chrome, Dia or Edge.</p>
          <div className="home-actions"><a className="home-button" href="/download">Download for Mac</a><a className="home-link" href={githubUrl}>View on GitHub</a></div>
          <p className="home-small"><a className="home-link" href="/use-cases">See how people use Kudium</a></p>
        </section>

        <dialog className="home-viewer" data-viewer aria-label="Enlarged picture">
          <div tabIndex={0} role="group" aria-label="Picture, scroll to look around"><img alt="" data-viewer-image /></div>
          <form method="dialog"><button type="submit">Done</button></form>
        </dialog>
        <script src={homeScript} defer />
      </main>
    </Layout>,
  );
}
