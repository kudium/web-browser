// node .erb/scripts/background-electron.cjs panel-marketplace-hooks-smoke.cjs --reels-only
const { nativeTheme } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs'),
  path = require('node:path');
exports.fixture = (root) => {
  const movie = path.join(root, 'reel.webm');
  require('node:child_process').execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=blue:s=160x240:d=0.65',
    '-c:v',
    'libvpx',
    movie,
  ]);
  const src =
    'data:video/webm;base64,' + fs.readFileSync(movie).toString('base64');
  return (
    'data:text/html,' +
    encodeURIComponent(
      '<style>body{margin:0}main{height:600px;overflow:auto;scroll-snap-type:y mandatory}video{display:block;height:600px;width:400px;scroll-snap-align:center}</style><main>' +
        ('<video muted playsinline src="' + src + '"></video>').repeat(3) +
        '</main>',
    )
  );
};
exports.check = async ({ currentView, source, click, until, pause }) => {
  const panel = (code) => currentView.webContents.executeJavaScript(code, true);
  const reel = (code) => source.webContents.executeJavaScript(code, true);
  const active = () =>
    panel(
      'document.querySelector("#toggle").getAttribute("aria-checked")==="true"',
    );
  const position = () => reel('document.querySelector("main").scrollTop');
  const choose = async (id, value) => {
    await panel(
      `(()=>{const n=document.getElementById("${id}");n.value="${value}";n.dispatchEvent(new Event("change"))})()`,
    );
    await until(
      () => panel('!document.querySelector("#toggle").disabled'),
      'configuration',
    );
    assert.equal(
      await panel(`document.getElementById("${id}").value`),
      String(value),
    );
  };
  const play = async (index) =>
    reel(`document.querySelectorAll("video")[${index}].play()`);
  const snap = async (name) => {
    await pause(150);
    assert(await panel('document.documentElement.scrollWidth<=innerWidth'));
    const out = process.env.KUDIUM_REELS_EVIDENCE;
    if (out) {
      fs.mkdirSync(out, { recursive: true });
      fs.writeFileSync(
        path.join(out, name + '.png'),
        (await currentView.webContents.capturePage()).toPNG(),
      );
    }
  };
  nativeTheme.themeSource = 'light';
  assert.equal(await active(), false);
  await play(0);
  await pause(900);
  assert.equal(await position(), 0);
  await snap('off');
  await click(currentView, 'toggle');
  await until(active, 'enable');
  await choose('minutes', 15);
  await choose('replay', 1);
  await play(0);
  await until(
    () =>
      panel('document.querySelector("#status").textContent.includes("Replay")'),
    'first replay',
  );
  assert.equal(await position(), 0);
  await until(async () => (await position()) >= 599, 'second play advances');
  assert.equal(
    await panel('document.querySelector("#count").textContent'),
    '1 reel watched',
  );
  await snap('light');
  nativeTheme.themeSource = 'dark';
  currentView.setBounds({ x: 860, y: 0, width: 248, height: 600 });
  await choose('replay', 0);
  await choose('delay', 1);
  currentView.webContents.focus();
  await panel('document.querySelector("#toggle").focus()');
  currentView.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab' });
  currentView.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab' });
  currentView.webContents.sendInputEvent({ type: 'mouseMove', x: 204, y: 30 });
  await until(()=>panel('document.activeElement.id==="replay" && document.activeElement.matches(":focus-visible")'),'keyboard focus');
  await snap('dark-focus');
  await play(1);
  await until(
    () =>
      panel(
        'document.querySelector("#status").textContent.includes("Waiting")',
      ),
    'pending',
  );
  await snap('waiting');
  await reel('document.dispatchEvent(new WheelEvent("wheel"))');
  await pause(1200);
  assert.equal(await position(), 600);
  await reel(
    'document.body.insertAdjacentHTML("beforeend",\'<div role="dialog"></div>\')',
  );
  await play(1);
  await pause(1900);
  assert.equal(await position(), 600);
  await reel('document.querySelector("[role=dialog]").remove()');
  await choose('replay', -1);
  assert(await panel('document.querySelector("#delay").disabled'));
  await play(1);
  await pause(1300);
  assert.equal(await position(), 600);
  await reel('document.querySelectorAll("video")[1].pause()');
  await choose('replay', 0);
  await play(1);
  await until(
    () =>
      panel(
        'document.querySelector("#status").textContent.includes("Waiting")',
      ),
    'pause test',
  );
  await reel(
    'document.querySelectorAll("video")[1].dispatchEvent(new Event("pointerdown",{bubbles:true}))',
  );
  await pause(1100);
  assert.equal(await position(), 600);
  await play(1);
  await until(async () => (await position()) >= 1199, 'delayed advance');
  await click(currentView, 'reset');
  await until(
    () => panel('document.querySelector("#count").textContent.startsWith("0")'),
    'reset',
  );
  await reel('const now=Date.now(); Date.now=()=>now+901000;void 0');
  await play(2);
  await until(async () => !(await active()), 'stop timer');
  await snap('timer');
  await reel('window.stopHook()');
  await click(currentView, 'toggle');
  await until(
    () => panel('!!document.querySelector("#error").textContent'),
    'unavailable hook',
  );
  await snap('error');
  console.log(
    'PASS Reels AutoScroll: native playback, replay, advance, manual scroll, dialog, loop, delay, reset and timer',
  );
};
