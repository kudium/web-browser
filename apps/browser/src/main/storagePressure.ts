import { app, BrowserWindow, shell, type WebContents } from 'electron';
import fs from 'fs/promises';
import { showAppToast } from './appToast';
import { onStoragePressure } from './storagePressureEvents';

export type DiskSpace = { available: number; total: number };
const GiB = 1024 ** 3;
export function storageThreshold(space: DiskSpace) {
  return Math.min(GiB, space.total * 0.01);
}
export function isSiteQuotaError(message: string) {
  return /\bQuotaExceededError\b/.test(message.slice(0, 2048));
}
/** Event-driven, coalesced reads and one warning per episode with recovery hysteresis. */
export function createStoragePressureCheck(
  read: (directory?: string) => Promise<DiskSpace | undefined>,
  notify: () => void,
  now = Date.now,
) {
  let busy = false,
    disposed = false,
    alerted = false,
    lastRead = -Infinity;
  return {
    full() {
      if (disposed || alerted) return;
      alerted = true;
      notify();
    },
    async check(force = false, directory?: string) {
      if (disposed || busy || (!force && now() - lastRead < 5 * 60000)) return;
      busy = true;
      lastRead = now();
      try {
        const space = await read(directory);
        if (
          disposed ||
          !space ||
          !Number.isFinite(space.available) ||
          !Number.isFinite(space.total) ||
          space.total <= 0 ||
          space.available < 0
        )
          return;
        const threshold = storageThreshold(space);
        if (space.available > threshold * 2) alerted = false;
        if (space.available <= threshold && !alerted) {
          alerted = true;
          notify();
        }
      } catch {
        /* An unavailable volume is not proof of a full disk. */
      } finally {
        busy = false;
      }
    },
    dispose() {
      disposed = true;
    },
  };
}

async function readDiskSpace(directory = app.getPath('userData')) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fs
        .statfs(directory)
        .then((s) => ({
          available: s.bavail * s.bsize,
          total: s.blocks * s.bsize,
        })),
      new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), 2000);
        timer.unref();
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Registered once per workspace; no page probes, storage scans or polling. */
export function registerStoragePressure(owner: BrowserWindow) {
  let disposed = false;
  const cleanups = new Set<() => void>();
  const watched = new WeakSet<WebContents>();
  const quotaNotices = new Map<string, number>();
  const live = () => !disposed && !owner.isDestroyed();
  const monitor = createStoragePressureCheck(readDiskSpace, () => {
    if (!live()) return;
    void showAppToast(owner, {
      id: 'device-storage-pressure',
      title: 'Free up space to continue',
      message:
        'Device storage is low or its quota has been reached. Downloads and saving data may fail until you free space.',
      type: 'warn',
      durationMs: 20000,
      action: {
        label:
          process.platform === 'linux'
            ? 'Open home folder'
            : 'Storage settings',
        run: async () => {
          if (!live()) return;
          if (process.platform === 'darwin')
            await shell.openExternal(
              'x-apple.systempreferences:com.apple.settings.Storage',
            );
          else if (process.platform === 'win32')
            await shell.openExternal('ms-settings:storagesense');
          else await shell.openPath(app.getPath('home'));
        },
      },
    }).catch(() => {});
  });
  const focus = () => {
    if (live()) void monitor.check();
  };
  owner.on('focus', focus);
  const stop = onStoragePressure((signal) => {
    // A single focused workspace presents global write/download errors.
    if (!live() || !owner.isFocused()) return;
    if (signal.kind === 'full') monitor.full();
    else void monitor.check(true, signal.directory);
  });
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    monitor.dispose();
    stop();
    owner.removeListener('focus', focus);
    for (const cleanup of cleanups) cleanup();
    cleanups.clear();
    quotaNotices.clear();
  };
  owner.once('closed', dispose);
  void monitor.check();
  return {
    watch(contents: WebContents) {
      if (!live() || contents.isDestroyed() || watched.has(contents)) return;
      watched.add(contents);
      const listener = (
        event: Electron.Event<Electron.WebContentsConsoleMessageEventParams>,
      ) => {
        if (
          !live() ||
          contents.isDestroyed() ||
          !contents.isFocused() ||
          event.level !== 'error' ||
          !isSiteQuotaError(event.message)
        )
          return;
        let origin: string, host: string;
        try {
          const url = new URL(contents.getURL());
          if (!['https:', 'http:'].includes(url.protocol)) return;
          origin = url.origin;
          host = url.host.slice(0, 150);
        } catch {
          return;
        }
        const now = Date.now();
        if (now - (quotaNotices.get(origin) ?? -Infinity) < 10 * 60000) return;
        if (quotaNotices.size >= 32)
          quotaNotices.delete(quotaNotices.keys().next().value!);
        quotaNotices.set(origin, now);
        void monitor.check();
        void showAppToast(owner, {
          id: 'site-storage-pressure',
          title: 'Site storage limit reached',
          message: `${host} reported that it could not store more data. Free disk space or review stored site data. Nothing was deleted automatically.`,
          type: 'warn',
          durationMs: 20000,
          action: {
            label: 'Manage site data',
            run: () => {
              if (live() && !owner.webContents.isDestroyed())
                owner.webContents.send('browser-shortcut', 'preferences');
            },
          },
        }).catch(() => {});
      };
      const cleanup = () => {
        if (!contents.isDestroyed()) {
          contents.removeListener('console-message', listener);
          contents.removeListener('destroyed', cleanup);
        }
        cleanups.delete(cleanup);
      };
      contents.on('console-message', listener);
      contents.once('destroyed', cleanup);
      cleanups.add(cleanup);
    },
    dispose,
  };
}
