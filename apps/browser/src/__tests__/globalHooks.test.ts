/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  effectiveHookConfig,
  enableGlobalHookForRun,
  panelHookChoices,
  getGlobalHooks,
  globalHookHash,
  saveGlobalHooks,
  onGlobalHooksChanged,
} from '../main/globalHooks';
import { ALL_GROUPS_HOOK_SCOPE } from '../browser/hookMarketplace';
import { emptyDeveloperConfig } from '../browser/siteDeveloper';

let mockFolder: string;
let mockSite = { ...emptyDeveloperConfig };
jest.mock('electron', () => ({ app: { getPath: () => mockFolder } }));
jest.mock('../main/siteSettings', () => ({
  getSiteSettings: () => ({ developer: mockSite }),
}));
beforeEach(() => {
  mockFolder = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudium-global-hook-test-')
  );
  mockSite = { ...emptyDeveloperConfig };
});
afterEach(() => fs.rmSync(mockFolder, { recursive: true, force: true }));
const hook = {
  id: 'global-one',
  name: 'Reading',
  enabled: true,
  path: '/articles/*',
  before: "log('global before')",
  after: "log('global after')",
  css: 'p{}',
  exclusions: ['*.private.example.com'],
};
it('isolates profiles, validates settings and rejects stale saves', () => {
  const initial = getGlobalHooks('one');
  const changed = jest.fn();
  const off = onGlobalHooksChanged(changed);
  saveGlobalHooks(
    'one',
    { enabled: true, hooks: [hook] },
    globalHookHash(initial)
  );
  expect(changed).toHaveBeenCalledWith('one');
  expect(getGlobalHooks('two').hooks).toEqual([]);
  expect(() =>
    saveGlobalHooks('one', initial, globalHookHash(initial))
  ).toThrow('changed');
  expect(() =>
    saveGlobalHooks(
      'one',
      { enabled: true, hooks: [{ ...hook, path: 'bad' }] },
      globalHookHash(getGlobalHooks('one'))
    )
  ).toThrow('Invalid');
  off();
});
it('runs globals independently of the site switch and resolves matching globals before site hooks', () => {
  const all = getGlobalHooks(ALL_GROUPS_HOOK_SCOPE);
  saveGlobalHooks(ALL_GROUPS_HOOK_SCOPE, {...all, enabled:false}, globalHookHash(all));
  saveGlobalHooks(
    'one',
    { enabled: true, hooks: [hook] },
    globalHookHash(getGlobalHooks('one'))
  );
  expect(
    effectiveHookConfig('one', 'https://example.com/articles/1').hooks?.[0].id
  ).toBe('global:global-one');
  expect(
    effectiveHookConfig('one', 'https://example.com/articles/1').enabled
  ).toBe(true);
  expect(
    effectiveHookConfig('one', 'https://sub.private.example.com/articles/1')
      .enabled
  ).toBe(false);
  expect(effectiveHookConfig('one', 'https://example.com/other').enabled).toBe(
    false
  );
  expect(effectiveHookConfig('one', 'file:///articles/1').enabled).toBe(false);
  mockSite = {
    ...emptyDeveloperConfig,
    enabled: true,
    before: 'local before',
    hooks: [{ ...hook, id: 'site-one', name: 'Local' }],
  } as any;
  const config = effectiveHookConfig('one', 'https://example.com/articles/1');
  expect(config.hooks?.map((item) => item.id)).toEqual([
    'global:global-one',
    'site-one',
  ]);
  expect(config.before).toBe('local before');
  const global = getGlobalHooks('one');
  saveGlobalHooks('one', { ...global, enabled: false }, globalHookHash(global));
  expect(
    effectiveHookConfig('one', 'https://example.com/articles/1').hooks?.map(
      (item) => item.id
    )
  ).toEqual(['site-one']);
});

it('runs All groups hooks across current and future profiles before narrower hooks', () => {
  saveGlobalHooks(
    ALL_GROUPS_HOOK_SCOPE,
    { enabled: true, hooks: [hook] },
    globalHookHash(getGlobalHooks(ALL_GROUPS_HOOK_SCOPE))
  );
  saveGlobalHooks(
    'one',
    { enabled: true, hooks: [{ ...hook, id: 'group-one' }] },
    globalHookHash(getGlobalHooks('one'))
  );
  expect(
    effectiveHookConfig('one', 'https://example.com/articles/1').hooks?.map(
      (h) => h.id
    )
  ).toEqual(['global:all:global-one', 'global:group-one']);
  expect(
    effectiveHookConfig(
      'new-profile',
      'https://example.com/articles/1'
    ).hooks?.map((h) => h.id)
  ).toEqual(['global:all:global-one']);
  expect(
    effectiveHookConfig(
      'new-profile',
      'https://sub.private.example.com/articles/1'
    ).enabled
  ).toBe(false);
  expect(effectiveHookConfig('new-profile', 'kudium://settings').enabled).toBe(
    false
  );
  const all = getGlobalHooks(ALL_GROUPS_HOOK_SCOPE);
  saveGlobalHooks(
    ALL_GROUPS_HOOK_SCOPE,
    { ...all, enabled: false },
    globalHookHash(all)
  );
  expect(
    effectiveHookConfig('new-profile', 'https://example.com/articles/1').enabled
  ).toBe(false);
  expect(
    effectiveHookConfig('one', 'https://example.com/articles/1').hooks?.map(
      (h) => h.id
    )
  ).toEqual(['global:group-one']);
});

it('defaults the master switch on without running disabled hooks and preserves saved off settings', () => {
  const initial = getGlobalHooks(ALL_GROUPS_HOOK_SCOPE);
  expect(initial.enabled).toBe(true);
  expect(initial.hooks).toEqual([]);
  saveGlobalHooks(
    ALL_GROUPS_HOOK_SCOPE,
    { enabled: true, hooks: [{ ...hook, enabled: false }] },
    globalHookHash(initial)
  );
  expect(
    effectiveHookConfig('one', 'https://example.com/articles/1').enabled
  ).toBe(false);
  const current = getGlobalHooks(ALL_GROUPS_HOOK_SCOPE);
  saveGlobalHooks(
    ALL_GROUPS_HOOK_SCOPE,
    { ...current, enabled: false },
    globalHookHash(current)
  );
  expect(getGlobalHooks(ALL_GROUPS_HOOK_SCOPE).enabled).toBe(false);
  // Force a storage reload by reading a different data directory first.
  const savedFolder = mockFolder;
  mockFolder = fs.mkdtempSync(
    path.join(os.tmpdir(), 'kudium-global-hook-reload-')
  );
  getGlobalHooks(ALL_GROUPS_HOOK_SCOPE);
  fs.rmSync(mockFolder, { recursive: true, force: true });
  mockFolder = savedFolder;
  expect(getGlobalHooks(ALL_GROUPS_HOOK_SCOPE).enabled).toBe(false);
});

it('disables default code independently of named site hooks', () => {
  const defaults = getGlobalHooks(ALL_GROUPS_HOOK_SCOPE);
  saveGlobalHooks(ALL_GROUPS_HOOK_SCOPE, {...defaults, enabled:false}, globalHookHash(defaults));
  mockSite = { ...emptyDeveloperConfig, enabled: true, name: 'My default', defaultEnabled: false, after: 'log("default")', hooks: [{ ...hook, id: 'site-hook', path: '/*' }] };
  const result = effectiveHookConfig('default-toggle-profile', 'https://example.com/articles/one');
  expect(result.after).toBe('');
  expect(result.hooks).toEqual([expect.objectContaining({ id: 'site-hook' })]);
});

it('does not install bundled form actions in new profiles', () => {
  expect(getGlobalHooks(ALL_GROUPS_HOOK_SCOPE).hooks).toEqual([]);
  expect(effectiveHookConfig('new-profile', 'https://example.com').hooks).toEqual([]);
});

it('removes unchanged legacy Form tools and preserves customized copies', () => {
  const bundled: import('../browser/hookMarketplace').GlobalHook = {
    id: 'browser-form-tools', name: 'Form tools', enabled: true,
    path: '/*', before: '', after: '', css: '', exclusions: [],
    actions: [
      { id: 'generate-password', name: 'Generate password', contexts: ['password'], source: 'api.passwords.generateAndFill();' },
      { id: 'save-form', name: 'Save form to Personal Data', contexts: ['page', 'input', 'password'], source: 'api.personalData.saveForm();' },
      { id: 'fill-personal-data', name: 'Fill from Personal Data', contexts: ['input'], source: 'api.personalData.fill();' },
    ],
  };
  fs.writeFileSync(path.join(mockFolder, 'global-hooks.json'), JSON.stringify({
    '@browser-default-hooks': 1,
    [ALL_GROUPS_HOOK_SCOPE]: { enabled: false, hooks: [bundled, hook] },
  }));
  expect(getGlobalHooks(ALL_GROUPS_HOOK_SCOPE)).toEqual({ enabled: false, hooks: [hook] });
  // Once retired, even a manually restored legacy ID is user-owned.
  const current = getGlobalHooks(ALL_GROUPS_HOOK_SCOPE);
  saveGlobalHooks(ALL_GROUPS_HOOK_SCOPE, { ...current, hooks: [bundled] }, globalHookHash(current));
  expect(getGlobalHooks(ALL_GROUPS_HOOK_SCOPE).hooks).toEqual([expect.objectContaining(bundled)]);
});

it('preserves customized Form tools during retirement', () => {
  const customized = { ...hook, id: 'browser-form-tools', name: 'Form tools' };
  fs.writeFileSync(path.join(mockFolder, 'global-hooks.json'), JSON.stringify({
    [ALL_GROUPS_HOOK_SCOPE]: { enabled: false, hooks: [customized] },
  }));
  expect(getGlobalHooks(ALL_GROUPS_HOOK_SCOPE)).toEqual({ enabled: false, hooks: [customized] });
});

it('blocks invalid source before writing the global hook configuration', () => {
  const initial = getGlobalHooks('syntax-profile');
  const hash = globalHookHash(initial);
  expect(() => saveGlobalHooks('syntax-profile', { enabled: true, hooks: [{ ...hook, after: 'const broken = ;' }] }, hash)).toThrow('After load, line 1');
  expect(globalHookHash(getGlobalHooks('syntax-profile'))).toBe(hash);
});

it('website exclusions survive reloads, while global disable and removal apply across all profiles', () => {
  const scope = ALL_GROUPS_HOOK_SCOPE;
  const save = (config: ReturnType<typeof getGlobalHooks>) => saveGlobalHooks(scope, config, globalHookHash(getGlobalHooks(scope)));
  save({ enabled: true, hooks: [{ ...hook, exclusions: ['example.com'] }] });
  for (const profile of ['one', 'two']) {
    expect(effectiveHookConfig(profile, 'https://example.com/articles/1').hooks).toEqual([]);
    expect(effectiveHookConfig(profile, 'http://example.com/articles/2').hooks).toEqual([]);
    expect(effectiveHookConfig(profile, 'https://other.com/articles/1').hooks).toHaveLength(1);
    expect(effectiveHookConfig(profile, 'https://sub.example.com/articles/1').hooks).toHaveLength(1);
    expect(effectiveHookConfig(profile, 'https://notexample.com/articles/1').hooks).toHaveLength(1);
  }
  const folder = mockFolder;
  mockFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'hook-reload-'));
  getGlobalHooks(scope);
  fs.rmSync(mockFolder, { recursive: true, force: true });
  mockFolder = folder;
  expect(getGlobalHooks(scope).hooks[0].exclusions).toEqual(['example.com']);
  save({ enabled: true, hooks: [{ ...hook, enabled: false, exclusions: [] }] });
  expect(effectiveHookConfig('one', 'https://example.com/articles/1').hooks).toEqual([]);
  expect(effectiveHookConfig('two', 'https://other.com/articles/1').hooks).toEqual([]);
  save({ enabled: true, hooks: [] });
  expect(effectiveHookConfig('one', 'https://example.com/articles/1').hooks).toEqual([]);
  expect(effectiveHookConfig('two', 'https://other.com/articles/1').hooks).toEqual([]);
  expect(getGlobalHooks(scope).hooks).toEqual([]);
});

it('Auto is off by default per website, remembers allowed websites, and master switches override them', () => {
  const auto = { ...hook, autoMode: true, enabledSites: [] as string[] };
  const save = (enabled: boolean, entry = auto) => saveGlobalHooks('one', { enabled, hooks: [entry] }, globalHookHash(getGlobalHooks('one')));
  save(true);
  expect(effectiveHookConfig('one', 'https://example.com/articles/one').hooks).toEqual([]);
  auto.enabledSites = ['example.com'];
  save(true);
  expect(effectiveHookConfig('one', 'https://example.com/articles/one').hooks).toEqual([expect.objectContaining({ id: 'global:global-one' })]);
  expect(effectiveHookConfig('one', 'https://other.com/articles/one').hooks).toEqual([]);
  save(false);
  expect(effectiveHookConfig('one', 'https://example.com/articles/one').hooks).toEqual([]);
  save(true, { ...auto, enabled: false });
  expect(effectiveHookConfig('one', 'https://example.com/articles/one').hooks).toEqual([]);
});

it('quick-run enables only the clicked website for an Auto hook and persists through the normal scope', () => {
  const auto = { ...hook, autoMode: true, enabledSites: [], exclusions: [] };
  saveGlobalHooks(ALL_GROUPS_HOOK_SCOPE, { enabled: true, hooks: [auto] }, globalHookHash(getGlobalHooks(ALL_GROUPS_HOOK_SCOPE)));
  const changed = jest.fn(); const off = onGlobalHooksChanged(changed);
  enableGlobalHookForRun('one', 'https://example.com/articles/1', 'global:all:global-one');
  expect(getGlobalHooks(ALL_GROUPS_HOOK_SCOPE).hooks[0].enabledSites).toEqual(['example.com']);
  expect(effectiveHookConfig('one', 'https://example.com/articles/1').hooks).toHaveLength(1);
  expect(effectiveHookConfig('one', 'https://other.com/articles/1').hooks).toHaveLength(0);
  expect(changed).toHaveBeenCalledTimes(1);
  enableGlobalHookForRun('one', 'https://example.com/articles/1', 'global:all:global-one');
  expect(changed).toHaveBeenCalledTimes(1); off();
});
it('quick-run respects global disable, matching rules and wildcard exclusions without changing settings', () => {
  for (const config of [
    { enabled: false, hooks: [hook] },
    { enabled: true, hooks: [{ ...hook, enabled: false }] },
    { enabled: true, hooks: [hook] },
  ]) {
    saveGlobalHooks('one', config, globalHookHash(getGlobalHooks('one')));
    const before = getGlobalHooks('one');
    expect(() => enableGlobalHookForRun('one', 'https://private.example.com/articles/1', 'global:global-one')).toThrow();
    expect(getGlobalHooks('one')).toEqual(before);
  }
  expect(() => enableGlobalHookForRun('one', 'https://example.com/other', 'global:global-one')).toThrow('match');
  expect(() => enableGlobalHookForRun('one', 'https://example.com/articles/1', 'global:missing')).toThrow('installed');
});
it('quick-run removes an exact website exclusion without altering other exclusions or other scopes', () => {
  const config = { enabled: true, hooks: [{ ...hook, exclusions: ['example.com', 'other.com'] }] };
  saveGlobalHooks('one', config, globalHookHash(getGlobalHooks('one')));
  enableGlobalHookForRun('one', 'https://example.com/articles/1', 'global:global-one');
  expect(getGlobalHooks('one').hooks[0].exclusions).toEqual(['other.com']);
  expect(getGlobalHooks('two').hooks).toEqual([]);
});

it('persists edit times for only the changed global hook', () => {
  saveGlobalHooks('one', { enabled: true, hooks: [hook, { ...hook, id: 'other' }] }, globalHookHash(getGlobalHooks('one')));
  const original = getGlobalHooks('one');
  expect(original.hooks[0].updatedAt).toEqual(expect.any(Number));
  saveGlobalHooks('one', { ...original, hooks: original.hooks.map(item => item.id === hook.id ? { ...item, after: 'log("edited")' } : item) }, globalHookHash(original));
  const edited = getGlobalHooks('one');
  expect(edited.hooks[0].updatedAt).toBeGreaterThan(original.hooks[0].updatedAt!);
  expect(edited.hooks[1].updatedAt).toBe(original.hooks[1].updatedAt);
});


it('persists browser workspace stages and rejects group scope or too many enabled hooks', () => {
  const workspaceHook = { ...hook, workspace: "await context.appearance.reset();" };
  const config = { enabled: true, hooks: [workspaceHook] };
  saveGlobalHooks(ALL_GROUPS_HOOK_SCOPE, config, globalHookHash(getGlobalHooks(ALL_GROUPS_HOOK_SCOPE)));
  expect(getGlobalHooks(ALL_GROUPS_HOOK_SCOPE).hooks[0].workspace).toBe(workspaceHook.workspace);
  expect(() => saveGlobalHooks('one', config, globalHookHash(getGlobalHooks('one')))).toThrow('browser-wide');
  expect(() => saveGlobalHooks(ALL_GROUPS_HOOK_SCOPE, { enabled: true, hooks: Array.from({length:5}, (_, i) => ({ ...workspaceHook, id: `workspace-${i}` })) }, globalHookHash(getGlobalHooks(ALL_GROUPS_HOOK_SCOPE)))).toThrow('Invalid global');
});

it('lists only matching page hooks and enables a disabled installation just here', () => {
  const config = { enabled: true, hooks: [
    { ...hook, enabled: false },
    { ...hook, id: 'other', path: '/other' },
  ] };
  saveGlobalHooks('one', config, globalHookHash(getGlobalHooks('one')));
  const url = 'https://example.com/articles/1';
  const choices = panelHookChoices('one', url);
  expect(choices).toEqual([{ id: hook.id, hookId: 'global:global-one',
    allGroups: false, name: hook.name, enabled: false }]);
  enableGlobalHookForRun('one', url, choices[0].hookId);
  expect(panelHookChoices('one', url)[0].enabled).toBe(true);
  expect(effectiveHookConfig('one', 'https://elsewhere.com/articles/1').hooks).toEqual([]);
  expect(panelHookChoices('one', 'https://private.example.com/articles/1')[0].manageOnly).toBeTruthy();
  saveGlobalHooks('one', { ...config, enabled: false }, globalHookHash(getGlobalHooks('one')));
  expect(panelHookChoices('one', url)[0].preferences).toBe(true);
  expect(() => enableGlobalHookForRun('one', url, choices[0].hookId)).toThrow('disabled globally');
});

it('keeps previously selected websites intact when a paused hook needs review', () => {
  const disabled = { ...hook, enabled: false, autoMode: true, enabledSites: ['other.com'] };
  saveGlobalHooks('one', {enabled: true, hooks: [disabled]}, globalHookHash(getGlobalHooks('one')));
  const url = 'https://example.com/articles/1';
  expect(panelHookChoices('one', url)[0].manageOnly).toBeTruthy();
  expect(() => enableGlobalHookForRun('one', url, 'global:global-one')).toThrow('saved websites');
  expect(getGlobalHooks('one').hooks[0]).toMatchObject(disabled);
});
