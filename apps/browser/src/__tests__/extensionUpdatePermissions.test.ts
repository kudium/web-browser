import { addedExtensionPermissions } from '../main/extensionUpdatePermissions';

it('compares required access separately from runtime grants', () => {
  const before = {
    permissions: ['tabs', 'storage'],
    host_permissions: ['https://*.example.org/*'],
    optional_permissions: ['cookies'],
    optional_host_permissions: ['https://mail.test/*'],
  };
  const reduced = {
    permissions: ['storage', 'alarms'],
    host_permissions: ['https://mail.example.org/*'],
    optional_permissions: ['history'],
    optional_host_permissions: ['<all_urls>'],
  };
  expect(addedExtensionPermissions(before, reduced)).toEqual([]);
  expect(
    addedExtensionPermissions(before, {
      permissions: ['tabs', 'cookies', 'clipboardRead', 'unknownApi'],
      host_permissions: [
        'https://mail.test/*',
        '*://*.example.org/*',
        '<all_urls>',
      ],
    }),
  ).toEqual([
    'cookies',
    'clipboardRead',
    'unknownApi',
    'https://mail.test/*',
    '*://*.example.org/*',
    '<all_urls>',
  ]);
});

it('recognizes changes to the pages and frames a content script can read', () => {
  const script = {
    matches: ['https://*.example.org/docs/*'],
    exclude_matches: ['https://private.example.org/*'],
  };
  const before = { content_scripts: [script] };
  const narrower = {
    ...script,
    matches: ['https://www.example.org/docs/intro/*'],
  };
  expect(
    addedExtensionPermissions(before, { content_scripts: [narrower] }),
  ).toEqual([]);
  for (const addition of [
    { exclude_matches: [] },
    { all_frames: true },
    { match_about_blank: true },
    { world: 'MAIN' },
    { matches: ['https://*.example.org/*'] },
  ]) {
    const after = { ...script, ...addition };
    expect(
      addedExtensionPermissions(before, { content_scripts: [after] }),
    ).toEqual(after.matches);
  }
});
