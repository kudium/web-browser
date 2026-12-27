import { moveWorkspaceGroup, workspaceGroups } from '../components/View/Settings/tabs/ManageApp';
import type { IApp } from '../types';

jest.mock('../utils/groupAccess', () => ({lockedGroup: (tab:IApp) => tab.sessionId === 'locked'}));
const tab = (id: string, sessionId: string, spaceId='work'): IApp => ({
  id, sessionId, spaceId, name:id, icon:'', url:'https://example.org',
});

it('uses one row per space and group, omitting archived tabs and quick tabs', () => {
  const rows = workspaceGroups([tab('a','g'),tab('b','g'),tab('c','g','other'),
    {...tab('deleted','g'),archived:true},tab('quick','quick:work')]);
  expect(rows.map(row=>row.members.map(t=>t.id))).toEqual([['a','b'],['c']]);
});

it('moves a whole group without crossing spaces or changing nested links', () => {
  const tabs=[tab('a','one'),tab('unrelated','one','other'),tab('c','two'),
    {...tab('b','one'), parentTabId:'a'},tab('locked','locked')];
  const [first,,second,locked]=workspaceGroups(tabs);
  const next=moveWorkspaceGroup(tabs,first.id,1);
  expect(next.map(t=>t.id)).toEqual(['c','unrelated','a','b','locked']);
  expect(next[3].parentTabId).toBe('a');
  expect(moveWorkspaceGroup(tabs,second.id,1)).toBe(tabs);
  expect(moveWorkspaceGroup(tabs,locked.id,-1)).toBe(tabs);
});
