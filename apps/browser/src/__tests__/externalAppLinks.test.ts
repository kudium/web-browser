import { EventEmitter } from 'events';
import { shell } from 'electron';
import { handleExternalAppLink } from '../main/externalAppLinks';
import { showBrowserDialog } from '../main/dialogs';
import { getBrowserPreferences } from '../main/preferences';
import { getSiteSettings, updateSiteSettings } from '../main/siteSettings';

jest.mock('electron', () => ({ shell: { openExternal: jest.fn() }, app: {} }));
jest.mock('../main/dialogs', () => ({
  showBrowserDialog: jest.fn(),
  websitePermissionDialog: jest.fn(() => ({ message: 'Open another app?' })),
}));
jest.mock('../main/preferences', () => ({ getBrowserPreferences: jest.fn() }));
jest.mock('../main/siteSettings', () => ({
  ...jest.requireActual('../main/siteSettings'),
  getSiteSettings: jest.fn(), updateSiteSettings: jest.fn(),
}));
const window = { isDestroyed: () => false } as any;
const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function page() {
  return Object.assign(new EventEmitter(), {
    isDestroyed: jest.fn(() => false),
    getURL: jest.fn(() => 'https://workspace.slack.com/launch'),
  }) as any;
}
beforeEach(() => {
  jest.clearAllMocks();
  (getBrowserPreferences as jest.Mock).mockReturnValue({ permissions: 'ask' });
  (getSiteSettings as jest.Mock).mockReturnValue({ permissions: {} });
  (showBrowserDialog as jest.Mock).mockResolvedValue({ response: 1 });
  (shell.openExternal as jest.Mock).mockResolvedValue(undefined);
});
it('reviews a Slack link through website permissions and launches once for duplicate navigation events', async () => {
  const contents = page();
  for (let i=0;i<2;i++) expect(handleExternalAppLink(contents, window, 'profile', 'slack://open?team=private')).toBe(true);
  await tick();
  expect(showBrowserDialog).toHaveBeenCalledTimes(1);
  expect(shell.openExternal).toHaveBeenCalledTimes(1);
  expect(shell.openExternal).toHaveBeenCalledWith('slack://open?team=private');
  expect(JSON.stringify((showBrowserDialog as jest.Mock).mock.calls)).not.toContain('private');
});
it('denying preserves the website without launching', async () => {
  (showBrowserDialog as jest.Mock).mockResolvedValue({ response: 0 });
  handleExternalAppLink(page(), window, 'profile', 'slack://open');
  await tick(); expect(shell.openExternal).not.toHaveBeenCalled();
});
it('uses protocol-specific saved approval and respects a different profile block', async () => {
  (getSiteSettings as jest.Mock).mockImplementation((profile) => ({ permissions: { 'openExternal:slack': profile === 'allowed' ? 'allow' : 'block' } }));
  handleExternalAppLink(page(), window, 'allowed', 'slack://open');
  handleExternalAppLink(page(), window, 'blocked', 'slack://open');
  await tick(); expect(shell.openExternal).toHaveBeenCalledTimes(1);
  expect(showBrowserDialog).not.toHaveBeenCalled();
});
it('cancels a pending review when the document navigates', async () => {
  let answer!: (value: any) => void;
  (showBrowserDialog as jest.Mock).mockReturnValue(new Promise(resolve => { answer = resolve; }));
  const contents = page(); handleExternalAppLink(contents, window, 'profile', 'slack://open');
  contents.emit('did-start-navigation', {}, 'https://other.example', false);
  contents.getURL.mockReturnValue('https://other.example');
  answer({ response: 1, checkboxChecked: true }); await tick();
  expect(shell.openExternal).not.toHaveBeenCalled();
  expect(updateSiteSettings).not.toHaveBeenCalled();
});
it.each(['https://slack.com', 'file:///etc/passwd', 'javascript:alert(1)', 'slack://user:password@open', 'not a URL'])('leaves unsafe or browser-owned URLs to existing navigation guards: %s', async target => {
  expect(handleExternalAppLink(page(), window, 'profile', target)).toBe(false);
  await tick(); expect(shell.openExternal).not.toHaveBeenCalled();
  expect(showBrowserDialog).not.toHaveBeenCalled();
});
it('does not launch from subframes or local browser UI', async () => {
  handleExternalAppLink(page(), window, 'profile', 'slack://open', false);
  const local = page(); local.getURL.mockReturnValue('file:///browser.html');
  handleExternalAppLink(local, window, 'profile', 'slack://open');
  await tick(); expect(shell.openExternal).not.toHaveBeenCalled();
});
it('explains launch failure without exposing the target and allows retry', async () => {
  (shell.openExternal as jest.Mock).mockRejectedValue(new Error('private target'));
  const contents = page(); handleExternalAppLink(contents, window, 'profile', 'slack://open?token=private');
  await tick(); expect(showBrowserDialog).toHaveBeenLastCalledWith(window, expect.objectContaining({message:'Could not open the app'}));
  expect(JSON.stringify((showBrowserDialog as jest.Mock).mock.calls)).not.toContain('private');
  (shell.openExternal as jest.Mock).mockResolvedValue(undefined);
  handleExternalAppLink(contents, window, 'profile', 'slack://open?token=private');
  await tick(); expect(shell.openExternal).toHaveBeenCalledTimes(2);
});
