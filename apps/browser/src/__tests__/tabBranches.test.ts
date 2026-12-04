import { tabBranches, folderTabBranches, branchDescendants, dismissTabLinks, setTabParent } from '../browser/tabBranches';
import type { IApp } from '../types';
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
