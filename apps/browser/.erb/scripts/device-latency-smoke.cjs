// Explicit opt-in benchmark for a named Android emulator or one USB iPhone in Settings.
// Frames are decoded in memory. No screen images or control labels are logged.
const { app, nativeImage } = require('electron');
const fs = require('fs'),
  os = require('os'),
  path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-latency-'));
app.setPath('userData', dir);
const outfile = path.join(dir, 'bridge.cjs');
require('esbuild').buildSync({
  entryPoints: ['src/main/deviceBridge.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron'],
  outfile,
});
const { LocalDeviceBridge } = require(outfile);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  const bridge = new LocalDeviceBridge(),
    signal = AbortSignal.timeout(125000);
  let code = 1,
    live = true,
    updates = 0,
    lastChange = 0,
    changed,
    last;
  try {
    const name = process.argv.at(-1);
    const ios = name === '--iphone';
    const devices = (await bridge.list(signal)).filter(
      (p) =>
        !p.stopped &&
        (ios
          ? p.kind === 'device' && p.platform === 'ios'
          : p.kind === 'emulator' && p.name === name),
    );
    if (devices.length !== 1) throw Error('Expected a single matching device.');
    await bridge.open(devices[0], signal);
    const previewStart = performance.now();
    const pump = async () => {
      while (live && !signal.aborted) {
        const frame = await bridge.videoFrame(signal);
        if (!frame) {
          await wait(10);
          continue;
        }
        if (!last)
          console.log(
            'First native frame (ms)',
            Math.round(performance.now() - previewStart),
          );
        const img = nativeImage
          .createFromBuffer(Buffer.from(frame))
          .resize({ width: 64 });
        const data = img.toBitmap();
        if (last && data.length === last.length) {
          let delta = 0;
          for (
            let i = 4 * Math.floor((data.length * 0.15) / 4);
            i < data.length * 0.85;
            i += 4
          )
            if (Math.abs(data[i] - last[i]) > 32) delta++;
          if (delta > 120) {
            lastChange = performance.now();
            updates++;
            changed?.(performance.now());
          }
        }
        last = data;
      }
    };
    void pump().catch((error) => {
      console.log('Preview failed', error.name);
      live = false;
    });
    if (ios) await bridge.prepareControls(signal);
    for (let i = 0; i < 240 && !last; i++) await wait(100);
    if (!bridge.stream?.live || !last) throw Error('No live preview');
    await wait(450);
    if (process.argv.includes('--startup-only')) {
      code = 0;
      return;
    }
    // Compare the two fallback transports without an automatic Hub takeover.
    bridge.hub?.close();
    const fast = bridge.androidInput;

    if (!ios && !fast?.viewport(bridge.geometry.displayedSize))
      throw Error('Android transport unavailable');
    const rows = [];
    for (const direct of [false, true, true, false]) {
      for (const up of [true, false]) {
        const deadline = performance.now() + 5000;
        while (
          performance.now() - lastChange < 400 &&
          performance.now() < deadline
        )
          await wait(40);
        if (performance.now() - lastChange < 400)
          throw Error('Preview still moving');
        const state = await bridge.current(['appstate'], signal);
        if (
          ios
            ? state.state !== 'runningForeground' ||
              state.appBundleId !== 'com.apple.Preferences'
            : state.package !== 'com.android.settings'
        )
          throw Error('Settings lost focus');
        bridge.androidInput = direct ? fast : undefined;
        if (!bridge.stream?.live) throw Error('Lost preview');
        const start = performance.now(),
          before = updates;
        let first;
        changed = (now) => {
          first ??= Math.round(now - start);
        };
        try {
          if (ios && direct) await bridge.scroll(up ? 'down' : 'up', signal);
          else
            await bridge.swipe(
              0.5,
              up ? 0.65 : 0.35,
              0.5,
              up ? 0.35 : 0.65,
              signal,
            );
        } finally {
          bridge.androidInput = fast;
        }
        const ack = Math.round(performance.now() - start);
        await wait(1050);
        changed = undefined;
        const method = ios
          ? direct
            ? 'scroll'
            : 'pan'
          : direct
            ? 'android-input'
            : 'agent-swipe';
        const row = { method, up, ack, first, updates: updates - before };
        console.log(JSON.stringify(row));
        rows.push(row);
      }
    }
    if (rows.some((r) => !r.first))
      throw Error('No visible change in one or more scrolls.');
    code = 0;
  } catch (error) {
    console.error(error.message);
  } finally {
    live = false;
    await bridge.close();
    fs.rmSync(dir, { recursive: true, force: true });
    app.exit(code);
  }
});
