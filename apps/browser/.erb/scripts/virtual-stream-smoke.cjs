// Run only for an explicitly selected, running virtual device. Measure the
// production receiver in memory without opening an app or persisting frames.
const { app, nativeImage } = require('electron');
const fs = require('fs'),
  path = require('path'),
  os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-stream-test-'));
app.setPath('userData', tmp);
const outfile = path.join(tmp, 'test.cjs');
require('esbuild').buildSync({
  entryPoints: ['src/main/deviceBridge.ts'],
  bundle: true,
  platform: 'node',
  external: ['electron'],
  outfile,
});
const { LocalDeviceBridge } = require(outfile);
app.whenReady().then(async () => {
  const b = new LocalDeviceBridge(),
    s = AbortSignal.timeout(25000);
  let result = 1;
  try {
    const devices = (await b.list(s)).filter(
      (d) =>
        !d.stopped && d.kind === process.argv.at(-1) && d.kind !== 'device',
    );
    if (devices.length !== 1)
      throw Error('Expected exactly one running target of this kind.');
    b.active = b.targets.find((t) => t.id === devices[0].id);
    const start = performance.now();
    let first = 0,
      count = 0,
      changes = 0,
      prev;
    let end = s;
    const windows = [];
    while (performance.now() - start < 14000) {
      const next = b.videoFrame(end);
      if (!next) {
        await new Promise((r) => setTimeout(r, 25));
        continue;
      }
      const image = await next.catch((e) => {
        if (!end.aborted) throw e;
      });
      if (!image) break;
      if (!first) {
        first = performance.now();
        end = AbortSignal.timeout(9000);
        const size = nativeImage.createFromBuffer(Buffer.from(image)).getSize();
        if (!size.width) throw Error('No image');
        console.log(
          'First frame',
          new Uint8Array(image)[0] === 137 ? 'PNG' : 'JPEG',
          size,
          Math.round(first - start),
          'ms',
        );
      }
      count++;
      if (!prev || !Buffer.from(prev).equals(Buffer.from(image))) {
        changes++;
        const sec = Math.floor((performance.now() - first) / 1000);
        windows[sec] = (windows[sec] || 0) + 1;
      }
      prev = image;
      if (performance.now() - first > 9000) break;
    }
    console.log('changed frames per second', windows);
    console.log(
      'frames',
      count,
      'distinct transitions',
      changes,
      'seconds',
      first ? Math.round((performance.now() - first) / 100) / 10 : 0,
    );
    if (count && b.stream?.live) result = 0;
  } catch (e) {
    console.log(e.message);
  } finally {
    await b.close();
    fs.rmSync(tmp, { recursive: true, force: true });
    app.exit(result);
  }
});
