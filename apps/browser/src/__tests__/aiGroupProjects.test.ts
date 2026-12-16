/** @jest-environment node */
import { aiProjectGroups, aiProjectReference } from '../main/aiGroupProjects';
import { linkedProjectFolder } from '../main/developerProject';
import { isGroupLocked } from '../main/groupLocks';
import { aiGroupId } from '../browser/aiGroups';
import { tabDeepLink, tabAIReference, collectionDeepLink } from '../browser/tabReferences';
import type { IApp } from '../types';

jest.mock('../main/developerProject', () => ({
  linkedProjectFolder: jest.fn(),
}));
jest.mock('../main/groupLocks', () => ({ isGroupLocked: jest.fn() }));
const tabs = [
  {
    id: 'work-page',
    name: 'Work',
    sessionName: 'Work',
    sessionId: 'work',
    url: 'https://example.com',
    icon: '',
  },
  {
    id: 'home-page',
    name: 'Home',
    sessionName: 'Home',
    sessionId: 'home',
    url: 'https://example.org',
    icon: '',
  },
  {
    id: 'archived-page',
    name: 'Archived',
    sessionId: 'archived',
    archived: true,
    url: 'https://example.net',
    icon: '',
  },
] as IApp[];
beforeEach(() => {
  jest.clearAllMocks();
  (isGroupLocked as jest.Mock).mockReturnValue(false);
  (linkedProjectFolder as jest.Mock).mockImplementation((id) =>
    id === aiGroupId(tabs[0]) ? '/path/to/user/project' : undefined
  );
});
it('returns collection group metadata within current scope and preserves locked project protections', () => {
  const members = tabs.map(tab => ({ ...tab, folderId: 'studio', collectionName: 'Studio' }));
  const scope = collectionDeepLink('studio');
  const result = aiProjectReference(members, scope, aiGroupId(members[0]));
  expect(result).toMatchObject({ scopeRequired: true, groupCount: 1, tabCount: 1, groups: [expect.objectContaining({ id: aiGroupId(members[0]) })] });
  const full = aiProjectReference(members, scope, scope);
  if (!('groups' in full)) throw new Error('Expected collection groups');
  expect(full.groups).toHaveLength(2);
  (isGroupLocked as jest.Mock).mockReturnValue(true);
  const locked = aiProjectReference(members, scope, scope);
  if (!('groups' in locked)) throw new Error('Expected collection groups');
  expect(locked.groups.every(group => group.locked && group.project === null)).toBe(true);
});
it('resolves deep links through the shared scope and project path, while rejecting locked or moved tabs', () => {
  const link = tabDeepLink(tabs[0]);
  expect(aiProjectReference(tabs, link, aiGroupId(tabs[0]))).toMatchObject({tabId:'work-page',project:{path:'/path/to/user/project'}});
  expect(() => aiProjectReference(tabs, link, aiGroupId(tabs[1]))).toThrow('outside AI scope');
  (isGroupLocked as jest.Mock).mockReturnValue(true);
  expect(() => aiProjectReference(tabs, link, aiGroupId(tabs[0]))).toThrow('unavailable');
});

it('keeps closed-tab recovery scoped and rejects locked groups before returning fallback data', () => {
  const missing = { ...tabs[0], id: 'closed-page', url: 'https://example.com/closed' };
  const link = tabAIReference(missing);
  expect(aiProjectReference(tabs, link, aiGroupId(tabs[0]))).toMatchObject({ unavailable: true,
    recovery: { tool: 'new_tab', arguments: { tabId: tabs[0].id, url: missing.url } } });
  expect(() => aiProjectReference(tabs, link, aiGroupId(tabs[1]))).toThrow('outside AI scope');
  (isGroupLocked as jest.Mock).mockReturnValue(true);
  expect(() => aiProjectReference(tabs, link, aiGroupId(tabs[0]))).toThrow('unavailable');
});

it('includes the linked folder in scoped group metadata without exposing other groups', () => {
  expect(aiProjectGroups(tabs, aiGroupId(tabs[0]))).toEqual([
    expect.objectContaining({
      name: 'Work',
      project: { path: '/path/to/user/project' },
      locked: false,
    }),
  ]);
  expect(linkedProjectFolder).not.toHaveBeenCalledWith(aiGroupId(tabs[1]));
});

it('returns null for unlinked folders and excludes archived groups', () => {
  const groups = aiProjectGroups(tabs, null);
  expect(groups).toHaveLength(2);
  expect(groups.find((group) => group.name === 'Home')?.project).toBeNull();
});

it('does not disclose paths from locked groups', () => {
  (isGroupLocked as jest.Mock).mockReturnValue(true);
  expect(aiProjectGroups(tabs, aiGroupId(tabs[0]))[0]).toMatchObject({
    project: null,
    locked: true,
  });
  expect(linkedProjectFolder).not.toHaveBeenCalled();
});

it('includes project paths when resolving group or page references and rejects references outside scope', () => {
  expect(aiProjectReference(tabs, '@work', aiGroupId(tabs[0]))).toMatchObject({
    project: { path: '/path/to/user/project' },
  });
  expect(
    aiProjectReference(tabs, '@work/work', aiGroupId(tabs[0]))
  ).toMatchObject({
    tabId: 'work-page',
    project: { path: '/path/to/user/project' },
  });
  expect(() => aiProjectReference(tabs, '@home', aiGroupId(tabs[0]))).toThrow(
    'outside AI scope'
  );
});
