import { act, render } from '@testing-library/react';
import { AccountSyncPublisher } from '../components/UI/AccountSyncPublisher';
import { browser } from '../browser/client';
import type { IApp } from '../types';
import type { BrowserState } from '../browser/contracts';
import { AppManager } from '../utils/AppManager';
import { SpaceManager } from '../utils/SpaceManager';
import { assertGroupChanges } from '../utils/groupAccess';
let mockWindowState: { secondary?: boolean; private?: boolean } | undefined;
let mockStoredApps: IApp[] = [];
let mockSpaces: any[] = [];

jest.mock('../browser/client', () => ({
  browser: { accountSync: jest.fn(async () => ({})), onAccountSyncWorkspace: jest.fn(() => () => {}), onPreferences: jest.fn(() => () => {}) },
}));
jest.mock('../utils/SpaceManager', () => {
  const spaces: unknown[] = [];
  return { useSpaces: () => ({ spaces }), SpaceManager: { getAll: () => mockSpaces, activeId: () => 'default',
    select: jest.fn(), set: jest.fn((next) => { mockSpaces = next; }) } };
});
jest.mock('../utils/AppManager', () => ({ AppManager: { getStored: () => mockStoredApps,
  set: jest.fn((next) => { mockStoredApps = next; }) } }));
jest.mock('../utils/groupAccess', () => ({ assertGroupChanges: jest.fn() }));
jest.mock('../utils/windowWorkspace', () => ({
  windowWorkspace: { state: () => mockWindowState },
}));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockWindowState = undefined;
  mockStoredApps = [];
  mockSpaces = [];
  (browser.accountSync as jest.Mock).mockImplementation(async () => ({}));
  (assertGroupChanges as jest.Mock).mockReset();
});
afterEach(() => jest.useRealTimers());

test('tab loading, title and audio changes do not republish unchanged URLs', () => {
  const tab = {
    id: 'one',
    name: 'Example',
    url: 'https://example.com',
    sessionId: 'group',
    icon: '',
  } as IApp;
  const tabs = [tab];
  mockStoredApps = tabs;
  const state: BrowserState = {
    id: 'one',
    url: tab.url,
    title: 'Example',
    loading: false,
    canGoBack: false,
    canGoForward: false,
  };
  const view = render(
    <AccountSyncPublisher tabs={tabs} states={{ one: state }} />,
  );
  act(() => jest.advanceTimersByTime(500));
  expect(browser.accountSync).toHaveBeenCalledTimes(1);
  view.rerender(
    <AccountSyncPublisher
      tabs={tabs}
      states={{
        one: { ...state, title: 'Music', audible: true, loading: true },
      }}
    />,
  );
  act(() => jest.advanceTimersByTime(1000));
  expect(browser.accountSync).toHaveBeenCalledTimes(1);
  view.rerender(
    <AccountSyncPublisher
      tabs={tabs}
      states={{ one: { ...state, url: 'https://example.com/new' } }}
    />,
  );
  act(() => jest.advanceTimersByTime(500));
  expect(browser.accountSync).toHaveBeenCalledTimes(2);
  expect(browser.accountSync).toHaveBeenLastCalledWith(
    'snapshot',
    expect.objectContaining({
      currentUrls: { one: 'https://example.com/new' },
    }),
  );
  act(() => window.dispatchEvent(new Event('online')));
  expect(browser.accountSync).toHaveBeenLastCalledWith('network-restored');
});

test('applies a remote workspace through shared storage and acknowledges only after both stores succeed', async () => {
  mockStoredApps = [{ id: 'local', name: 'Local', url: 'https://local.test', icon: '' }];
  const remote = { apps: [...mockStoredApps, { id: 'remote', name: 'Remote', url: 'https://remote.test', icon: '' }],
    spaces: [{ id: 'default', name: 'Personal', color: 'iris', folders: [] }], syncToken: 'proposal' };
  (browser.accountSync as jest.Mock).mockResolvedValueOnce(remote).mockResolvedValue({});
  render(<AccountSyncPublisher tabs={mockStoredApps} states={{}} />);
  await act(async () => { jest.advanceTimersByTime(500); });
  expect(assertGroupChanges).toHaveBeenCalled();
  expect(AppManager.set).toHaveBeenCalledWith(remote.apps, { shared: true });
  expect(SpaceManager.set).toHaveBeenCalledWith(remote.spaces);
  expect(browser.accountSync).toHaveBeenCalledWith('workspace-applied', { syncToken: 'proposal' });
});

test('ignores a remote response after the user edits the saved workspace', async () => {
  let release: (result: any) => void = () => {};
  (browser.accountSync as jest.Mock).mockImplementation(() => new Promise((resolve) => { release = resolve; }));
  render(<AccountSyncPublisher tabs={[]} states={{}} />);
  act(() => jest.advanceTimersByTime(500));
  mockStoredApps = [{ id: 'new-local', name: 'Just added', url: 'https://local.test', icon: '' }];
  await act(async () => { release({ apps: [], spaces: [], syncToken: 'stale' }); });
  expect(AppManager.set).not.toHaveBeenCalled();
  expect(browser.accountSync).not.toHaveBeenCalledWith('workspace-applied', expect.anything());
});

test('protected groups block application and report a pending workspace instead of acknowledging it', async () => {
  (assertGroupChanges as jest.Mock).mockImplementation(() => { throw new Error('Unlock this group'); });
  (browser.accountSync as jest.Mock).mockResolvedValueOnce({ apps: [], spaces: [], syncToken: 'locked' }).mockResolvedValue({});
  render(<AccountSyncPublisher tabs={[]} states={{}} />);
  await act(async () => { jest.advanceTimersByTime(500); });
  expect(AppManager.set).not.toHaveBeenCalled();
  expect(browser.accountSync).toHaveBeenCalledWith('workspace-apply-failed', { syncToken: 'locked' });
});

test('disabling sync invalidates a pending restore before it reaches storage', async () => {
  let release: (result: any) => void = () => {};
  (browser.accountSync as jest.Mock).mockImplementation(() => new Promise((resolve) => { release = resolve; }));
  render(<AccountSyncPublisher tabs={[]} states={{}} />);
  act(() => jest.advanceTimersByTime(500));
  const [changed] = (browser.onPreferences as jest.Mock).mock.calls[0];
  act(() => changed({ cloudSync: { enabled: false, provider: 'kudiumbrowser' } }));
  await act(async () => { release({ apps: [], spaces: [], syncToken: 'cancelled' }); });
  expect(AppManager.set).not.toHaveBeenCalled();
});

test.each([{ secondary: true }, { private: true }])('does not publish a partial or private workspace %p', state => {
  mockWindowState = state;
  render(<AccountSyncPublisher tabs={[]} states={{}} />);
  act(() => jest.advanceTimersByTime(500));
  expect(browser.accountSync).not.toHaveBeenCalled();
});
