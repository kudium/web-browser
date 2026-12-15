type MediaLogger = {
  info(...values: unknown[]): void;
  warn(...values: unknown[]): void;
};

export interface WidevineComponents {
  WIDEVINE_CDM_ID: string;
  whenReady(required: string[]): Promise<unknown>;
  status(): Record<string, { version?: string; status?: string }>;
}
export type ProtectedMediaStatus = {
  state: 'unavailable' | 'initializing' | 'ready' | 'failed' | 'timed-out';
  version?: string;
};

/** One component installation per application, independent of website sessions. */
export function createProtectedMedia(
  components: WidevineComponents | undefined,
  logger: MediaLogger,
  deadlineMs = 30000,
) {
  let status: ProtectedMediaStatus = { state: 'unavailable' };
  let started: Promise<ProtectedMediaStatus> | undefined;
  const start = (): Promise<ProtectedMediaStatus> => {
    if (started) return started;
    if (!components) return Promise.resolve(status);
    status = { state: 'initializing' };
    // Start in the background. A failed download must never hold up browser UI.
    started = new Promise((resolve) => {
      const timer = setTimeout(() => {
        status = { state: 'timed-out' };
        logger.warn(
          'Protected media initialization timed out; browsing remains available.',
        );
        resolve(status);
      }, deadlineMs);
      timer.unref?.();
      Promise.resolve()
        .then(() => components.whenReady([components.WIDEVINE_CDM_ID]))
        .then(() => {
          clearTimeout(timer);
          status = {
            state: 'ready',
            version: components.status()[components.WIDEVINE_CDM_ID]?.version,
          };
          logger.info(
            'Protected media component ready',
            status.version || 'unknown version',
          );
          resolve(status);
        })
        .catch(() => {
          clearTimeout(timer);
          status = { state: 'failed' };
          logger.warn(
            'Protected media initialization failed; browsing remains available.',
          );
          resolve(status);
        });
    });
    return started;
  };
  return { start, status: () => ({ ...status }) };
}

let runtime: ReturnType<typeof createProtectedMedia> | undefined;
export function startProtectedMedia() {
  if (!runtime) {
    // Stock Electron typings do not include the ECS extension. Never emulate a CDM.
    const { components } = require('electron') as {
      components?: WidevineComponents;
    };
    const log = require('electron-log') as MediaLogger;
    runtime = createProtectedMedia(components, log);
  }
  return runtime.start();
}
