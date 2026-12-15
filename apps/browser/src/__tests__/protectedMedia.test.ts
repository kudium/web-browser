import {
  createProtectedMedia,
  WidevineComponents,
} from '../main/protectedMedia';

const logger = () => ({ info: jest.fn(), warn: jest.fn() });
function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function components(promise: Promise<void>): WidevineComponents {
  return {
    WIDEVINE_CDM_ID: 'widevine',
    whenReady: jest.fn(() => promise),
    status: () => ({ widevine: { version: '4.10.test' } }),
  };
}
afterEach(() => jest.useRealTimers());

it('coalesces initialization across windows and sessions without awaiting UI startup', async () => {
  const pending = deferred();
  const api = components(pending.promise);
  const media = createProtectedMedia(api, logger());
  const first = media.start();
  expect(media.start()).toBe(first);
  expect(media.status().state).toBe('initializing');
  await Promise.resolve();
  expect(api.whenReady).toHaveBeenCalledTimes(1);
  expect(api.whenReady).toHaveBeenCalledWith(['widevine']);
  pending.resolve();
  expect(await first).toEqual({ state: 'ready', version: '4.10.test' });
});

it('bounds failed component installation and reports late completion without reinstalling', async () => {
  jest.useFakeTimers();
  const pending = deferred();
  const log = logger();
  const api = components(pending.promise);
  const media = createProtectedMedia(api, log, 100);
  const result = media.start();
  await jest.advanceTimersByTimeAsync(100);
  expect(await result).toEqual({ state: 'timed-out' });
  expect(log.warn).toHaveBeenCalledTimes(1);
  pending.resolve();
  await jest.advanceTimersByTimeAsync(0);
  expect(media.status().state).toBe('ready');
  expect(api.whenReady).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
});

it('contains component errors and does not install anything in unsupported runtimes', async () => {
  const log = logger();
  const media = createProtectedMedia(
    components(Promise.reject(new Error('network failure'))),
    log,
  );
  expect(await media.start()).toEqual({ state: 'failed' });
  expect(log.warn).toHaveBeenCalledTimes(1);
  expect(await createProtectedMedia(undefined, log).start()).toEqual({
    state: 'unavailable',
  });
});
