import { renderToStaticMarkup } from 'react-dom/server';
import { cropSize, homeImageUrl, type HomeCrop, type HomeWindow } from './demo-images';
import { assetVersion, githubUrl, Layout } from './pages';

const homeStylesheet = `/assets/home.css?v=${assetVersion('home.css')}`;
const homeScript = `/assets/home.js?v=${assetVersion('home.js')}`;

/** A full 1200x750 browser window, with an optional closer crop for phones. */
function Window({ name, alt, sizes, phone, eager = false }: { name: HomeWindow; alt: string; sizes: string; phone?: HomeCrop; eager?: boolean }) {
  const image = <img
    src={homeImageUrl(`${name}-sm`)} srcSet={`${homeImageUrl(`${name}-sm`)} 1200w, ${homeImageUrl(name)} 2400w`} sizes={sizes}
    width="1200" height="750" alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" {...(eager ? { fetchPriority: 'high' as const } : {})}
  />;
  if (!phone) return image;
  const [width, height] = cropSize(phone);
  return <picture><source media="(max-width: 700px)" srcSet={homeImageUrl(phone)} width={width} height={height} />{image}</picture>;
}

function Crop({ name, alt }: { name: HomeCrop; alt: string }) {
  const [width, height] = cropSize(name);
  return <img src={homeImageUrl(name)} width={width} height={height} alt={alt} loading="lazy" decoding="async" />;
}

const steps: { image: HomeWindow; phone: HomeCrop; title: string; text: string; alt: string }[] = [
  { image: 'home-trip-1', phone: 'home-trip-1-phone', title: 'Start with one page.', text: 'Open a travel guide. Keep every tab for the trip in its own group.', alt: 'Wikivoyage’s Kyoto guide open in Kudium, with a Kyoto trip group in the sidebar' },
  { image: 'home-trip-2', phone: 'home-trip-2-phone', title: 'Put the map next to it.', text: 'Read and look around at the same time. Up to six websites fit side by side.', alt: 'Wikivoyage’s Kyoto guide beside Google Maps in one Kudium window' },
  { image: 'home-trip-3', phone: 'home-trip-3-phone', title: 'Write the plan right there.', text: 'Notes open beside your pages. Every checkbox is a to-do with a date.', alt: 'The Kyoto guide, Google Maps and a note titled Three days in Kyoto, side by side' },
  { image: 'home-trip-4', phone: 'home-trip-4-phone', title: 'Ask about what’s on screen.', text: 'Chat with AI beside the pages you choose to share. It works in the background and leaves your current tab alone.', alt: 'AI chat beside the Kyoto guide and map, with a question about temple opening times ready to send' },
];

const looks = [
  { id: 'aurora', name: 'Aurora', image: 'home-look-aurora', alt: 'Kudium with a deep green and blue gradient frame around Linear’s website' },
  { id: 'dusk', name: 'Dusk', image: 'home-look-dusk', alt: 'Kudium with a plum gradient frame around Apple’s MacBook Air page' },
  { id: 'sand', name: 'Sand', image: 'home-look-sand', alt: 'Kudium with a warm sand frame around Stripe’s website' },
] as const;

const tools = [
  { id: 'terminal', name: 'Terminal', image: 'home-terminal', phone: 'home-terminal-phone', text: 'Link a folder, then browse files and run commands beside the docs.', alt: 'MDN’s DOM guide beside project files and a terminal showing a finished validation run' },
  { id: 'git', name: 'Git', image: 'home-git', phone: 'home-git-phone', text: 'Read the diff, stage what’s ready, then commit and push.', alt: 'Tailwind CSS beside a staged change to validate.mjs with a commit message ready' },
] as const;

const extras = [
  ['Focus', 'Hide every group except the ones you need now.', '/tutorials/focus-mode'],
  ['Favorites', 'Keep tabs and groups you use daily one click away.', '/tutorials/favorites-and-pinned-groups'],
  ['Email aliases', 'Give each sign-up its own forwarding address.', '/tutorials/email-aliases'],
  ['Website hooks', 'Change how a site looks or works, with your own or shared scripts.', '/tutorials/website-hooks'],
] as const;

export function homepage() {
  return '<!doctype html>' + renderToStaticMarkup(
    <Layout stylesheet={homeStylesheet} image={homeImageUrl('home-trip-3-sm')} description="Kudium is a free, open-source browser for Mac that keeps your websites, notes, AI and project files side by side in one window.">
      <main className="home">
        <section className="home-hero" aria-labelledby="hero-title">
          <div className="home-hero-copy">
            <h1 id="hero-title"><span>Everything you’re working on.</span> <span>In one window.</span></h1>
            <div>
              <p>Kudium is a browser that keeps your websites, notes, AI and project files side by side.</p>
              <div className="home-actions"><a className="home-button" href="/download">Download for Mac</a><a className="home-link" href="#highlights">See how it works</a></div>
              <p className="home-small">Free and open source. macOS 13 or later.</p>
            </div>
          </div>
          <figure className="home-window home-hero-window" data-hero-window>
            <Window name="home-trip-3" phone="home-trip-3-phone" eager sizes="(max-width: 1320px) 94vw, 1240px" alt="Kudium with a Kyoto travel guide, Google Maps and a trip plan open side by side" />
          </figure>
        </section>

        <section className="home-build" id="highlights" aria-labelledby="build-title" data-build>
          <div className="home-build-stage">
            <h2 id="build-title">Planning a trip, without twelve tabs.</h2>
            <div className="home-build-steps">
              {steps.map(step => <div className="home-step" key={step.image} data-step>
                <div className="home-step-copy"><h3>{step.title}</h3><p>{step.text}</p></div>
                <figure className="home-window"><Window name={step.image} phone={step.phone} sizes="(max-width: 1000px) 92vw, 920px" alt={step.alt} /></figure>
              </div>)}
            </div>
          </div>
        </section>

        <section className="home-accounts" aria-labelledby="accounts-title">
          <div className="home-accounts-copy">
            <h2 id="accounts-title"><span>Two Gmails.</span> <span>Two WhatsApps.</span> <span>No signing out.</span></h2>
            <p>Put each account in its own group. Work and personal stay signed in at the same time, and neither sees the other’s logins.</p>
            <a className="home-link" href="/tutorials/spaces-and-groups">How groups keep accounts apart</a>
          </div>
          <figure className="home-window" data-reveal><Crop name="home-accounts-detail" alt="Kudium’s sidebar with Gmail and WhatsApp in a Personal accounts group and again in a Work accounts group" /></figure>
        </section>

        <section className="home-find" aria-labelledby="find-title">
          <h2 id="find-title">Find it before you lose the thought.</h2>
          <div className="home-find-grid">
            <div className="home-find-item">
              <figure className="home-window" data-reveal><Crop name="home-switcher-detail" alt="Recent tabs shown as large previews, including Linear, Kyoto, MacBook Air, Stripe and NASA" /></figure>
              <h3>See your recent tabs</h3><p>Hold <kbd>Ctrl</kbd> and press <kbd>Tab</kbd>. Pages appear as previews, so you recognise them at a glance.</p>
            </div>
            <div className="home-find-item">
              <figure className="home-window" data-reveal><Crop name="home-search-detail" alt="Typing kyoto in Kudium’s search box finds the Kyoto trip group and its websites" /></figure>
              <h3>Search from anywhere</h3><p>Type a few letters to jump to a group, open a website or search the web.</p>
            </div>
          </div>
        </section>

        <section className="home-looks" data-looks data-look="aurora" aria-labelledby="looks-title">
          <div className="home-looks-heading">
            <h2 id="looks-title">Make it look like yours.</h2>
            <div className="home-looks-options" role="group" aria-label="Preview browser appearances">
              {looks.map(look => <button type="button" key={look.id} data-appearance={look.id} aria-pressed={look.id === 'aurora'}><span className="home-dot" aria-hidden="true" />{look.name}</button>)}
            </div>
          </div>
          <div className="home-stack">
            {looks.map(look => <figure className="home-window" key={look.id} data-panel={look.id} data-active={look.id === 'aurora' || undefined}><Window name={look.image} sizes="(max-width: 1320px) 94vw, 1240px" alt={look.alt} /></figure>)}
          </div>
          <p>Pick a colour, a gradient or your own picture. <a href="/tutorials/appearance">More about appearance</a></p>
        </section>

        <section className="home-code" id="developers" data-tools aria-labelledby="code-title">
          <div className="home-code-heading">
            <h2 id="code-title">Building something? Your project opens here too.</h2>
            <p>Files, a terminal and Git sit next to the docs you’re reading. You can also connect Claude Code or Codex and let it use the browser, within limits you set.</p>
          </div>
          <div className="home-tabs" role="tablist" aria-label="Developer tools">
            {tools.map((tool, index) => <button type="button" role="tab" key={tool.id} id={`tool-tab-${tool.id}`} aria-controls={`tool-${tool.id}`} aria-selected={index === 0} tabIndex={index ? -1 : 0} data-tool={tool.id}>{tool.name}</button>)}
          </div>
          <div className="home-stack">
            {tools.map((tool, index) => <div role="tabpanel" id={`tool-${tool.id}`} aria-labelledby={`tool-tab-${tool.id}`} key={tool.id} data-panel={tool.id} data-active={index === 0 || undefined}>
              <p>{tool.text}</p>
              <figure className="home-window"><Window name={tool.image} phone={tool.phone} sizes="(max-width: 1320px) 94vw, 1240px" alt={tool.alt} /></figure>
            </div>)}
          </div>
          <p className="home-code-links"><a href="/tutorials/developer-project">Link a project</a><a href="/tutorials/developer-git">Use Git</a><a href="/tutorials/external-ai">Connect a coding agent</a></p>
        </section>

        <section className="home-day" aria-labelledby="day-title">
          <figure className="home-window" data-reveal><Crop name="home-today-detail" alt="Kudium’s Today list with tasks for a trip, a code review and a design project" /></figure>
          <div>
            <h2 id="day-title">Small things you’ll use every day.</h2>
            <p>Tick a box in a note and it’s done in Today as well. <a href="/tutorials/notes">See notes and to-dos</a></p>
            <ul>{extras.map(([name, text, href]) => <li key={name}><a href={href}><strong>{name}</strong><span>{text}</span></a></li>)}</ul>
          </div>
        </section>

        <section className="home-end" id="download" aria-labelledby="end-title">
          <h2 id="end-title">Bring your tabs. Leave the clutter.</h2>
          <p>Import bookmarks and passwords from Arc, Chrome, Dia or Edge, and keep using your Chrome extensions.</p>
          <div className="home-actions"><a className="home-button" href="/download">Download for Mac</a><a className="home-link" href={githubUrl}>View the source on GitHub</a></div>
          <p className="home-small">Not sure where it fits? <a href="/use-cases">See how people use Kudium</a></p>
        </section>
        <script src={homeScript} defer />
      </main>
    </Layout>,
  );
}
