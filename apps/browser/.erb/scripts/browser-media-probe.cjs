// Runtime capability probe, not certification of any streaming provider.
// Launch through run-browser-media-probe.cjs so the parent cleans up after exit.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { app, BrowserWindow, components } = require('electron');

const profile = process.env.KUDIUM_MEDIA_PROFILE;
if (!profile) throw new Error('Launch using run-browser-media-probe.cjs');
app.setPath('userData', profile);
app.setPath('sessionData', profile);
const output = process.env.KUDIUM_MEDIA_OUTPUT;
let server;
const windows = [];
const report = {
  runtime: {
    electron: process.versions.electron,
    chromium: process.versions.chrome,
    platform: process.platform,
    architecture: process.arch,
  },
  componentApi: !!components,
  componentInitialization: 'not-requested',
  sessions: [],
  limitation:
    'EME access and MediaKeys creation do not verify decryption, VMP, provider acceptance or playback resolution.',
};

function finish(code) {
  windows.forEach((window) => {
    if (!window.isDestroyed()) window.destroy();
  });
  server?.close();
  if (output) {
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n');
  }
  console.log(
    JSON.stringify(
      {
        runtime: report.runtime,
        componentInitialization: report.componentInitialization,
        sessions: report.sessions.map(({ partition, keySystems }) => ({
          partition,
          keySystems: keySystems.map(({ keySystem, codec, supported }) => ({
            keySystem,
            codec,
            supported,
          })),
        })),
        playback: report.playback,
        error: report.error,
      },
      null,
      2,
    ),
  );
  app.exit(code);
}
const watchdog = setTimeout(() => {
  report.error = 'Probe exceeded its 90 second deadline';
  finish(1);
}, 90000);

// Executed only inside an isolated, sandboxed local document.
async function probe() {
  const video = document.createElement('video');
  const codecs = {
    vp9: 'video/webm; codecs="vp9"',
    h264: 'video/mp4; codecs="avc1.42E01E"',
    aac: 'audio/mp4; codecs="mp4a.40.2"',
    opus: 'audio/webm; codecs="opus"',
  };
  const result = {
    secureContext: isSecureContext,
    eme: typeof navigator.requestMediaKeySystemAccess === 'function',
    codecs: Object.fromEntries(
      Object.entries(codecs).map(([key, type]) => [
        key,
        {
          canPlayType: video.canPlayType(type),
          mediaSource: MediaSource.isTypeSupported(type),
        },
      ]),
    ),
    keySystems: [],
  };
  for (const keySystem of ['org.w3.clearkey', 'com.widevine.alpha']) {
    for (const [codec, contentType] of Object.entries(codecs).filter(([key]) =>
      ['vp9', 'h264'].includes(key),
    )) {
      const entry = { keySystem, codec, supported: false };
      let timer;
      try {
        await Promise.race([
          (async () => {
            const access = await navigator.requestMediaKeySystemAccess(
              keySystem,
              [
                {
                  initDataTypes: [codec === 'vp9' ? 'webm' : 'cenc'],
                  videoCapabilities: [{ contentType }],
                  distinctiveIdentifier: 'not-allowed',
                  persistentState: 'not-allowed',
                  sessionTypes: ['temporary'],
                },
              ],
            );
            const keys = await access.createMediaKeys();
            await video.setMediaKeys(keys);
            await video.setMediaKeys(null);
            entry.configuration = access.getConfiguration();
          })(),
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(new Error('Key system probe timed out')),
              6000,
            );
          }),
        ]);
        entry.supported = true;
      } catch (error) {
        entry.error = { name: error.name, message: error.message };
      } finally {
        clearTimeout(timer);
      }
      result.keySystems.push(entry);
    }
  }
  return result;
}

(async () => {
  await app.whenReady();
  if (process.argv.includes('--initialize-widevine')) {
    if (!components)
      throw new Error('This runtime has no Castlabs components API');
    const entry = path.join(profile, 'protected-media.cjs');
    require('esbuild').buildSync({
      entryPoints: [path.resolve(__dirname, '../../src/main/protectedMedia.ts')],
      bundle: true, platform: 'node', external: ['electron'], outfile: entry,
    });
    const status = await require(entry).startProtectedMedia();
    report.componentInitialization = status.state;
    if (status.state !== 'ready') throw new Error(`Production Widevine initialization ${status.state}`);
    report.components = components.status();
  }
  server = http.createServer((_request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; script-src 'none'",
    );
    response.end('<!doctype html><title>Kudium media capability probe</title>');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  for (const partition of ['media-group-a', 'media-group-b', 'media-private']) {
    const window = new BrowserWindow({
      show: false,
      webPreferences: {
        partition,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    windows.push(window);
    window.webContents.session.setPermissionCheckHandler(() => false);
    window.webContents.session.setPermissionRequestHandler(
      (_contents, _permission, callback) => callback(false),
    );
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    await window.loadURL(`http://127.0.0.1:${server.address().port}/`);
    report.sessions.push({
      partition,
      ...(await window.webContents.executeJavaScript(
        `(${probe.toString()})()`,
      )),
    });
  }
  if (process.argv.includes('--widevine-playback')) {
    // Explicit network test against Castlabs' public UAT sample, with no account.
    // It is never run by the default offline capability probe.
    const window = new BrowserWindow({
      show: false,
      webPreferences: {
        partition: 'media-public-uat',
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    windows.push(window);
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.session.setPermissionCheckHandler(() => false);
    window.webContents.session.setPermissionRequestHandler(
      (_contents, _permission, callback) => callback(false),
    );
    await window.loadURL('https://castlabs.github.io/wv-vmp-lab/');
    report.playback = await window.webContents
      .executeJavaScript(`new Promise(resolve => {
      const video = document.getElementById('video');
      const log = document.getElementById('logBox');
      const button = document.getElementById('loadContentBtn');
      if (!video || !log || !button) return resolve({ passed: false, error: 'Public UAT fixture changed' });
      let timer;
      const finish = (passed, error) => {
        clearTimeout(timer);
        video.removeEventListener('loadeddata', start);
        video.removeEventListener('timeupdate', progress);
        video.pause();
        resolve({ passed, error, currentTime: video.currentTime,
          decodedFrames: video.getVideoPlaybackQuality().totalVideoFrames,
          log: log.textContent.slice(0, 8000) });
      };
      const start = () => { video.muted = true; video.play().catch(error => finish(false, error.message)); };
      const progress = () => {
        if (video.currentTime >= 1 && video.getVideoPlaybackQuality().totalVideoFrames > 0) finish(true, null);
      };
      video.addEventListener('loadeddata', start);
      video.addEventListener('timeupdate', progress);
      timer = setTimeout(() => finish(false, 'UAT playback exceeded 30 second deadline'), 30000);
      document.getElementById('backendSelect').value = 'https://proxy.uat.widevine.com/proxy';
      button.click();
    })`);
  }
  clearTimeout(watchdog);
  finish(report.playback && !report.playback.passed ? 1 : 0);
})().catch((error) => {
  clearTimeout(watchdog);
  report.error = { name: error.name, message: error.message };
  finish(1);
});
