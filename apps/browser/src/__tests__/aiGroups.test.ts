import {
  aiGroups,
  aiGroupId,
  groupSlug,
  assignGroupSlugs,
  resolveAIReference,
  promptAIReferences,
  scopedAITabs,
  currentAITab,
  resolveAIScope,
  aiScopeGroups,
} from '../browser/aiGroups';
import { collectionDeepLink, tabDeepLink } from '../browser/tabReferences';
import { updateGroupSettings } from '../utils/groupSettings';
import { IApp } from '../types';

const tabs = [
  {
    id: 'a',
    name: 'GitHub',
    sessionId: 'work',
    sessionName: 'Work',
    url: 'https://github.com',
    icon: '',
  },
  {
    id: 'b',
    name: 'Mail',
    sessionId: 'work',
    sessionName: 'Work',
    url: 'https://mail.test',
    icon: '',
  },
  {
    id: 'c',
    name: 'GitHub',
    sessionId: 'home',
    sessionName: 'Work',
    url: 'https://github.com',
    icon: '',
  },
] as IApp[];

it('scopes a shared collection to its current members and space, with no fallback after removal', () => {
  const members = tabs.map(tab => ({ ...tab, folderId: tab.id === 'c' ? 'other' : 'studio', collectionName: 'Studio' }));
  const all = [...members, { ...members[0], id: 'other-space', spaceId: 'other' }, { ...members[0], id: 'archived', archived: true }];
  const scope = collectionDeepLink('studio');
  expect(resolveAIScope(all, scope)).toBe(scope);
  expect(scopedAITabs(all, scope).map(tab => tab.id)).toEqual(['a', 'b']);
  expect(currentAITab(all, scope, 'c')).toBeNull();
  expect(resolveAIReference(all, '@work', scope).tabCount).toBe(2);
  expect(() => resolveAIReference(all, tabDeepLink(members[2]), scope)).toThrow('outside AI scope');
  const moved = all.map(tab => tab.id === 'b' ? { ...tab, folderId: 'other' } : tab);
  expect(resolveAIReference(moved, '@work', scope).tabCount).toBe(1);
  expect(() => resolveAIReference(moved, '@work/mail', scope)).toThrow('not found');
  expect(() => scopedAITabs(all.map(tab => ({ ...tab, folderId: 'other' })), scope)).toThrow('unavailable');
  expect(aiScopeGroups(all, scope)[0]).toMatchObject({ id: scope, name: 'Studio', tabs: [] });
  expect(aiScopeGroups([], scope)[0]).toMatchObject({ id: scope, name: 'Collection' });
});

it('binds collection references as bounded metadata before a scope change', () => {
  const members = tabs.map(tab => ({ ...tab, folderId: 'studio', collectionName: 'Studio' }));
  const scope = collectionDeepLink('studio');
  expect(resolveAIReference(members, scope, aiGroupId(members[0]))).toMatchObject({ scopeRequired: true, tabCount: 2, groupCount: 1 });
  expect(resolveAIReference(members, scope, scope)).toMatchObject({ scopeRequired: false, tabCount: 3, groupCount: 2 });
  expect(resolveAIReference([...members, { ...tabs[0], id: 'unrelated', sessionId: 'other' }], scope, JSON.stringify(['other', 'default']))).toMatchObject({ scopeRequired: true, collectionName: null, tabCount: 0, groupCount: 0 });
});

it('prefixes generated aliases with normalized collection names while preserving explicit aliases', () => {
  expect(groupSlug('Customer Interviews', 'Research & Planning')).toBe('research-planning-customer-interviews');
  expect(groupSlug('Customer Interviews')).toBe('customer-interviews');
  const created = assignGroupSlugs([{ ...tabs[0], sessionSlug: groupSlug('Customer Interviews', 'Research') },
    { ...tabs[2], sessionSlug: 'custom-reference' }]);
  expect(created.map((tab) => tab.sessionSlug)).toEqual(['research-customer-interviews', 'custom-reference']);
});

it('assigns unique persistent group slugs and preserves explicit names across additions', () => {
  const migrated = assignGroupSlugs(tabs);
  expect(migrated.map((tab) => tab.sessionSlug)).toEqual([
    'work',
    'work',
    'work-2',
  ]);
  expect(assignGroupSlugs(migrated)).toBe(migrated);
  const next = assignGroupSlugs([
    ...migrated,
    { ...tabs[0], id: 'd', sessionId: 'other', sessionSlug: 'work' },
  ]);
  expect(next[3].sessionSlug).toBe('work-3');
  const long = assignGroupSlugs([
    { ...tabs[0], sessionName: 'x'.repeat(100) },
    { ...tabs[2], sessionName: 'x'.repeat(100) },
  ]);
  long.forEach((tab) => {
    expect(tab.sessionSlug!.length).toBeLessThanOrEqual(60);
    expect(tab.sessionSlug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
  });
});

it('uses stable IDs after slug edits and resolves page references only inside scope', () => {
  const original = assignGroupSlugs(tabs);
  const id = aiGroupId(original[0]);
  expect(resolveAIReference(original, '@work/github', id)).toMatchObject({
    groupId: id,
    tabId: 'a',
  });
  expect(() => resolveAIReference(original, '@work-2/github', id)).toThrow(
    'outside AI scope'
  );
  const renamed = updateGroupSettings(original, original[0], {
    name: 'Engineering',
    slug: 'engineering',
    emoji: '',
    image: '',
    homeURL: 'https://github.com',
    spaceId: 'default',
    folderId: '',
    placement: 'regular',
  });
  expect(aiGroupId(renamed[0])).toBe(id);
  expect(resolveAIReference(renamed, '@engineering/github', id).tabId).toBe(
    'a'
  );
  expect(() => resolveAIReference(renamed, '@work/github', id)).toThrow(
    'not found'
  );
});

it('filters all tab operations and fails closed if the group disappears', () => {
  const id = aiGroupId(tabs[0]);
  expect(scopedAITabs(tabs, id).map((tab) => tab.id)).toEqual(['a', 'b']);
  expect(scopedAITabs(tabs, null)).toHaveLength(3);
  expect(() => scopedAITabs([tabs[2]], id)).toThrow('unavailable');
  expect(() =>
    scopedAITabs(
      tabs.map((tab) => ({ ...tab, archived: true })),
      id
    )
  ).toThrow('unavailable');
  expect(aiGroups(tabs)[0].tabs[0].slug).toBe('github');
});

it('resolves Markdown prose mentions without treating code samples as context', () => {
  expect(
    promptAIReferences(
      '**@work** how many tabs? _@home/mail_ `@literal` \n```\n@sample\n``` email@work'
    )
  ).toEqual(['work', 'home/mail']);
});

it('normalizes explicitly requested scopes across stable IDs, deep links, aliases and raw group IDs', () => {
  const work = aiGroupId(tabs[0]);
  expect(resolveAIScope(tabs, null)).toBeNull();
  expect(resolveAIScope(tabs, work)).toBe(work);
  expect(resolveAIScope(tabs, 'work')).toBe(work);
  expect(resolveAIScope(tabs, '@work')).toBe(work);
  expect(resolveAIScope(tabs, 'kudium://group/work?space=default')).toBe(work);
  expect(() => resolveAIScope(tabs, 'kudium://tab/a?group=work&space=default')).toThrow('group link');
  expect(() => resolveAIScope(tabs, 'kudium://group/work?space=other')).toThrow('unavailable');
  expect(() => resolveAIScope([tabs[0], { ...tabs[0], id: 'other', spaceId: 'other' }], 'work')).toThrow('ambiguous');
  expect(() => resolveAIScope([{ ...tabs[0], archived: true }], 'work')).toThrow('unavailable');
  expect(() => resolveAIScope(tabs, undefined)).toThrow('Choose a group');
});


test('discovers the focused tab with All groups and no attached context', () => {
  expect(currentAITab(tabs, null, 'b')).toMatchObject({
    id: 'b', title: 'Mail', url: 'https://mail.test',
    groupId: aiGroupId(tabs[1]), focused: true,
  });
  expect(currentAITab(tabs, null, 'b')?.reference).toMatch(/^@/);
  expect(currentAITab(tabs, null, 'b')?.deepLink).toMatch(/^kudium:\/\/tab\//);
});

test('never substitutes another tab when focus is missing, archived or out of scope', () => {
  expect(currentAITab(tabs, aiGroupId(tabs[0]), 'c')).toBeNull();
  expect(currentAITab(tabs, aiGroupId(tabs[0]), 'b')?.id).toBe('b');
  expect(currentAITab(tabs, null, undefined)).toBeNull();
  expect(currentAITab(tabs, null, 'missing')).toBeNull();
  expect(currentAITab(tabs.map(tab => ({ ...tab, archived: tab.id === 'b' })), null, 'b')).toBeNull();
  expect(currentAITab([], null, undefined)).toBeNull();
});
