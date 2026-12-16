/** A standalone start page. No marketing layout, analytics, or account data. */
export function newTabPage() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light dark"><title>New tab · Kudium</title>
  <link rel="stylesheet" href="/assets/new-tab.css?v=8"><script src="/assets/new-tab.js?v=8" defer></script>
</head>
<body>
  <svg class="landscape" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="sky" x2="0" y2="1"><stop class="sky-top"/><stop offset="1" class="sky-bottom"/></linearGradient>
      <linearGradient id="ridge" x2="0.8" y2="1"><stop class="ridge-top"/><stop offset="1" class="ridge-bottom"/></linearGradient>
      <linearGradient id="near" x2="0.6" y2="1"><stop class="near-top"/><stop offset="1" class="near-bottom"/></linearGradient>
    </defs>
    <path fill="url(#sky)" d="M0 0h1600v1000H0z"/>
    <path class="far-ridge" d="M0 645C190 650 310 475 530 548S810 718 1060 600s342-165 540-80v480H0z"/>
    <path fill="url(#ridge)" d="M0 725c192-143 330-153 530-48s297 126 540 9 390-47 530 7v307H0z"/>
    <path fill="url(#near)" d="M0 845c207 34 359-96 587-81s389 160 613 108 268-116 400-97v225H0z"/>
    <path class="contour" d="M0 886c207 34 359-96 587-81s389 160 613 108 268-116 400-97"/>
  </svg>
  <main>
    <h1 class="sr-only">New tab</h1>
    <div class="clock" id="clock" hidden><time id="time"></time><p id="date"></p></div>
    <form action="/new-tab/search" method="get" role="search">
      <svg class="search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
      <input name="q" aria-label="Search or enter a URL" placeholder="Search or enter a URL" autocomplete="off" spellcheck="false" maxlength="2048">
      <button aria-label="Go" type="submit"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></button>
    </form>
    <nav id="shortcuts" aria-label="Shortcuts">
      <a href="https://www.wikipedia.org/"><span class="shortcut-icon wikipedia" aria-hidden="true">W</span><span>Wikipedia</span></a>
      <a href="https://github.com/"><span class="shortcut-icon" aria-hidden="true"><svg class="github" viewBox="0 0 24 24"><path d="M12 .9a11.1 11.1 0 0 0-3.5 21.6c.6.1.8-.2.8-.5v-2.1c-3.2.7-3.9-1.4-3.9-1.4-.5-1.3-1.3-1.6-1.3-1.6-1.1-.8.1-.8.1-.8 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.8 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.3 1.2a11.3 11.3 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8.1 3.1.7.8 1.2 1.9 1.2 3.2 0 4.5-2.7 5.5-5.3 5.8.4.4.8 1.1.8 2.1V22c0 .3.2.6.8.5A11.1 11.1 0 0 0 12 .9Z"/></svg></span><span>GitHub</span></a>
      <a href="https://mail.google.com/"><span class="shortcut-icon mail" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg></span><span>Mail</span></a>
    </nav>
    <button id="toggle-sites" type="button" aria-controls="shortcuts" aria-expanded="false" hidden></button>
  </main>
  <footer>
    <button id="customize" aria-expanded="false" aria-controls="settings"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h7m4 0h5M4 17h3m4 0h9"/><circle cx="13" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg><span>Customize</span></button>
    <section id="settings" hidden aria-label="Customize new tab">
      <div class="settings-heading">Background</div>
      <div class="themes" role="group" aria-label="Background">
        <button data-theme="mist" aria-label="Mist"><span class="swatch"></span><span>Mist</span></button>
        <button data-theme="sage" aria-label="Sage"><span class="swatch"></span><span>Sage</span></button>
        <button data-theme="dusk" aria-label="Dusk"><span class="swatch"></span><span>Dusk</span></button>
      </div>
      <label><span>Clock</span><input type="checkbox" id="show-clock"></label>
      <label><span>Shortcuts</span><input type="checkbox" id="show-shortcuts"></label>
      <button id="preferences" type="button" hidden>More in Preferences…</button>
    </section>
  </footer>
</body></html>`;
}
export function newTabSearch(value: string): string {
  const input = value.trim().slice(0, 2048);
  try {
    const url = new URL(input.includes('://') ? input : `https://${input}`);
    if (/^(https?:\/\/)?[^\s/]+\.[^\s/]+/.test(input) && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {}
  return `https://www.google.com/search?q=${encodeURIComponent(input)}`;
}
