const assert = require('node:assert/strict');
const http = require('node:http');

module.exports = async ({ web, main, agent, decode, url, wait }) => {
  // A different loopback port is a separate origin. Commit the intermediate
  // document before redirecting so Chromium actually applies its policy.
  const hits = [];
  const provider = http.createServer((req, res) => {
    const mode = req.url.slice(1);
    if (!['normal', 'isolated', 'noopener'].includes(mode)) return res.end();
    hits.push(mode);
    res.setHeader('Content-Type', 'text/html');
    if (mode === 'isolated')
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.end('<title>Identity provider</title>');
  });
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve));
  const until = async (fn) => {
    for (let i = 0; i < 100; i++) {
      const result = await fn();
      if (result) return result;
      await wait(40);
    }
    throw Error('Popup did not reach expected document');
  };
  const tabs = async () =>
    decode(await agent.callTool({ name: 'list_tabs', arguments: {} }));
  try {
    for (const mode of ['normal', 'isolated', 'noopener']) {
      const start = 'http://127.0.0.1:' + provider.address().port + '/' + mode;
      const finish = url + '/auth-return/' + mode;
      await web.executeJavaScript(
        `window.popupTest = window.open("${start}", "_blank", "${mode === 'noopener' ? 'noopener' : ''}");undefined`,
        true,
      );
      const popup = await until(
        () =>
          main.contentView.children.find(
            (v) => v.webContents?.getURL() === start,
          )?.webContents,
      );
      const initial = await until(async () =>
        (await tabs()).find((t) => t.url === start),
      );
      assert.equal(initial.openerTabId, 'personal-home');
      assert.equal(popup.session, web.session);
      const expected = mode === 'normal';
      console.log(
        'opener fixture',
        mode,
        'provider',
        !!popup.opener,
        await popup.executeJavaScript('!!window.opener'),
        initial.opener,
      );
      await popup.executeJavaScript(`location.replace("${finish}");undefined`);
      await until(
        () => popup.getURL() === finish && !popup.isLoadingMainFrame(),
      );
      const tab = await until(async () =>
        (await tabs()).find((t) => t.url === finish),
      );
      assert.equal(tab.id, initial.id);
      assert.equal(popup.session, web.session);
      const alive = await popup.executeJavaScript(
        '!!window.opener && !window.opener.closed',
      );
      console.log(
        'opener fixture',
        mode,
        'return',
        !!popup.opener,
        alive,
        tab.opener,
      );
      assert.equal(alive, expected);
      assert.equal(tab.opener.adopted, true);
      assert.equal(tab.opener.connected, expected);
      const read = decode(
        await agent.callTool({
          name: 'read_page',
          arguments: { tabId: tab.id },
        }),
      );
      assert.deepEqual(read.opener, tab.opener);
      if (mode === 'isolated') assert.equal(tab.opener.cause, 'coop');
      if (mode === 'noopener')
        assert.equal(tab.opener.cause, 'absent-at-creation');
      if (expected)
        assert(await web.executeJavaScript('popupTest && !popupTest.closed'));
      assert.equal(hits.filter((item) => item === mode).length, 1);
    }
    console.log('PASS popup adoption, cross-origin returns, COOP and noopener');
  } finally {
    provider.close();
  }
};
