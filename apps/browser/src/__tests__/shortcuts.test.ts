import {
  defaultShortcuts,
  matchShortcut,
  validateShortcuts,
  bindingFromInput,
  exportShortcuts,
  importShortcuts,
  restoreShortcuts,
} from '../browser/shortcuts';
import { moveGroupToFolder, removeGroupFolder } from '../utils/sessionFolders';
import { IApp } from '../types';

it('toggles both sidebars with portable defaults and preserves saved custom bindings', () => {
  expect(matchShortcut({ key: 's', meta: true }, defaultShortcuts, true)).toBe(
    'sidebar'
  );
  expect(matchShortcut({ key: 'i', meta: true }, defaultShortcuts, true)).toBe(
    'ai-sidebar'
  );
  expect(
    matchShortcut({ key: 's', control: true }, defaultShortcuts, false)
  ).toBe('sidebar');
  expect(
    matchShortcut({ key: 'i', control: true }, defaultShortcuts, false)
  ).toBe('ai-sidebar');
  const legacy: Partial<typeof defaultShortcuts> = {
    ...defaultShortcuts,
    sidebar: ['Mod+Shift+KeyS'],
  };
  delete legacy['ai-sidebar'];
  expect(restoreShortcuts(legacy)).toEqual(defaultShortcuts);
  const custom = restoreShortcuts({
    ...legacy,
    sidebar: [],
    history: ['Mod+KeyI'],
    downloads: ['Mod+KeyS'],
  });
  expect(custom.sidebar).toEqual([]);
  expect(custom.history).toEqual(['Mod+KeyI']);
  expect(custom['ai-sidebar']).toEqual([]);
  expect(
    restoreShortcuts({ ...legacy, downloads: ['Mod+KeyS'] }).sidebar
  ).toEqual(['Mod+Shift+KeyS']);
  const file = JSON.parse(exportShortcuts(defaultShortcuts));
  delete file.bindings['ai-sidebar'];
  file.bindings.sidebar = ['Mod+Shift+KeyS'];
  expect(importShortcuts(JSON.stringify(file))).toEqual(defaultShortcuts);
});

it('matches shifted brackets, respects exact modifiers and platform-specific Mod', () => {
  expect(
    matchShortcut(
      { key: '{', code: 'BracketLeft', meta: true, shift: true },
      defaultShortcuts,
      true
    )
  ).toBe('back');
  expect(
    matchShortcut(
      { key: '}', code: 'BracketRight', meta: true, shift: true },
      defaultShortcuts,
      true
    )
  ).toBe('forward');
  expect(
    matchShortcut({ key: '[', control: true }, defaultShortcuts, false)
  ).toBe('back');
  expect(
    matchShortcut({ key: '[', control: true }, defaultShortcuts, true)
  ).toBeUndefined();
  expect(
    matchShortcut({ key: 'r', meta: true, alt: true }, defaultShortcuts, true)
  ).toBe('reload-options');
  expect(matchShortcut({ key: 'r' }, defaultShortcuts, true)).toBeUndefined();
  expect(
    bindingFromInput({ key: 'Tab', control: true, shift: true }, true)
  ).toBe('Control+Shift+Tab');
});
it('rejects conflicting, reserved, malformed and duplicate-modifier shortcuts', () => {
  expect(validateShortcuts(defaultShortcuts)).toEqual(defaultShortcuts);
  expect(validateShortcuts(defaultShortcuts, false)).toEqual(defaultShortcuts);
  expect(() =>
    validateShortcuts({ ...defaultShortcuts, back: ['Mod+KeyR'] })
  ).toThrow('already assigned');
  expect(() =>
    validateShortcuts({ ...defaultShortcuts, back: ['Mod+KeyQ'] })
  ).toThrow('reserved');
  expect(() =>
    validateShortcuts({ ...defaultShortcuts, back: ['KeyB'] })
  ).toThrow('Use Command');
  expect(() =>
    validateShortcuts({ ...defaultShortcuts, back: ['Mod+Meta+KeyB'] })
  ).toThrow('Duplicate modifier');
  const saved = validateShortcuts({
    ...defaultShortcuts,
    back: ['Alt+KeyB'],
    forward: [],
  });
  expect(matchShortcut({ key: 'b', alt: true }, saved, true)).toBe('back');
  expect(matchShortcut({ key: ']', meta: true }, saved, true)).toBeUndefined();
});
it('moves whole groups from their source space while preserving cookie partitions', () => {
  const apps = [
    {
      id: 'one',
      sessionId: 'account',
      spaceId: 'work',
      folderId: 'old',
      favorite: true,
    },
    { id: 'two', sessionId: 'account', spaceId: 'work', archived: true },
    {
      id: 'other-space',
      sessionId: 'account',
      spaceId: 'other',
      folderId: 'old',
    },
    { id: 'other-account', sessionId: 'separate', spaceId: 'work' },
  ].map((item) => ({
    name: item.id,
    url: 'https://example.com',
    icon: '',
    ...item,
  })) as IApp[];
  const moved = moveGroupToFolder(apps, apps[0], 'personal', 'folder');
  expect(
    moved
      .slice(0, 2)
      .map((item) => [
        item.spaceId,
        item.folderId,
        item.sessionId,
        item.favorite,
      ])
  ).toEqual([
    ['personal', 'folder', 'account', false],
    ['personal', 'folder', 'account', false],
  ]);
  expect(moved[2]).toBe(apps[2]);
  expect(moved[3]).toBe(apps[3]);
  const removed = removeGroupFolder(moved, 'personal', 'folder');
  expect(removed.length).toBe(apps.length);
  expect(removed[0].folderId).toBeUndefined();
  expect(removed[2].folderId).toBe('old');
});

it('round trips complete portable snapshots and rejects damaged or conflicting imports', () => {
  const custom = { ...defaultShortcuts, back: ['Alt+KeyB'], forward: [] };
  const file = exportShortcuts(custom);
  expect(importShortcuts(file)).toEqual(custom);
  expect(importShortcuts(file, false)).toEqual(custom);
  const document = JSON.parse(file);
  expect(() => importShortcuts('{')).toThrow('valid');
  expect(() => importShortcuts(' '.repeat(65537))).toThrow('too large');
  expect(() =>
    importShortcuts(JSON.stringify({ ...document, version: 2 }))
  ).toThrow('Unsupported');
  delete document.bindings.back;
  expect(() => importShortcuts(JSON.stringify(document))).toThrow(
    'missing actions'
  );
  document.bindings.back = ['Mod+KeyR'];
  expect(() => importShortcuts(JSON.stringify(document))).toThrow(
    'already assigned'
  );
  document.bindings.back = ['Mod+KeyQ'];
  expect(() => importShortcuts(JSON.stringify(document))).toThrow('reserved');
  document.bindings.back = [];
  document.bindings.unknown = [];
  expect(() => importShortcuts(JSON.stringify(document))).toThrow('Invalid');
  expect(defaultShortcuts.back).toEqual([
    'Mod+BracketLeft',
    'Mod+Shift+BracketLeft',
  ]);
});

it('opens page DevTools with Chrome-style shortcuts and restores them for older settings', () => {
  expect(matchShortcut({ key: 'i', code: 'KeyI', meta: true, alt: true }, defaultShortcuts, true)).toBe('page-devtools');
  expect(matchShortcut({ key: 'I', code: 'KeyI', control: true, shift: true }, defaultShortcuts, false)).toBe('page-devtools');
  expect(matchShortcut({ key: 'i', code: 'KeyI', meta: true }, defaultShortcuts, true)).toBe('ai-sidebar');
  const older = { ...defaultShortcuts } as Partial<typeof defaultShortcuts>;
  delete older['page-devtools'];
  expect(restoreShortcuts(older)['page-devtools']).toEqual(defaultShortcuts['page-devtools']);
});

it('adds feature defaults without taking saved custom keys or losing old imports', () => {
  const older = { ...defaultShortcuts } as Partial<typeof defaultShortcuts>;
  const added = ['browser-options', 'reload-options', 'panels-sidebar', 'developer-sidebar',
    'activity-sidebar', 'email-sidebar', 'notes-sidebar', 'today-todos', 'tasks-sidebar',
    'site-settings', 'copy-link-menu', 'translation-options', 'picture-in-picture',
    'address-extensions', 'switch-group'] as const;
  added.forEach(id => { delete older[id]; });
  older.history = ['Mod+Alt+KeyD'];
  older.extensions = [];
  const restored = restoreShortcuts(older);
  expect(restored.history).toEqual(['Mod+Alt+KeyD']);
  expect(restored['developer-sidebar']).toEqual([]);
  expect(restored['notes-sidebar']).toEqual(['Mod+Alt+KeyN']);
  expect(restored.extensions).toEqual([]);
  expect(importShortcuts(JSON.stringify({format:'kudiumbrowser-shortcuts',version:1,bindings:older}))).toEqual(restored);
  expect(restoreShortcuts({...restored,'notes-sidebar':[]})['notes-sidebar']).toEqual([]);
  added.forEach(id => {
    const input = defaultShortcuts[id][0].split('+').at(-1)!;
    expect(matchShortcut({key:'ignored',code:input,meta:true,alt:true},defaultShortcuts,true)).toBe(id);
    expect(matchShortcut({key:'ignored',code:input,control:true,alt:true},defaultShortcuts,false)).toBe(id);
  });
});

it('adds current-space search without changing page find or taking a custom binding', () => {
  expect(matchShortcut({key:'f',code:'KeyF',meta:true,alt:true},defaultShortcuts,true)).toBe('space-search');
  expect(matchShortcut({key:'f',code:'KeyF',control:true,alt:true},defaultShortcuts,false)).toBe('space-search');
  expect(matchShortcut({key:'f',code:'KeyF',meta:true},defaultShortcuts,true)).toBe('find');
  const older = {...defaultShortcuts} as Partial<typeof defaultShortcuts>;
  delete older['space-search'];
  expect(restoreShortcuts(older)['space-search']).toEqual(['Mod+Alt+KeyF']);
  expect(importShortcuts(JSON.stringify({format:'kudiumbrowser-shortcuts',version:1,bindings:older}))['space-search']).toEqual(['Mod+Alt+KeyF']);
  older.find = ['Mod+Alt+KeyF'];
  expect(restoreShortcuts(older)['space-search']).toEqual([]);
  expect(restoreShortcuts({...defaultShortcuts,'space-search':[]})['space-search']).toEqual([]);
});
