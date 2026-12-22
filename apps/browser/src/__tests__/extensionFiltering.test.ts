import { EventEmitter } from 'events';
import { attachExtensionFiltering } from '../main/extensionFiltering';
import { extensionManifestDocument } from '../main/sharedExtensionStorage';
import { addRequestRule } from '../main/requestRules';

jest.mock('../main/sharedExtensionStorage', () => ({
  extensionManifestDocument: jest.fn(),
}));

const firstId = 'a'.repeat(32);
const secondId = 'b'.repeat(32);
function fixture(preloaded = false) {
  let send: (details: unknown, done: (response: unknown) => void) => void;
  const extension = {
    id: firstId,
    manifest: {
      manifest_version: 3,
      permissions: ['declarativeNetRequest'],
      host_permissions: ['<all_urls>'],
    },
  };
  const extensions = Object.assign(new EventEmitter(), {
    getAllExtensions: () => (preloaded ? [extension] : []),
  });
  const target = {
    extensions,
    webRequest: {
      onBeforeRequest: (_: unknown, listener: typeof send) => {
        send = listener;
      },
    },
  } as any;
  addRequestRule(target, (details) => details.url.endsWith('/restricted'));
  attachExtensionFiltering(target);
  const request = (
    url = 'https://cdn.test/image',
    top = 'https://page.test/',
  ) =>
    new Promise((resolve) =>
      send(
        {
          resourceType: 'image',
          method: 'GET',
          url,
          webContents: {
            session: target,
            isDestroyed: () => false,
            getURL: () => top,
          },
        },
        resolve,
      ),
    );
  const load = (item = extension) =>
    extensions.emit('extension-loaded', {}, item);
  const unload = (item = extension) =>
    extensions.emit('extension-unloaded', {}, item);
  return { extension, load, unload, request };
}

afterEach(() => {
  jest.useRealTimers();
  jest.resetAllMocks();
});

it('only consults authorized filtering extensions on web pages and preserves browser denials', async () => {
  const { request, load, extension } = fixture();
  load({
    ...extension,
    manifest: { ...extension.manifest, permissions: ['storage'] },
  });
  load({
    ...extension,
    manifest: { ...extension.manifest, host_permissions: [] },
  });
  expect(await request()).toEqual({ cancel: false });
  load();
  expect(await request(undefined, 'chrome-extension://other/popup')).toEqual({
    cancel: false,
  });
  expect(await request('https://cdn.test/restricted')).toEqual({
    cancel: true,
  });
  expect(extensionManifestDocument).not.toHaveBeenCalled();
});

it('bounds matching and discards results after removal', async () => {
  jest.useFakeTimers();
  const { request, load, unload } = fixture();
  const executeJavaScript = jest.fn();
  let ready!: (value: any) => void;
  jest.mocked(extensionManifestDocument).mockReturnValue(
    new Promise((resolve) => {
      ready = resolve;
    }),
  );
  load();
  const slow = request();
  jest.advanceTimersByTime(500);
  expect(await slow).toEqual({ cancel: false });
  const pending = request();
  unload();
  expect(await pending).toEqual({ cancel: true });
  ready({
    webContents: {
      executeJavaScript,
      isDestroyed: () => false,
      getURL: () => `chrome-extension://${firstId}/manifest.json`,
    },
  });
  expect(await request()).toEqual({ cancel: false });
  expect(executeJavaScript).not.toHaveBeenCalled();
});

it('honors host scope for the page and resource, including WithHostAccess', async () => {
  const { request, load, extension } = fixture();
  jest.mocked(extensionManifestDocument).mockResolvedValue({
    webContents: {
      executeJavaScript: jest
        .fn()
        .mockResolvedValue({ matches: [{ action: 'block' }], page: [] }),
      isDestroyed: () => false,
      getURL: () => `chrome-extension://${firstId}/manifest.json`,
    } as any,
  });
  load({
    ...extension,
    manifest: {
      ...extension.manifest,
      permissions: ['declarativeNetRequestWithHostAccess'],
      host_permissions: ['https://*.example.org/*'],
    },
  });
  expect(await request('https://cdn.example.org/image')).toEqual({
    cancel: false,
  });
  expect(await request(undefined, 'https://example.org')).toEqual({
    cancel: false,
  });
  expect(extensionManifestDocument).not.toHaveBeenCalled();
  expect(
    await request('https://cdn.example.org/image', 'https://example.org'),
  ).toEqual({ cancel: true });
});

it('applies preexisting and newly loaded extensions independently and gives blocks precedence', async () => {
  const { request, load, unload, extension } = fixture(true);
  const second = { ...extension, id: secondId };
  jest
    .mocked(extensionManifestDocument)
    .mockImplementation(async (_, item) => ({
      webContents: {
        isDestroyed: () => false,
        getURL: () => `chrome-extension://${item.id}/manifest.json`,
        executeJavaScript: async (script: string) =>
          script.startsWith('chrome.runtime.getURL')
            ? `chrome-extension://${item.id}/empty.js`
            : {
                matches: [
                  {
                    action:
                      item.id === firstId
                        ? 'block'
                        : { extensionPath: '/empty.js' },
                  },
                ],
                page: [],
              },
      } as any,
    }));
  load(second);
  expect(await request()).toEqual({ cancel: true });
  unload(extension);
  expect(await request()).toEqual({
    redirectURL: `chrome-extension://${secondId}/empty.js`,
  });
  unload(second);
  expect(await request()).toEqual({ cancel: false });
});
