import type { Extension, Session } from 'electron';
import {
  attachExtensionPermissions,
  grantedHosts,
} from '../main/extensionPermissions';

function fixture() {
  const extension = {
    id: 'fixture',
    manifest: {
      permissions: ['storage'],
      optional_permissions: ['notifications'],
      host_permissions: ['https://required.example/*'],
      optional_host_permissions: ['https://*.optional.example/*'],
    },
  } as unknown as Extension;
  const initial = () => ({
    origins: extension.manifest.host_permissions,
    permissions: extension.manifest.permissions,
  });
  let record = initial();
  const handlers = new Map<string, { callback: (...args: any[]) => any }>();
  for (const key of ['getAll', 'contains', 'request', 'remove'])
    handlers.set('permissions.' + key, { callback: () => record });
  const session = {} as Session;
  const sendEvent = jest.fn();
  const requestPermissions = jest.fn().mockResolvedValue(true);
  attachExtensionPermissions({
    session,
    router: { handlers, sendEvent },
    store: { impl: { requestPermissions } },
  });
  const call = (key: string, data: unknown) =>
    handlers.get('permissions.' + key)!.callback({ extension }, data);
  return {
    extension,
    call,
    sendEvent,
    requestPermissions,
    hosts: () => grantedHosts(session, extension),
    reload: () => {
      record = initial();
    },
  };
}

const change = {
  origins: ['https://chat.optional.example/*'],
  permissions: ['notifications'],
};
it('grants only after approval, keeps manifest and profiles independent and sends scoped changes', async () => {
  const a = fixture(),
    b = fixture();
  expect(a.call('contains', change)).toBe(false);
  a.requestPermissions.mockResolvedValueOnce(false);
  expect(await a.call('request', change)).toBe(false);
  expect(a.sendEvent).not.toHaveBeenCalled();
  expect(await a.call('request', change)).toBe(true);
  expect(a.call('contains', change)).toBe(true);
  expect(b.call('contains', change)).toBe(false);
  expect(a.hosts()).toContain(change.origins[0]);
  expect(a.extension.manifest.host_permissions).not.toContain(
    change.origins[0],
  );
  expect(a.sendEvent).toHaveBeenCalledWith(
    'fixture',
    'permissions.onAdded',
    change,
  );
  expect(await a.call('request', change)).toBe(true);
  expect(a.requestPermissions).toHaveBeenCalledTimes(2);
  expect(a.call('remove', change)).toBe(true);
  expect(a.call('contains', change)).toBe(false);
  expect(a.hosts()).not.toContain(change.origins[0]);
  expect(a.sendEvent).toHaveBeenLastCalledWith(
    'fixture',
    'permissions.onRemoved',
    change,
  );
});
it('rejects undeclared origins and leaves required permissions intact', async () => {
  const a = fixture();
  await expect(
    a.call('request', { origins: ['https://notoptional.example/*'] }),
  ).rejects.toThrow('undeclared');
  expect(a.requestPermissions).not.toHaveBeenCalled();
  expect(a.call('remove', { permissions: ['storage'] })).toBe(false);
  expect(a.call('contains', { permissions: ['storage'] })).toBe(true);
});
it('drops a stale approval after reload', async () => {
  const a = fixture();
  const grant = a.call('request', change);
  a.reload();
  expect(await grant).toBe(false);
  expect(a.call('contains', change)).toBe(false);
  expect(a.sendEvent).not.toHaveBeenCalled();
});
