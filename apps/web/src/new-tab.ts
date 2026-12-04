/** A standalone start page. No marketing layout, analytics, or account data. */
export function newTabPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>New tab · Kudium</title><link rel="stylesheet" href="/assets/new-tab.css?v=1"><script src="/assets/new-tab.js?v=1" defer></script></head><body>
  <main><div class="greeting"><span class="wordmark">Kudium</span><h1 id="greeting">A little room to focus.</h1></div>
  <form action="/new-tab/search" method="get" role="search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg><input name="q" aria-label="Search or enter a URL" placeholder="Search or enter a URL" autocomplete="off" maxlength="2048"><button aria-label="Go" type="submit">↵</button></form>
  <nav id="shortcuts" aria-label="Shortcuts"><a href="https://www.wikipedia.org/">Wikipedia</a><a href="https://github.com/">GitHub</a><a href="https://mail.google.com/">Mail</a></nav></main>
  <footer><button id="customize" aria-expanded="false" aria-controls="settings">Customize</button><section id="settings" hidden aria-label="Customize new tab"><div class="themes" role="group" aria-label="Background"><button data-theme="mist" aria-label="Mist" title="Mist"></button><button data-theme="sage" aria-label="Sage" title="Sage"></button><button data-theme="dusk" aria-label="Dusk" title="Dusk"></button></div><label><input type="checkbox" id="show-shortcuts"> Show shortcuts</label></section></footer></body></html>`;
}
export function newTabSearch(value: string): string {
  const input = value.trim().slice(0, 2048);
  try {
    const url = new URL(input.includes('://') ? input : `https://${input}`);
    if (/^(https?:\/\/)?[^\s/]+\.[^\s/]+/.test(input) && ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {}
  return `https://www.google.com/search?q=${encodeURIComponent(input)}`;
}
