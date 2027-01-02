const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async ({
  main,
  evaluate,
  out,
  url,
  wait,
  authCalls,
  cancelAuth,
  holdAuth,
  releaseAuth,
}) => {
  const run = (code) => evaluate(main, code);
  const fixture = [
    {
      id: 'work-tab',
      name: 'Work',
      sessionName: 'Research',
      sessionId: 'work-group',
      sessionProfileId: 'shared-login',
      sessionIconEmoji: '📚',
      sessionSlug: 'research',
      folderId: 'reading',
      spaceId: 'default',
      pinned: true,
      url: url + '/work',
      icon: '',
    },
    {
      id: 'other-tab',
      name: 'Other',
      sessionName: 'Design',
      sessionSlug: 'design',
      sessionId: 'other-group',
      sessionProfileId: 'shared-login',
      spaceId: 'default',
      url: url + '/external-one',
      icon: '',
    },
    {
      id: 'studio',
      name: 'Studio',
      sessionName: 'Atlas Studio',
      sessionId: 'studio',
      groupDisplay: 'folder',
      spaceId: 'default',
      url: 'about:blank',
      icon: '',
    },
  ];
  const seed = async (apps, selectedId) => {
    await run(
      `localStorage.setItem('user_apps',${JSON.stringify(JSON.stringify(apps))});localStorage.setItem('user_last_app_id',${JSON.stringify(selectedId)});localStorage.setItem('kudiumbrowser-active-space','default');localStorage.setItem('kudiumbrowser-spaces',${JSON.stringify(JSON.stringify([{ id: 'default', name: 'Personal', color: 'iris', folders: [{ id: 'reading', name: 'Reading' }], selectedAppId: selectedId }]))});undefined`,
    );
    const loaded = new Promise((resolve) =>
      main.webContents.once('did-finish-load', resolve),
    );
    main.reload();
    await loaded;
    await wait(650);
  };
  const send = (suffix) =>
    main.webContents.send('browser-tab-request', {
      action: 'open-external',
      url: url + '/' + suffix,
    });
  const saved = () => run("JSON.parse(localStorage.getItem('user_apps'))");
  const dialog = "document.querySelector('.open-in-dialog')";
  const remember = "document.getElementById('remember-link-group')";
  const rememberLabel = () =>
    run(`${remember}.closest('label').innerText.trim()`);
  const routes = () =>
    run(
      "window.electron.browser.preferences('get').then(p => p.linkRoutingRules || [])",
    );
  const showing = () => run('!!' + dialog);
  const until = async (predicate, label) => {
    for (let i = 0; i < 80; i++) {
      if (await predicate()) return;
      await wait(50);
    }
    console.error(
      'Picker status',
      (await saved()).map((t) => t.id),
      await run(
        `[${dialog}?.innerText,document.activeElement.outerHTML.slice(0,130)]`,
      ),
    );
    throw new Error('Timeout waiting for ' + label);
  };
  const capture = async (name) => {
    await wait(180);
    assert(
      await run(
        `(()=>{const d=${dialog},r=d.getBoundingClientRect(),f=d.querySelector('footer').getBoundingClientRect();return r.left>=0 && r.right<=innerWidth+1 && f.bottom<=innerHeight && d.scrollWidth<=d.clientWidth+1;})()`,
      ),
      name,
    );
    fs.writeFileSync(
      path.join(out, 'open-in-' + name + '.png'),
      (await main.capturePage()).toPNG(),
    );
  };
  const key = async (keyCode) => {
    main.webContents.sendInputEvent({ type: 'keyDown', keyCode });
    if (keyCode === 'Enter')
      main.webContents.sendInputEvent({ type: 'char', keyCode: '\r' });
    main.webContents.sendInputEvent({ type: 'keyUp', keyCode });
    await wait(120);
  };
  const query = async (text) => {
    await run(
      `(()=>{const field=${dialog}.querySelector('input');field.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,${JSON.stringify(text)});field.dispatchEvent(new Event('input',{bubbles:true}));})()`,
    );
    await wait(90);
  };
  const choose = async (index) =>
    run(`document.getElementById('open-in-option-${index}').click();undefined`);
  await seed(fixture, 'work-tab');
  send('external-one');
  send('external-two');
  await until(showing, 'group picker');
  await wait(200);
  assert.equal((await saved()).length, fixture.length);
  assert(await run("document.activeElement.matches('.open-in-dialog input')"));
  assert.equal(await rememberLabel(), 'Always open in Research');
  assert.equal(await run(`${remember}.getAttribute('aria-checked')`), 'false');
  assert.deepEqual(
    await run(
      "[...document.querySelectorAll('.open-in-dialog strong')].map(el=>el.textContent)",
    ),
    ['Research', 'Quick tabs', 'Design', 'Atlas Studio'],
  );
  for (const theme of ['light', 'dark'])
    for (const width of [960, 400]) {
      main.setSize(width, width === 400 ? 500 : 720);
      await run(
        `document.querySelectorAll('.radix-themes').forEach(el=>{el.classList.remove('light','dark');el.classList.add('${theme}');});undefined`,
      );
      await capture(theme + '-' + width);
    }
  const point = await run(
    "(()=>{const r=document.getElementById('open-in-option-2').getBoundingClientRect();return {x:Math.round(r.x+35),y:Math.round(r.y+20)}})()",
  );
  main.webContents.sendInputEvent({ type: 'mouseMove', ...point });
  await capture('hover');
  main.webContents.sendInputEvent({ type: 'mouseMove', x: 0, y: 0 });
  await key('Tab');
  await run(
    "document.querySelector('.open-in-dialog .command-dismiss').focus();undefined",
  );
  assert(
    await run(
      "document.activeElement.matches('.open-in-dialog .command-dismiss:focus-visible')",
    ),
  );
  await capture('focus');
  await query('missing');
  await capture('empty');
  await query('@research');
  await capture('filtered');
  await key('Enter');
  await until(
    async () => (await saved()).length === 4 && (await showing()),
    'second choice',
  );
  await wait(180);
  assert(
    await run(
      "document.activeElement.matches('.open-in-dialog input') && !document.activeElement.value",
    ),
  );
  await choose(0);
  await until(
    async () => (await saved()).length === 5 && !(await showing()),
    'queue completion',
  );
  for (const tab of (await saved()).slice(3)) {
    assert.equal(tab.sessionId, 'work-group');
    assert.equal(tab.sessionProfileId, 'shared-login');
    assert.equal(tab.sessionIconEmoji, '📚');
    assert.equal(tab.folderId, 'reading');
    assert.equal(tab.pinned, true);
    assert.equal(tab.sessionSlug, 'research');
  }
  send('external-one');
  await until(showing, 'exact duplicate choice');
  await choose(0);
  await wait(300);
  assert.equal(
    (await saved()).length,
    5,
    'Reuse a matching tab in the chosen group',
  );
  send('cancel');
  await until(showing, 'cancellable link');
  await key('Escape');
  await until(async () => !(await showing()), 'cancel');
  assert.equal((await saved()).length, 5);
  main.webContents.send('browser-tab-request', {
    action: 'open-external',
    url: 'javascript:alert(1)',
  });
  await wait(120);
  assert.equal((await saved()).length, 5);
  assert(!(await showing()));
  await seed([fixture[0], fixture[2]], 'studio');
  send('unique?q=1#message');
  await until(async () => (await saved()).length === 3, 'unique host');
  assert(!(await showing()));
  assert.equal((await saved())[2].sessionId, 'work-group');
  assert.equal((await saved())[2].url, url + '/unique?q=1#message');
  const lock = (action) =>
    run(
      `window.electron.groupLocks.request({action:'${action}',groupId:'work-group'})`,
    );
  await lock('protect');
  await wait(200);
  const baseline = authCalls();
  send('locked');
  await until(showing, 'locked group choice');
  assert.equal(
    authCalls(),
    baseline,
    'Never request authentication automatically',
  );
  await query('@research');
  assert(
    await run(
      "document.getElementById('open-in-option-0').innerText.includes('Locked')",
    ),
  );
  cancelAuth(true);
  const beforeCancel = await routes();
  await run(`${remember}.click();undefined`);
  await choose(0);
  await until(
    () => run("!!document.querySelector('.open-in-dialog [role=alert]')"),
    'unlock cancelled',
  );
  assert.equal((await saved()).length, 3);
  assert.deepEqual(
    await routes(),
    beforeCancel,
    'Cancelled unlock cannot save a rule',
  );
  assert(
    !(await run(
      "document.querySelector('.open-in-dialog [role=alert]').textContent.includes('browser-group-lock')",
    )),
  );
  await capture('error');
  await run(`${remember}.click();undefined`);
  cancelAuth(false);
  holdAuth();
  await choose(0);
  await until(() => authCalls() === baseline + 2, 'unlock pending');
  assert(
    await run(
      "document.querySelector('.open-in-dialog [role=status]').getBoundingClientRect().width>0",
    ),
  );
  await capture('pending');
  releaseAuth();
  await until(
    async () => !(await showing()) && (await saved()).length === 4,
    'unlock and open',
  );
  assert.equal((await saved()).at(-1).sessionId, 'work-group');
  await lock('unprotect');
  await seed([], '');
  send('empty-one');
  send('empty-two');
  await until(showing, 'new group choice');
  await key('Down');
  assert.equal(await rememberLabel(), 'Always open in the new group');
  await run(`${remember}.click();undefined`);
  await choose(1);
  await until(async () => (await saved()).length === 2, 'cold-start links');
  const apps = await saved();
  assert.equal(
    (await routes())[0].groupId,
    JSON.stringify([apps[0].sessionId, 'default']),
  );
  assert.equal(
    apps[0].sessionId,
    apps[1].sessionId,
    'Cold-start burst creates one group',
  );
  await seed(fixture, 'work-tab');
  send('quick');
  await until(showing, 'quick choice');
  await key('Down');
  assert(await run(`${remember}.disabled`));
  await capture('quick-disabled');
  await key('Enter');
  await until(
    async () =>
      run(
        "JSON.parse(localStorage.getItem('kudiumbrowser-quick-tabs')||'[]').some(t=>t.url.endsWith('/quick'))",
      ),
    'quick tab',
  );
  assert.equal((await saved()).length, 3);
  send('remember');
  await until(showing, 'save rule');
  await query('@design');
  assert.equal(await rememberLabel(), 'Always open in Design');
  await key('Tab');
  assert(await run(`document.activeElement === ${remember}`));
  await key('Space');
  assert.equal(await run(`${remember}.getAttribute('aria-checked')`), 'true');
  for (const theme of ['light', 'dark'])
    for (const width of [960, 400]) {
      main.setSize(width, width === 400 ? 500 : 720);
      await run(
        `document.querySelectorAll('.radix-themes').forEach(el=>{el.classList.remove('light','dark');el.classList.add('${theme}');});undefined`,
      );
      await capture('always-' + theme + '-' + width);
    }
  await key('Enter');
  await until(async () => !(await showing()), 'saved rule');
  const [rule] = await routes();
  assert.equal(rule.hostname, new URL(url).hostname);
  assert.equal(rule.includeSubdomains, false);
  assert.equal(rule.groupId, JSON.stringify(['other-group', 'default']));
  send('routed');
  await until(async () => (await saved()).length === 5, 'configured route');
  assert.equal((await saved()).at(-1).sessionId, 'other-group');
  assert(!(await showing()));
};
