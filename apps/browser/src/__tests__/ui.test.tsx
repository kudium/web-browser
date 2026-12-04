import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { Custom } from '../components/View/AddApp/tabs/Custom';
import { AppManager } from '../utils/AppManager';
import { eventBus } from '../utils/EventBus';
import { EVENT_KEY } from '../utils/constant';
import { TabOption } from '../components/View/Settings/tabs/TabOption';
import { getAppearance } from '../utils/appearance';
import { folderTabBranches, setTabParent } from '../browser/tabBranches';

jest.mock('../utils/EventBus', () => ({
  eventBus: { on: jest.fn(() => () => {}), dispatch: jest.fn() },
}));
Object.assign(global, {
  ResizeObserver: jest.fn(() => ({
    observe: jest.fn(),
    unobserve: jest.fn(),
    disconnect: jest.fn(),
  })),
});
beforeEach(() => {
  localStorage.clear();
  jest.clearAllMocks();
  Object.assign(window, {
    electron: { siteDeveloper: { project: jest.fn().mockResolvedValue(null) } },
  });
});

it('inserts website child tabs after their trigger using the latest saved order', () => {
  const tab = (id: string, openerTabId?: string) => ({ id, openerTabId, name: id,
    sessionId: 'group', spaceId: 'default', url: 'https://example.com', icon: '' });
  AppManager.set([tab('first'), tab('trigger'), tab('last')]);
  AppManager.add(tab('child', 'trigger'));
  expect(AppManager.getAll().map(item => item.id)).toEqual(['first', 'trigger', 'child', 'last']);
  AppManager.add(tab('second-child', 'trigger'));
  expect(AppManager.getAll().map(item => item.id)).toEqual(['first', 'trigger', 'second-child', 'child', 'last']);
  AppManager.add(tab('nested-child', 'child'));
  expect(AppManager.getAll().map(item => item.id)).toEqual(['first', 'trigger', 'second-child', 'child', 'nested-child', 'last']);
  expect(AppManager.getAll().map(item => item.position)).toEqual([1, 2, 3, 4, 5, 6]);
});

it('supports placement without inventing an opener and appends when the trigger is missing', () => {
  const tab = (id: string) => ({ id, name: id, sessionId: 'group', url: 'https://example.com', icon: '' });
  AppManager.set([tab('first'), tab('last')]);
  AppManager.add(tab('independent'), 'first');
  expect(AppManager.getAll().map(item => item.id)).toEqual(['first', 'independent', 'last']);
  expect(AppManager.getBy('id', 'independent')?.openerTabId).toBeUndefined();
  AppManager.add(tab('orphan'), 'removed');
  expect(AppManager.getAll().map(item => item.id)).toEqual(['first', 'independent', 'last', 'orphan']);
});

it('seeds new tabs with saved same-origin logos without borrowing icons from other profiles', () => {
  const icon = 'data:image/png;base64,aW1hZ2U=';
  AppManager.set([{ id: 'source', name: 'Source', url: 'https://example.com/old', sessionId: 'work', icon }]);
  AppManager.add({ id: 'child', name: 'Child', url: 'https://example.com/new', sessionId: 'work', icon: '' });
  expect(AppManager.getBy('id', 'child')?.icon).toBe(icon);
  AppManager.add({ id: 'other', name: 'Other', url: 'https://example.com/new', sessionId: 'personal', icon: '' });
  expect(AppManager.getBy('id', 'other')?.icon).toBe('');
});

it('persists nested relationships and collapsed state through storage reload and archive restoration', () => {
  const tab = (id: string) => ({ id, name: id, sessionId: 'group', url: 'https://example.com', icon: '' });
  AppManager.set([ { ...tab('root'), tabLinksCollapsed: true }, { ...tab('child'), openerTabId: 'root' } ]);
  const saved = JSON.parse(localStorage.getItem('user_apps')!);
  localStorage.setItem('user_apps', JSON.stringify(saved));
  const child = AppManager.getBy('id', 'child')!;
  const restored = AppManager.restore({ ...child, archived: true });
  expect(restored.openerTabId).toBeUndefined();
  expect(restored.parentTabId).toBe('root');
  expect(folderTabBranches(AppManager.getAll())[0].children[0].tab.id).toBe('child');
  expect(AppManager.getBy('id', 'root')?.tabLinksCollapsed).toBe(true);
  AppManager.set(setTabParent(AppManager.getAll(), 'child', null));
  expect(AppManager.getBy('id', 'child')?.parentTabId).toBeNull();
  expect(folderTabBranches(AppManager.getAll())).toHaveLength(2);
});
it('adds an independent app and preserves the group when editing', () => {
  render(
    <Theme>
      <Custom />
    </Theme>
  );
  fireEvent.change(screen.getByLabelText('Website address'), {
    target: { value: 'example.com' },
  });
  fireEvent.change(screen.getByLabelText('App name'), {
    target: { value: 'Example' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add to workspace' }));
  const item = AppManager.getAll()[0];
  expect(item.url).toBe('https://example.com/');
  expect(item.sessionId).toBeTruthy();
  const editListener = (eventBus.on as jest.Mock).mock.calls.find(
    (call) => call[0] === EVENT_KEY.EDIT_APP
  )[1];
  const { act } = jest.requireActual('@testing-library/react');
  act(() => editListener(item));
  fireEvent.change(screen.getByLabelText('Group name'), {
    target: { value: 'Renamed' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  expect(AppManager.getAll()).toHaveLength(1);
  expect(AppManager.getAll()[0]).toEqual(
    expect.objectContaining({
      name: item.name,
      customName: item.customName,
      sessionId: item.sessionId,
      sessionName: 'Renamed',
      sessionNameCustom: true,
    })
  );
});
it('saves the chosen appearance', () => {
  render(
    <Theme>
      <TabOption />
    </Theme>
  );
  fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
  expect(getAppearance()).toBe('dark');
});

it('keeps horizontal pages in the same group and separates sidebar groups', () => {
  const { tabGroups, groupTabs } = jest.requireActual('../utils/groups');
  const tabs = [
    {
      id: 'personal-home',
      name: 'Facebook',
      sessionId: 'personal',
      spaceId: 'default',
    },
    {
      id: 'personal-page',
      name: 'Messages',
      sessionId: 'personal',
      spaceId: 'default',
    },
    {
      id: 'work-home',
      name: 'Facebook Work',
      sessionId: 'work',
      spaceId: 'default',
    },
    {
      id: 'other-space',
      name: 'Project',
      sessionId: 'project',
      spaceId: 'project',
    },
  ];
  expect(
    tabGroups(tabs, 'default').map((item: { id: string }) => item.id)
  ).toEqual(['personal-home', 'work-home']);
  expect(
    groupTabs(tabs, tabs[0]).map((item: { id: string }) => item.id)
  ).toEqual(['personal-home', 'personal-page']);
});
it('moves tabs out of a deleted space without changing group identities', () => {
  const { SpaceManager } = jest.requireActual('../utils/SpaceManager');
  const work = SpaceManager.add('Work', 'blue');
  AppManager.add({
    id: 'work-tab',
    name: 'Work',
    icon: '',
    url: 'https://example.com',
    spaceId: work.id,
  });
  const before = AppManager.getAll()[0];
  SpaceManager.remove(work.id);
  expect(AppManager.getAll()[0]).toEqual({
    ...before,
    spaceId: 'default',
    folderId: undefined,
  });
  expect(SpaceManager.activeId()).toBe('default');
  expect(SpaceManager.getAll()).toHaveLength(1);
});
