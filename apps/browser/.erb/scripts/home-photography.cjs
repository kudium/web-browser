/* Homepage photography: production UI around real, signed-out public websites.
   Run through demo-photography.cjs with KUDIUM_PHOTO_HOME_ONLY=1.
   KUDIUM_PHOTO_SCENES=trip,search limits a run to the named scenes. */
const { BrowserWindow, Menu, dialog, net } = require('electron');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const REPOSITORY = 'https://github.com/kudium/web-browser-hooks';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const day = (add = 0) => {
  const date = new Date();
  date.setDate(date.getDate() + add);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const GROUPS = [
  ['kyoto', 'Kyoto trip', 'travel', [
    ['wikivoyage', 'Wikivoyage', 'https://en.wikivoyage.org/wiki/Kyoto'],
    ['maps', 'Google Maps', 'https://www.google.com/maps/place/Kyoto,+Japan/@35.0116,135.7681,13z?hl=en'],
    ['guide', 'Japan Guide', 'https://www.japan-guide.com/e/e2158.html'],
    ['unesco', 'UNESCO', 'https://whc.unesco.org/en/list/688/'],
  ]],
  ['personal', 'Personal accounts', 'accounts', [
    ['gmail-home', 'Gmail', 'https://workspace.google.com/intl/en/gmail/'],
    ['whatsapp-home', 'WhatsApp', 'https://www.whatsapp.com/'],
  ]],
  ['work', 'Work accounts', 'accounts', [
    ['gmail-work', 'Gmail', 'https://workspace.google.com/intl/en/gmail/'],
    ['whatsapp-work', 'WhatsApp', 'https://www.whatsapp.com/'],
    ['calendar', 'Google Calendar', 'https://workspace.google.com/products/calendar/'],
  ]],
  ['code', 'Browser hooks', 'projects', [
    ['repo', 'GitHub', REPOSITORY],
    ['mdn', 'MDN', 'https://developer.mozilla.org/en-US/docs/Web/API/Document_Object_Model'],
    ['react', 'React', 'https://react.dev/learn'],
    ['tailwind', 'Tailwind CSS', 'https://tailwindcss.com/'],
  ]],
  ['design', 'Design ideas', 'projects', [
    ['apple', 'Apple', 'https://www.apple.com/macbook-air/'],
    ['stripe', 'Stripe', 'https://stripe.com/'],
    ['figma', 'Figma', 'https://www.figma.com/'],
    ['linear', 'Linear', 'https://linear.app/'],
  ]],
  ['reading', 'Reading', '', [
    ['hn', 'Hacker News', 'https://news.ycombinator.com/'],
    ['wikipedia', 'Wikipedia', 'https://en.wikipedia.org/wiki/Kyoto'],
    ['nasa', 'NASA', 'https://www.nasa.gov/'],
  ]],
];
const FAVORITES = [
  ['chatgpt', 'ChatGPT', 'https://chatgpt.com/'],
  ['youtube', 'YouTube', 'https://www.youtube.com/'],
  ['translate', 'Google Translate', 'https://translate.google.com/'],
  ['github', 'GitHub', 'https://github.com/'],
];
const ITINERARY = `Three days, mostly on foot. Based near Gion.

## Book first

- [ ] task:ryokan
- [ ] task:train
- [ ] task:tea

## Day 1 · Higashiyama

- Kiyomizu-dera at opening time
- Walk down Sannenzaka to Yasaka Shrine

## Day 2 · Arashiyama

- Bamboo grove before 8am
- Tenryu-ji garden, then the river

## Day 3 · Fushimi Inari

- Climb to the Yotsutsuji viewpoint`;

module.exports = async ({ main, production, evaluate, out, runtimeDir, preferences }) => {
  const only = (process.env.KUDIUM_PHOTO_SCENES || '').split(',').filter(Boolean);
  const wants = (scene) => !only.length || only.includes(scene);
  let nativeMenu;
  const buildMenu = Menu.buildFromTemplate.bind(Menu);
  Menu.buildFromTemplate = (template) => {
    const menu = buildMenu(template);
    menu.popup = () => { nativeMenu = menu; };
    return menu;
  };
  const until = async (expression, label = expression, limit = 12000) => {
    const deadline = Date.now() + limit;
    while (Date.now() < deadline) {
      if (await evaluate(main, expression)) return;
      await wait(80);
    }
    throw new Error(`Homepage capture timed out: ${label}; ${(await evaluate(main, `[...document.querySelectorAll('.ai-sidebar [aria-label]')].map(e=>e.ariaLabel+(e.ariaPressed?'='+e.ariaPressed:'')).join('|')`)).slice(0, 2500)}`);
  };
  const choose = async (open, label) => {
    nativeMenu = undefined;
    await evaluate(main, `${open};undefined`);
    for (let i = 0; i < 100 && !nativeMenu; i++) await wait(30);
    const flat = (items) => items.flatMap((item) => [item, ...(item.submenu ? flat(item.submenu.items) : [])]);
    const item = nativeMenu && flat(nativeMenu.items).find((entry) => entry.label === label);
    if (!item) throw new Error(`Menu has no ${label}: ${nativeMenu?.items.map((entry) => entry.label)}`);
    item.click();
    nativeMenu.emit('menu-will-close');
    await wait(500);
  };
  const live = () => main.contentView.children.filter((view) => {
    const bounds = view.getBounds();
    return view.webContents && view.getVisible() && bounds.width > 0 && bounds.height > 0;
  });
  const settled = async (count) => {
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      const views = live();
      if (views.length >= count && views.every((view) => !view.webContents.isLoading())) return;
      await wait(200);
    }
    console.warn('Continuing with a page still loading:', live().map((view) => view.webContents.getURL()));
  };
  /* Decline optional cookies with the site's own control in this disposable profile. */
  const decline = () => Promise.all(live().map((view) => view.webContents.executeJavaScript(
    `[...document.querySelectorAll('button,a[role=button]')].find(el=>/^(reject all|decline( all)?|only necessary.*|necessary only|reject optional.*|no,? thanks|do not allow cookies)$/i.test(el.textContent.trim()))?.click();undefined`,
  ).catch(() => {})));

  const iconCache = new Map();
  const icon = async (url) => {
    const host = new URL(url).hostname;
    if (!iconCache.has(host)) {
      const direct = { 'workspace.google.com': 'mail.google.com', 'www.google.com': 'maps.google.com' }[host] || host;
      const response = await net.fetch(`https://www.google.com/s2/favicons?domain=${direct}&sz=64`);
      iconCache.set(host, response.ok ? `data:${response.headers.get('content-type') || 'image/png'};base64,${Buffer.from(await response.arrayBuffer()).toString('base64')}` : '');
    }
    return iconCache.get(host);
  };
  const tabs = [];
  for (const [session, sessionName, folderId, pages] of GROUPS)
    for (const [id, name, url] of pages)
      tabs.push({ id, name, customName: name, url, icon: await icon(url), sessionId: session, sessionSlug: session, sessionName, spaceId: 'default', folderId: folderId || undefined, groupDisplay: 'folder', pinned: true, favorite: false, position: tabs.length });
  for (const [id, name, url] of FAVORITES)
    tabs.push({ id, name, customName: name, url, icon: await icon(url), sessionId: id, sessionSlug: id, sessionName: name, spaceId: 'default', pinned: true, favorite: true, position: tabs.length });
  const spaces = (selectedAppId) => [
    { id: 'default', name: 'Home', color: 'teal', icon: 'home', folders: [{ id: 'travel', name: 'Travel' }, { id: 'accounts', name: 'Accounts' }, { id: 'projects', name: 'Projects' }], selectedAppId },
    { id: 'studio', name: 'Studio', color: 'iris', icon: 'work', folders: [] },
  ];
  preferences.updateBrowserPreferences({ setupCompleted: true, showSpaceSuggestions: false, addressBarPlacement: 'page', translucentAI: false, writeBrowserInstructions: false });
  for (const key of ['kudiumbrowser-onboarding-complete']) await evaluate(main, `localStorage.setItem('${key}','true');undefined`);

  const vault = production.passwordVault();
  const note = { sensitive: false, allowAI: false, origin: '', username: '', password: '', fields: [], kind: 'note' };
  vault.save({ ...note, id: 'kyoto-plan', title: 'Three days in Kyoto', notes: ITINERARY, todo: { items: [
    { id: 'ryokan', title: 'Reserve the ryokan in Gion', completedAt: new Date().toISOString() },
    { id: 'train', title: 'Seats on the Shinkansen from Tokyo', today: day() },
    { id: 'tea', title: 'Tea ceremony for two', today: day(1) },
  ] } }, 'group:kyoto');

  /* Open one page with the given appearance and sidebar panels. */
  const open = async (id, { theme = 'light', panels = [], panelWidth = 400, sidebar = 264, size = [1600, 1000], hidden = false, horizontal } = {}) => {
    main.setContentSize(...size);
    if (horizontal) preferences.updateBrowserPreferences(horizontal);
    await evaluate(main, `(()=>{const set=(k,v)=>localStorage.setItem(k,v);
      set('user_apps',${JSON.stringify(JSON.stringify(tabs))});
      set('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify(spaces(id)))});
      set('user_last_app_id','${id}');set('kudiumbrowser-appearance','${theme}');
      set('kudiumbrowser-sidebar-width','${sidebar}');set('kudiumbrowser-sidebar-hidden','${hidden}');
      set('kudiumbrowser-ai-sidebar-width','${panelWidth}');
      set('kudiumbrowser-ai-page-open','${panels.length > 0}');
      set('kudiumbrowser-ai-page-pane',${JSON.stringify(JSON.stringify(panels.at(-1) || 'assistant'))});
      sessionStorage.setItem('kudium-open-sidebar-pages',${JSON.stringify(JSON.stringify(panels))});
      set('kudium-sidebar-layout',${JSON.stringify(JSON.stringify({ pages: panels, activePage: panels.at(-1) || 'assistant' }))});
      set('kudium-browser-recommendations-v1',JSON.stringify({started:Date.now()-4*86400000,hiddenUntil:Date.now()+86400000,done:[]}));
    })();undefined`);
    main.webContents.reload();
    await wait(1500);
    await until(`!!document.querySelector('.page-panel')`, 'page frame');
    // The closing renderer can save its own selection, so choose the page again.
    main.webContents.send('browser-tab-request', { action: 'select', id });
    await wait(600);
    await settled(1);
    await wait(2500);
    await decline();
    await wait(700);
  };
  const expandOnly = (names) => evaluate(main, `(()=>{const wanted=${JSON.stringify(names)};document.querySelectorAll('.workspace-sidebar .sidebar-app[aria-expanded]').forEach(row=>{const on=wanted.some(name=>row.textContent.trim().startsWith(name));if((row.getAttribute('aria-expanded')==='true')!==on)row.click()})})();undefined`);
  const beside = async (id) => {
    await choose(`document.querySelector('#page-tab-${id}').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:500,clientY:20}))`, 'Open on Right');
    await settled(2);
    await wait(2500);
    await decline();
    await wait(800);
  };
  /* Arrange a page the way a visitor would: scroll, or use its own controls. */
  const page = (host) => live().find((view) => new URL(view.webContents.getURL()).href.includes(host))?.webContents;
  const arrange = async (host, code) => {
    const contents = page(host);
    if (!contents) throw new Error(`${host} is not on screen`);
    await contents.executeJavaScript(`${code};undefined`);
    await wait(900);
  };
  const composer = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false } });
  await composer.loadURL('about:blank');
  const photograph = async (contents) => {
    for (let attempt = 0; ; attempt++)
      try { return await contents.capturePage(undefined, { stayHidden: true, stayAwake: true }); } catch (error) { if (attempt > 3) throw error; await wait(500); }
  };
  const checks = [];
  /* Window captures exclude native pages, so each one is placed at its real
     bounds. The window is glass: a flat tint stands in for the desktop behind
     it, and the system window buttons sit at the configured position. */
  const capture = async (name, { expected = [], pages = true } = {}) => {
    main.show(); main.moveTop();
    await wait(500);
    const text = await evaluate(main, `document.body.innerText+' '+[...document.querySelectorAll('[aria-label]')].map(e=>e.getAttribute('aria-label')).join(' ')+' '+[...document.querySelectorAll('input,textarea')].map(e=>e.value).join(' ')`);
    for (const value of expected) if (!text.includes(value)) throw new Error(`${name} is missing “${value}”: ${text.slice(0, 900)}`);
    if (await evaluate(main, `!!document.querySelector('iframe#webpack-dev-server-client-overlay,.render-error-boundary')`)) throw new Error(`A panel failed in ${name}`);
    const [width, height] = main.getContentSize();
    const dark = await evaluate(main, `!!document.querySelector('.radix-themes.dark')`);
    const layers = [{ x: 0, y: 0, width, height, radius: 0, image: (await photograph(main.webContents)).toDataURL() }];
    const visited = [];
    for (const view of pages ? live() : []) {
      const state = await view.webContents.executeJavaScript(`({url:location.href,title:document.title,body:(document.body?.innerText||'').slice(0,800)})`);
      if (/ERR_|Access Denied|Just a moment|Verify you are human|unusual traffic|can.t be reached/i.test(`${state.title} ${state.body}`)) throw new Error(`Unready website in ${name}: ${state.title}`);
      await view.webContents.executeJavaScript(`document.fonts.ready.then(()=>true)`);
      visited.push({ url: state.url, title: state.title });
      layers.push({ ...view.getBounds(), radius: 12, image: (await photograph(view.webContents)).toDataURL() });
    }
    if (pages && !visited.length) throw new Error(`No website in ${name}`);
    const data = await composer.webContents.executeJavaScript(`(async()=>{const layers=${JSON.stringify(layers)},k=2,c=document.createElement('canvas');c.width=layers[0].width*k;c.height=layers[0].height*k;const g=c.getContext('2d');g.scale(k,k);g.fillStyle='${dark ? '#1b1e1f' : '#e9eeee'}';g.fillRect(0,0,c.width,c.height);for(const l of layers){const i=new Image();i.src=l.image;await i.decode();g.save();g.beginPath();g.roundRect(l.x,l.y,l.width,l.height,l.radius);g.clip();g.drawImage(i,l.x,l.y,l.width,l.height);g.restore()}['#ff5f57','#febc2e','#28c840'].forEach((color,i)=>{g.fillStyle=color;g.beginPath();g.arc(18+i*20,17,6,0,7);g.fill()});return c.toDataURL('image/png')})()`);
    fs.writeFileSync(path.join(out, `${name}.png`), Buffer.from(data.split(',')[1], 'base64'));
    checks.push({ image: `${name}.png`, expectedText: expected, pages: visited, verified: true });
    console.log('CAPTURED', name, visited.map((page) => page.url).join(' '));
  };
  const scene = async (name, run) => {
    if (!wants(name)) return;
    for (let attempt = 1; ; attempt++)
      try { await run(); return; } catch (error) {
        console.error(`Scene ${name}, attempt ${attempt}:`, error.message);
        if (attempt === 2) { failed.push(name); try { await capture(`failed-${name}`); } catch {} return; }
      }
  };
  const failed = [];
  await require('./home-photography-scenes.cjs')({ main, production, preferences, evaluate, runtimeDir, REPOSITORY, dialog, execFileSync, wait, until, choose, live, settled, decline, page, arrange, open, expandOnly, beside, capture, scene, vault, day });
  composer.destroy();
  const manifest = path.join(out, 'home-manifest.json');
  const previous = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')).checks : [];
  fs.writeFileSync(manifest, JSON.stringify({
    createdAt: new Date().toISOString(),
    source: `Production React components and native views in Electron, around real public websites in a disposable signed-out profile. The linked project is a fresh clone of ${REPOSITORY}; its terminal output is a real test run and its change is uncommitted. Notes are written for the photographs. Chat shows an unsent draft and no invented answers. A flat tint stands in for the desktop behind the glass window, and the system window buttons are drawn at their configured position.`,
    checks: [...previous.filter((item) => !checks.some((check) => check.image === item.image)), ...checks],
  }, null, 2));
  if (failed.length) throw new Error(`Scenes failed: ${failed}`);
};
