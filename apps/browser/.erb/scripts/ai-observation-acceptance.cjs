const assert = require('node:assert/strict');
module.exports = async ({ view, full, call }) => {
  const page = view.webContents;
  const read = () =>
    call(full, 'read_page', { tabId: 'page', format: 'compact' });
  await page.executeJavaScript(`
    document.body.insertAdjacentHTML('beforeend', '<section id="layerTest" tabindex="-1"><div role="dialog" style="position:fixed;inset:20%;background:white">Verify identity<div class="cf-turnstile" style="width:100px;height:32px"></div><button>Confirm identity</button></div><div role="alertdialog" style="opacity:0">Hidden problem</div><div role="dialog" style="position:fixed;inset:10%;z-index:10;background:white">Upload editor<button id="update">Continue editing</button></div></section>');
    document.querySelector('#update').onclick=()=>setTimeout(()=>document.querySelector('#update').textContent='Update complete',650);
    undefined`);
  const first = await read();
  console.log(
    'observation fixture',
    JSON.stringify([first.dialogs, first.text, first.documentId]),
  );
  assert.doesNotMatch(JSON.stringify(first), /Verify identity|Hidden problem/);
  assert(!first.verification);
  assert(first.text.includes('Upload editor'));
  assert.deepEqual(first.dialogs.map((d) => d.visibility).sort(), [
    'covered',
    'hidden',
    'visible',
  ]);
  assert(!first.elements.some((e) => e.label === 'Confirm identity'));
  const shot = await call(full, 'screenshot', { tabId: 'page' });
  assert(
    first.documentId &&
      shot.documentId === first.documentId &&
      shot.generation > first.generation,
  );
  const update = first.elements.find((e) => e.label === 'Continue editing');
  const clicked = await call(full, 'click', {
    tabId: 'page',
    snapshotId: first.snapshotId,
    elementId: update.id,
    then: 'diff',
  });
  assert.equal(clicked.effect, 'unverified');
  assert.equal(clicked.submissionVerified, false);
  assert.equal(clicked.documentId, first.documentId);
  assert.equal(clicked.targetSnapshotId, first.snapshotId);
  assert(
    clicked.generation > shot.generation &&
      clicked.observation.generation > clicked.generation,
    JSON.stringify(clicked),
  );
  assert.equal(clicked.observation.baseSnapshotId, first.snapshotId);
  assert.match(clicked.observation.hint, /sampled controls/);
  const later = await call(full, 'wait_until', {
    tabId: 'page',
    text: 'Update complete',
    timeoutMs: 3000,
  });
  assert(
    later.text.includes('Update complete') &&
      later.generation > clicked.observation.generation,
  );
  await page.executeJavaScript(
    "document.querySelector('.cf-turnstile').remove();document.getElementById('update').parentElement.remove();undefined",
  );
  const revealed = await read();
  assert(
    revealed.text.includes('Verify identity') &&
      !revealed.text.includes('Hidden problem'),
  );
  const target = revealed.elements.find((e) => e.label === 'Confirm identity');
  await page.executeJavaScript(
    "document.getElementById('layerTest').insertAdjacentHTML('beforeend','<div style=position:fixed;inset:0;background:white;z-index:20></div>');undefined",
  );
  const denied = await full.callTool({
    name: 'click',
    arguments: {
      tabId: 'page',
      snapshotId: revealed.snapshotId,
      elementId: target.id,
    },
  });
  assert(denied.isError, 'A covered dialog cannot accept a stale click');
  const loaded = new Promise((resolve) =>
    page.once('did-finish-load', resolve),
  );
  // Delay a real compositor result across a same-URL reload.
  const capture = page.capturePage;
  page.capturePage = async (...args) => {
    const image = await capture.apply(page, args);
    page.reload();
    await loaded;
    return image;
  };
  try {
    const stale = await full.callTool({
      name: 'screenshot',
      arguments: { tabId: 'page' },
    });
    assert(
      stale.isError && !stale.content.some((item) => item.type === 'image'),
    );
    assert.match(stale.content[0].text, /changed during observation/);
    await loaded;
  } finally {
    page.capturePage = capture;
  }
  const fresh = await call(full, 'click', {
    tabId: 'page',
    selector: 'css=button',
    then: 'diff',
  });
  assert.notEqual(fresh.documentId, first.documentId);
  assert(
    fresh.observation.elements && !fresh.observation.baseSnapshotId,
    JSON.stringify(fresh),
  );
  console.log(
    'PASS observation identity, covering, delayed changes, stale clicks and same-URL reload',
  );
};
