import { otherHookHints, pageHookHints } from '../main/aiHookHints';
import { hookCommands } from '../components/UI/useHookSuggestions';
import type { IApp } from '../types';

jest.mock('../main/globalHooks', () => ({
  effectiveHookConfig: () => ({
    hooks: [{ name: 'Reader', id: 'r', path: '/*', after: 'private source' }],
  }),
}));
jest.mock('../main/siteSettings', () => ({
  siteOrigin: (url: string) => new URL(url).origin,
  getSiteSettings: () => ({
    developer: {
      enabled: true,
      hooks: [
        { id: 'r', name: 'Reader', enabled: true },
        { id: 'n', name: 'Notes', enabled: false },
      ],
    },
  }),
}));

test('active and inactive hooks are distinguishable and previews take priority without leaking code', () => {
  const items = pageHookHints('profile', 'https://example.org');
  expect(items.map((item) => item.name)).toEqual(['Reader', 'Notes']);
  expect(items[1].inactive).toBe(true);
  expect(JSON.stringify(items)).not.toContain('private source');
  const draft = pageHookHints('profile', 'https://example.org', {
    id: 'r',
    name: 'Preview',
  });
  expect(draft[0]).toMatchObject({ editing: true, name: 'Preview' });
  expect(draft).toHaveLength(2);
});
test('other tab browsing deduplicates a site per login and supports direct slash references', () => {
  const tabs = ['one', 'two', 'two'].map(
    (host, i) => ({ id: String(i), url: 'https://' + host + '.test/' }) as IApp,
  );
  const other = otherHookHints(tabs, '0');
  expect(other.map((item) => item.tabId)).toEqual(['1', '1']);
  const groups = [
    {
      id: 'work',
      slug: 'work',
      name: 'Work',
      tabs: [
        { id: '1', name: 'Guide', slug: 'guide', url: tabs[1].url, icon: '' },
      ],
    },
  ];
  for (const query of [
    '',
    'hook',
    'hooks/reader',
    'work/guide/read',
    'reader',
  ]) {
    expect(hookCommands(query, groups, '0', other)[0]).toMatchObject({
      command: '/work/guide/reader',
      hook: { tabId: '1', id: 'r' },
    });
  }
  expect(hookCommands('work/guide/read', [], '0', other)).toHaveLength(0);
});
