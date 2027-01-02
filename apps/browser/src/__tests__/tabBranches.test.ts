import { tidyGroupTabs, dropTabParent, closeTabInTree, nestedTabParent, tabBranches, folderTabBranches, branchDescendants, dismissTabLinks, setTabParent } from '../browser/tabBranches';
import type { IApp } from '../types';
import { groupTabs } from '../utils/groups';
const tab = (id: string, openerTabId?: string, sessionId = 'group'): IApp => ({ id, openerTabId, sessionId, name:id, url:'https://example.com', icon:'' });
it('nests source links in opening order and includes deeper children for dismissal', () => {
  const roots = tabBranches([tab('source'), tab('first','source'), tab('second','source'), tab('deep','first'), tab('other')]);
  expect(roots.map(node => node.tab.id)).toEqual(['source','other']);
  expect(roots[0].children.map(node => node.tab.id)).toEqual(['first','second']);
  expect(branchDescendants(roots[0]).map(item => item.id)).toEqual(['first','deep','second']);
});
it('dismisses descendants together, restores the source and preserves unrelated/moved tabs', () => {
  const original = [tab('source'),tab('child','source'),tab('deep','child'),tab('other'),tab('moved','source','different')];
  const result = dismissTabLinks(original,'source');
  expect(result.ids).toEqual(['child','deep']);
  expect(result.source?.id).toBe('source');
  expect(result.tabs.filter(item=>item.archived).map(item=>item.id)).toEqual(['child','deep']);
  expect(original.every(item=>!item.archived)).toBe(true);
});
it('keeps moved tabs, missing openers and cyclic records independent', () => {
  expect(tabBranches([tab('source'),tab('moved','source','other'),tab('orphan','missing')]).map(node=>node.tab.id)).toEqual(['source','moved','orphan']);
  expect(tabBranches([tab('a','b'),tab('b','a')]).every(node=>node.children.length===0)).toBe(true);
});

it('shows multiple children at one level in opening order without changing opener relationships', () => {
  const tabs = [tab('source'), tab('first', 'source'), tab('second', 'source'), tab('deep', 'first'), tab('deeper', 'deep'), tab('other')];
  const roots = folderTabBranches(tabs);
  expect(roots.map(node => node.tab.id)).toEqual(['source', 'other']);
  expect(roots[0].children.map(node => node.tab.id)).toEqual(['first', 'second', 'deep', 'deeper']);
  expect(roots[0].children.every(node => !node.children.length)).toBe(true);
  expect(tabs[3].openerTabId).toBe('first');
  expect(dismissTabLinks(tabs, 'source').ids).toEqual(['first', 'deep', 'deeper', 'second']);
});

it('promotes pins out of collapsed branches and restores saved nesting on unpin', () => {
  const root = { ...tab('root'), tabLinksCollapsed: true };
  const pin = { ...tab('pin', 'root'), tabPinned: true };
  const second = { ...tab('second'), parentTabId: 'root', tabPinned: true };
  const tabs = [root, pin, tab('regular'), second];
  const ordered = groupTabs(tabs, root);
  for (const nested of [true, false]) {
    expect(folderTabBranches(ordered, nested).map(branch => branch.tab.id))
      .toEqual(['pin', 'second', 'root', 'regular']);
  }
  expect(nestedTabParent(tabs, pin)).toBeUndefined();
  expect(dismissTabLinks(tabs, root.id).ids).toEqual([]);
  expect(dropTabParent(tabs, second, 'pin')).toBe(tabs);
  expect(() => setTabParent(tabs, 'root', 'second')).toThrow(/itself/);
  expect(tidyGroupTabs(tabs, root).find(t => t.id === 'root')?.parentTabId).toBeUndefined();
  const unpinned = tabs.map(t => ({ ...t, tabPinned: false }));
  expect(folderTabBranches(unpinned)[0].children.map(child => child.tab.id)).toEqual(['pin', 'second']);
});

it('disabling nesting restores the flat list without discarding tabs or openers', () => {
  const tabs = [tab('source'), tab('child', 'source'), tab('deep', 'child')];
  expect(folderTabBranches(tabs, false).map(node => node.tab)).toEqual(tabs);
  expect(folderTabBranches(tabs, false).every(node => !node.children.length)).toBe(true);
  expect(folderTabBranches(tabs)[0].children).toHaveLength(2);
});

it('closing the branch dismisses all its children and validates current group membership', () => {
  const tabs = [tab('source'), tab('first', 'source'), tab('second', 'source'), tab('deep', 'first')];
  const result = dismissTabLinks(tabs, 'source');
  expect(result.ids).toEqual(['first', 'deep', 'second']);
  expect(result.tabs.filter(item => !item.archived).map(item => item.id)).toEqual(['source']);
  expect(dismissTabLinks([tab('source'), tab('moved', 'source', 'other')], 'source').ids).toEqual([]);
});

it('moves tabs into and out of saved nesting without changing live openers or sessions', () => {
  const original = [tab('root'), tab('child', 'root'), tab('main')];
  const detached = setTabParent(original, 'child', null);
  expect(folderTabBranches(detached).map(branch => branch.tab.id)).toEqual(['root', 'child', 'main']);
  expect(detached[1]).toMatchObject({ openerTabId: 'root', parentTabId: null, sessionId: 'group' });
  const nested = setTabParent(detached, 'main', 'root');
  expect(folderTabBranches(nested)[0].children.map(branch => branch.tab.id)).toEqual(['main']);
  expect(nested[2].openerTabId).toBeUndefined();
  expect(original[1].parentTabId).toBeUndefined();
  expect(dismissTabLinks(nested, 'root').ids).toEqual(['main']);
});

it('rejects cycles, missing parents, and cross-group or cross-space nesting', () => {
  const tabs = [tab('root'), tab('child', 'root'), tab('other', undefined, 'other'), { ...tab('space'), spaceId: 'elsewhere' }];
  expect(() => setTabParent(tabs, 'root', 'child')).toThrow('itself');
  expect(() => setTabParent(tabs, 'child', 'child')).toThrow('itself');
  expect(() => setTabParent(tabs, 'child', 'missing')).toThrow('same tab group');
  expect(() => setTabParent(tabs, 'child', 'other')).toThrow('same tab group');
  expect(() => setTabParent(tabs, 'child', 'space')).toThrow('same tab group');
});

it('promotes only live direct children on nested close and retains the opener for undo', () => {
  const child = tab('child', 'root');
  const tabs = [tab('root'), child, tab('deep','child'), tab('deeper','deep'),
    { ...tab('moved','child'), parentTabId: null }, tab('other','child','other'),
    { ...tab('archived','child'), archived:true }, { ...tab('away','child'), spaceId:'other' }];
  const parent = nestedTabParent(tabs, child);
  expect(parent).toBe(tabs[0]);
  const result = closeTabInTree(tabs, child, parent);
  expect(result[1]).toMatchObject({ archived: true, openerTabId:'root' });
  expect(result[2]).toMatchObject({ parentTabId:'root', openerTabId:'child' });
  expect(result.slice(3)).toEqual(tabs.slice(3));
  expect(tabBranches(result.filter(item => !item.archived))[0].children.map(node=>node.tab.id)).toEqual(['deep']);
});

it('never treats an orphan, cycle, manually detached tab or foreign group as a nested close', () => {
  const tabs = [tab('root'), tab('missing','gone'), tab('a','b'), tab('b','a'),
    { ...tab('detached','root'), parentTabId:null }, tab('foreign','root','elsewhere'),
    { ...tab('gone'), archived:true }];
  for (const item of tabs) expect(nestedTabParent(tabs,item)).toBeUndefined();
});

it('tidies a single site once, keeping existing branches, openers and tab order', () => {
  const loose = { ...tab('loose', 'old'), url: 'https://www.example.com/about' };
  const tabs = [loose, tab('root'), tab('child','root'), tab('deep','child'), tab('other-root'), tab('other-child','other-root')];
  const next = tidyGroupTabs(tabs, loose);
  expect(next[0]).toEqual({ ...loose, parentTabId: 'root' });
  expect(next[4]).toEqual({ ...tabs[4], parentTabId: 'root' });
  for (const index of [1, 2, 3, 5]) expect(next[index]).toBe(tabs[index]);
  expect(tidyGroupTabs(next, next[0])).toBe(next);
});

it('prefers home and pinned tabs and ignores archived, unrelated and out-of-scope tabs', () => {
  const home = { ...tab('home'), sessionHomeURL: 'https://example.com' };
  const pin = { ...tab('pin'), tabPinned: true };
  const excluded = [
    { ...tab('archived'), archived: true },
    { ...tab('different'), spaceId: 'other' },
    { ...tab('profile'), sessionProfileId: 'other' },
    tab('other-group', undefined, 'another'),
    ...['https://api.other-example.com', 'https://example.com:8080', 'about:blank', 'bad url', 'file:///test'].map(url => ({ ...tab(url), url })),
  ];
  const tabs = [tab('page'), pin, home, ...excluded];
  const next = tidyGroupTabs(tabs, tabs[0]);
  expect(next[0].parentTabId).toBe('home');
  expect(next.slice(1)).toEqual(tabs.slice(1));
  expect(tidyGroupTabs([tabs[0],pin],pin)[0].parentTabId).toBe('pin');
});


it.each([
  ['example.com', 'api.example.com'],
  ['help.example.co.uk', 'accounts.eu.example.co.uk'],
  ['docs.team.github.io', 'app.team.github.io'],
])('nests related subdomains %s and %s', (first, second) => {
  const root = { ...tab('root'), url: 'https://' + first };
  const page = { ...tab('page'), url: 'https://' + second + '/detail' };
  expect(tidyGroupTabs([root, page], root)[1].parentTabId).toBe(root.id);
});

it.each([
  ['foo.co.uk', 'bar.co.uk'],
  ['one.github.io', 'two.github.io'],
  ['www.github.io', 'github.io'],
  ['foo.example.com', 'example.com.other.com'],
  ['127.0.0.1', '192.168.0.1'],
  ['localhost:3000', 'localhost:4000'],
  ['app.example.com:4000', 'api.example.com:3000'],
])('keeps unrelated hosts or services %s and %s separate', (first, second) => {
  const tabs = [first,second].map(host => ({ ...tab(host), url:'https://' + host }));
  expect(tidyGroupTabs(tabs, tabs[0])).toBe(tabs);
});

it('treats a drag as a main-list choice only when it takes a tab out of a branch', () => {
  const tabs = [tab('root'), tab('child', 'root'), tab('orphan', 'closed')];
  expect(dropTabParent(tabs, tabs[0], null)).toBe(tabs);
  expect(dropTabParent(tabs, tabs[2], null)).toBe(tabs);
  expect(dropTabParent(tabs, tabs[1], null)[1].parentTabId).toBeNull();
  expect(dropTabParent(tabs, tabs[2], 'root')[2].parentTabId).toBe('root');
});
