(() => {
  const key = 'kudium-new-tab-v1';
  let settings = { theme: 'mist', shortcuts: true, clock: true };
  const readSettings = value => {
    try {
      const stored = JSON.parse(value || 'null');
      if (!stored || typeof stored !== 'object') return;
      if (['mist', 'sage', 'dusk'].includes(stored.theme)) settings.theme = stored.theme;
      for (const name of ['shortcuts', 'clock']) if (typeof stored[name] === 'boolean') settings[name] = stored[name];
    } catch {}
  };
  try { readSettings(localStorage.getItem(key)); } catch {}
  const clock = document.querySelector('#clock');
  const time = document.querySelector('#time');
  const date = document.querySelector('#date');
  const panel = document.querySelector('#settings');
  const customize = document.querySelector('#customize');
  const form = document.querySelector('form');
  const input = document.querySelector('[name=q]');
  const moreSites = document.querySelector('#toggle-sites');
  const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const dateFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  let timer;
  const updateClock = () => {
    clearTimeout(timer);
    clock.hidden = !settings.clock;
    if (!settings.clock || document.hidden) return;
    const now = new Date();
    time.replaceChildren(...timeFormat.formatToParts(now).map(part => {
      if (part.type !== 'dayPeriod') return document.createTextNode(part.value);
      const period = document.createElement('span');
      period.className = 'day-period';
      period.textContent = part.value;
      return period;
    }));
    time.dateTime = now.toISOString();
    date.textContent = dateFormat.format(now);
    // One minute boundary update, only while this page is visible.
    timer = setTimeout(updateClock, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()));
  };
  const apply = () => {
    document.body.dataset.theme = settings.theme;
    document.querySelector('#shortcuts').hidden = !settings.shortcuts;
    moreSites.hidden = !settings.shortcuts || siteLinks.length <= 6;
    document.querySelector('#show-shortcuts').checked = settings.shortcuts;
    document.querySelector('#show-clock').checked = settings.clock;
    document.querySelectorAll('.themes button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.theme === settings.theme)));
    updateClock();
  };
  const save = () => { apply(); try { localStorage.setItem(key, JSON.stringify(settings)); } catch {} };
  const closeSettings = restoreFocus => {
    const wasOpen = !panel.hidden;
    panel.hidden = true;
    customize.setAttribute('aria-expanded', 'false');
    if (wasOpen && restoreFocus) customize.focus();
  };
  let siteLinks = [], expandedSites = false;
  const updateSiteList = () => {
    siteLinks.forEach((link, index) => { link.hidden = !expandedSites && index >= 6; });
    moreSites.hidden = !settings.shortcuts || siteLinks.length <= 6;
    moreSites.textContent = expandedSites ? 'Show fewer' : `Show all (${siteLinks.length})`;
    moreSites.setAttribute('aria-expanded', String(expandedSites));
    document.querySelector('#shortcuts').dataset.expanded = String(expandedSites);
  };
  moreSites.addEventListener('click', () => {
    expandedSites = !expandedSites;
    // Return focus to the control before hiding a longer list.
    moreSites.focus();
    updateSiteList();
    if (!expandedSites) document.querySelector('#shortcuts').scrollTop = 0;
  });
  apply();
  customize.addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    customize.setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) panel.querySelector('[aria-pressed=true]')?.focus();
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeSettings(true); });
  document.addEventListener('pointerdown', event => { if (!event.target.closest('footer')) closeSettings(false); });
  document.querySelectorAll('.themes button').forEach(button => button.addEventListener('click', () => { settings.theme = button.dataset.theme; save(); }));
  for (const name of ['clock', 'shortcuts']) document.querySelector(`#show-${name}`).addEventListener('change', event => { settings[name] = event.target.checked; save(); });
  document.addEventListener('visibilitychange', updateClock);
  window.addEventListener('pagehide', () => clearTimeout(timer));
  window.addEventListener('pageshow', updateClock);
  window.addEventListener('storage', event => { if (event.key === key) { readSettings(event.newValue); apply(); } });
  input.addEventListener('input', () => form.classList.toggle('has-value', !!input.value.trim()));
  const embedded = window.parent !== window;
  const preferences = document.querySelector('#preferences');
  preferences.addEventListener('click', () => {
    closeSettings(true);
    window.parent.postMessage({ type: 'kudium-new-tab-preferences' }, '*');
  });
  const shortcuts = document.querySelector('#shortcuts');
  const defaultShortcuts = Array.from(shortcuts.children, link => link.cloneNode(true));
  window.addEventListener('message', event => {
    if (!embedded || event.source !== window.parent) return;
    if (event.data?.type === 'kudium-new-tab-appearance') {
      // Only a browser that can open its own Preferences offers this.
      preferences.hidden = event.data.preferences !== true;
      if (event.data.accent === null) {
        document.body.style.removeProperty('--space-accent');
        delete document.body.dataset.spaceAccent;
      } else if (typeof event.data.accent === 'string' && /^#[0-9a-f]{6}$/i.test(event.data.accent)) {
        document.body.style.setProperty('--space-accent', event.data.accent);
        document.body.dataset.spaceAccent = 'true';
      }
      return;
    }
    if (event.data?.type !== 'kudium-new-tab-sites') return;
    if (event.data.sites === null) {
      siteLinks = [];
      expandedSites = false;
      shortcuts.replaceChildren(...defaultShortcuts.map(link => link.cloneNode(true)));
      shortcuts.setAttribute('aria-label', 'Shortcuts');
      delete shortcuts.dataset.group;
      updateSiteList();
      return;
    }
    if (!Array.isArray(event.data.sites)) return;
    const links = event.data.sites.flatMap(site => {
      if (!site || typeof site.id !== 'string' || typeof site.url !== 'string' || site.url.length > 8192) return [];
      let url;
      try { url = new URL(site.url); } catch { return []; }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return [];
      const title = typeof site.title === 'string' && site.title.trim() ? site.title.slice(0, 512) : url.hostname;
      const link = document.createElement('a');
      link.href = url.href;
      link.dataset.tabId = site.id;
      link.title = `${title}\n${url.hostname}${url.pathname === '/' ? '' : url.pathname}`;
      const icon = document.createElement('span');
      icon.className = 'shortcut-icon';
      icon.setAttribute('aria-hidden', 'true');
      const monogram = (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ? title : url.hostname.replace(/^www\./, '')).charAt(0).toUpperCase();
      icon.textContent = monogram;
      if (typeof site.icon === 'string' && /^data:image\/(?:png|jpeg|webp|gif|x-icon|vnd.microsoft.icon);base64,/i.test(site.icon)) {
        const image = document.createElement('img');
        image.src = site.icon;
        image.alt = '';
        image.addEventListener('error', () => { icon.textContent = monogram; }, { once: true });
        icon.replaceChildren(image);
      }
      const label = document.createElement('span');
      label.textContent = title;
      link.append(icon, label);
      return [link];
    });
    shortcuts.replaceChildren(...links);
    shortcuts.setAttribute('aria-label', 'Group sites');
    shortcuts.dataset.group = 'true';
    siteLinks = links;
    updateSiteList();
  });
  if (embedded) window.parent.postMessage({ type: 'kudium-new-tab-ready' }, '*');
  const open = url => { if (!embedded) return false; window.parent.postMessage({ type: 'kudium-new-tab-open', url }, '*'); return true; };
  form.addEventListener('submit', event => {
    const value = input.value.trim();
    if (!value) { event.preventDefault(); return; }
    if (embedded) {
      event.preventDefault();
      window.parent.postMessage({ type: 'kudium-new-tab-search', query: value }, '*');
    }
    // Standalone web visits keep the form's server-side search fallback.
  });
  shortcuts.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    if (embedded && link.dataset.tabId) {
      event.preventDefault();
      window.parent.postMessage({ type: 'kudium-new-tab-select', id: link.dataset.tabId }, '*');
    } else if (open(link.href)) event.preventDefault();
  });
})();
