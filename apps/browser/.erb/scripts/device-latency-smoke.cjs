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
  stdin: {
    contents: `export { LocalDeviceBridge } from './src/main/deviceBridge';
               export { usbPacket } from './src/components/UI/USBPreview';`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'node',
  external: ['electron'],
  outfile,
});
const { LocalDeviceBridge, usbPacket } = require(outfile);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
app.whenReady().then(async () => {
  const compare = process.argv.includes('--compare');
  const bridge = new LocalDeviceBridge(),
    signal = AbortSignal.timeout(compare ? 300000 : 125000);
  let code = 1,
    live = true,
    updates = 0,
    lastChange = 0,
    changed,
    last;
  try {
    const name = process.argv.at(-1);
    const ios = name === '--iphone';
    if (compare && !ios) throw Error('Use --compare --iphone');
    const devices = (await bridge.list(signal)).filter(
      (p) =>
        !p.stopped &&
        (ios
          ? p.kind === 'device' && p.platform === 'ios'
          : p.kind === 'emulator' && p.name === name),
    );
    if (devices.length !== 1) throw Error('Expected a single matching device.');
    if (ios && devices[0].connection !== 'usb')
      throw Error('Expected a wired iPhone.');
    await bridge.open(devices[0], signal);
    const previewStart = performance.now();
    const pump = async () => {
      while (live && !signal.aborted) {
        const frame = await bridge.videoFrame(signal, ios ? 'jpeg' : undefined);
        if (!frame) {
          await wait(10);
          continue;
        }
        if (!last)
          console.log(
            'First native frame (ms)',
            Math.round(performance.now() - previewStart),
          );
        const packet = ios ? usbPacket(frame) : undefined;
        const img = nativeImage
          .createFromBuffer(Buffer.from(packet?.data ?? frame))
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
            changed?.(performance.now(), packet?.timing);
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
    // The old and new paths share the same pan implementation. Alternate
    // the wheel mode within each round and use pans as the control.
    const schedule = compare
      ? Array.from({ length: 8 }, (_, round) => {
          const order =
            round % 2 ? ['current', 'previous'] : ['previous', 'current'];
          return order.flatMap((variant) =>
            (round % 4 < 2 ? [false, true] : [true, false]).map((direct) => ({
              variant,
              direct,
              round,
            })),
          );
        }).flat()
      : [false, true, true, false].map((direct) => ({ direct }));
    for (const { direct, variant, round } of schedule) {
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
        let first, preview;
        changed = (now, timing) => {
          if (first !== undefined) return;
          first = Math.round(now - start);
          if (timing) {
            const { capture, queue, encode, transport, received } = timing;
            preview = {
              capture,
              queue,
              encode,
              transport,
              decodeAndCompare: Math.round(now - received),
            };
          }
        };
        try {
          if (ios && direct) {
            const direction = up ? 'down' : 'up';
            if (variant === 'previous')
              await bridge.input({ direction }, signal);
            else {
              if (compare && !bridge.geometry.wheelPath(direction))
                throw Error('Missing portrait geometry');
              await bridge.scroll(direction, signal);
            }
          } else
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
        const row = {
          method,
          variant,
          round,
          up,
          ack,
          first,
          preview,
          updates: updates - before,
        };
        console.log(JSON.stringify(row));
        rows.push(row);
        if (
          compare &&
          rows.length >= 2 &&
          first === undefined &&
          rows.at(-2).first === undefined
        )
          throw Error('No movement in two consecutive gestures.');
      }
    }
    if (rows.some((r) => r.first === undefined))
      throw Error('No visible change in one or more scrolls.');
    if (compare) {
      for (const method of ['pan', 'scroll']) {
        for (const variant of ['previous', 'current']) {
          const times = rows
            .filter((r) => r.method === method && r.variant === variant)
            .map((r) => r.first)
            .sort((a, b) => a - b);
          const n = times.length;
          console.log(
            'Summary',
            JSON.stringify({
              method,
              variant,
              n,
              min: times[0],
              median: (times[n / 2 - 1] + times[n / 2]) / 2,
              p90: times[Math.ceil(0.9 * n) - 1],
              under100: times.filter((t) => t < 100).length,
            }),
          );
        }
      }
    }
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
