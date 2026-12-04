import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { BrowserWelcome } from '../components/UI/BrowserWelcome';
import { browser } from '../browser/client';
jest.mock('../browser/client', () => ({
  browser: {
    preferences: jest.fn(),
    preferenceAction: jest.fn(),
    onPreferences: jest.fn(() => () => {}),
  },
}));
beforeEach(() => {
  jest.clearAllMocks();
  (browser.preferences as jest.Mock).mockResolvedValue({
    setupCompleted: false,
  });
  (browser.preferenceAction as jest.Mock).mockResolvedValue({
    platform: 'darwin',
    systemSetupAvailable: true,
    defaultBrowser: false,
    openAtLogin: false,
  });
});
async function goToSetup() {
  fireEvent.click(
    await screen.findByRole('button', { name: 'Make yourself at home' }),
  );
}
it('shows all options together and applies only the clicked setting', async () => {
  render(<BrowserWelcome />);
  await goToSetup();
  expect(
    await screen.findByRole('heading', { name: 'Default browser' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('heading', { name: 'Keep in Dock' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('heading', { name: 'Open at login' }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Enable' }));
  await waitFor(() =>
    expect(browser.preferenceAction).toHaveBeenCalledWith(
      'enable-open-at-login',
    ),
  );
  expect(browser.preferenceAction).not.toHaveBeenCalledWith(
    'set-default-browser',
  );
  expect(browser.preferenceAction).not.toHaveBeenCalledWith(
    'reveal-app-for-dock',
  );
});
it('starts browsing without changing optional settings', async () => {
  render(<BrowserWelcome />);
  await goToSetup();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Start browsing' }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Start browsing' }),
    ).not.toBeInTheDocument(),
  );
  expect(screen.getByTitle('Start page website')).toHaveAttribute(
    'src',
    'https://browser.kudium.com/new-tab',
  );
  expect(browser.preferenceAction).toHaveBeenCalledTimes(1);
});
it('disables system actions when running outside the installed app', async () => {
  (browser.preferenceAction as jest.Mock).mockResolvedValue({
    platform: 'darwin',
    systemSetupAvailable: false,
  });
  render(<BrowserWelcome />);
  await goToSetup();
  expect(
    await screen.findByRole('button', { name: 'Make default' }),
  ).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Show in Finder' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Enable' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Start browsing' })).toBeEnabled();
});
it('remembers completed onboarding', async () => {
  (browser.preferences as jest.Mock).mockResolvedValue({
    setupCompleted: true,
  });
  render(<BrowserWelcome />);
  expect(await screen.findByTitle('Start page website')).toHaveAttribute(
    'src',
    'https://browser.kudium.com/new-tab',
  );
  expect(
    screen.queryByRole('button', { name: 'Start browsing' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('heading', { name: 'Keep in Dock' }),
  ).not.toBeInTheDocument();
});

it('shows a blank start page with browser shortcuts after setup', async () => {
  (browser.preferences as jest.Mock).mockResolvedValue({
    setupCompleted: true,
    startPage: 'blank',
  });
  render(<BrowserWelcome />);
  expect(
    await screen.findByText(
      'Open a tab or enter an address to start browsing.',
    ),
  ).toBeInTheDocument();
  expect(screen.queryByTitle('Start page website')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Manage global hooks' }));
  expect(browser.preferences).toHaveBeenCalledWith('open', {
    section: 'hooks',
  });
});

it('updates the open start page when its saved Preferences change', async () => {
  render(<BrowserWelcome />);
  await screen.findByRole('heading', { name: 'A place for everything.' });
  const receive = (browser.onPreferences as jest.Mock).mock.calls.at(-1)[0];
  act(() => receive({ setupCompleted: true, startPage: 'blank' }));
  expect(
    screen.getByText('Open a tab or enter an address to start browsing.'),
  ).toBeInTheDocument();
  act(() =>
    receive({
      setupCompleted: true,
      startPage: 'custom',
      startPageURL: 'https://example.com/start',
    }),
  );
  expect(screen.getByTitle('Start page website')).toHaveAttribute(
    'src',
    'https://example.com/start',
  );
  act(() => receive({ setupCompleted: true, startPage: 'kudium' }));
  expect(screen.getByTitle('Start page website')).toHaveAttribute(
    'src',
    'https://browser.kudium.com/new-tab',
  );
});
it('uses a custom HTTP(S) start page and rejects privileged URLs even in saved data', async () => {
  (browser.preferences as jest.Mock).mockResolvedValue({
    setupCompleted: true,
    startPage: 'custom',
    startPageURL: 'https://example.com/start',
  });
  const view = render(<BrowserWelcome preview />);
  expect(await screen.findByTitle('Start page website')).toHaveAttribute(
    'src',
    'https://example.com/start',
  );
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  view.unmount();
  (browser.preferences as jest.Mock).mockResolvedValue({
    setupCompleted: true,
    startPage: 'custom',
    startPageURL: 'javascript:alert(1)',
  });
  render(<BrowserWelcome />);
  expect(await screen.findByTitle('Start page website')).toHaveAttribute(
    'src',
    'https://browser.kudium.com/new-tab',
  );
});

it('replays the tour without changing a saved custom start page', async () => {
  (browser.preferences as jest.Mock).mockResolvedValue({
    setupCompleted: true,
    startPage: 'custom',
    startPageURL: 'https://example.com/start',
  });
  render(<BrowserWelcome />);
  fireEvent.click(await screen.findByRole('button', { name: 'Take a tour' }));
  await screen.findByRole('heading', { name: 'A place for everything.' });
  fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));
  expect(await screen.findByTitle('Start page website')).toHaveAttribute(
    'src',
    'https://example.com/start',
  );
  expect(browser.preferences).not.toHaveBeenCalledWith(
    'update',
    expect.anything(),
  );
  expect(browser.preferenceAction).not.toHaveBeenCalled();
});
it('does not launch setup or load websites for the passive first-launch placeholder', async () => {
  render(<BrowserWelcome passive />);
  await screen.findByText('Open a tab or enter an address to start browsing.');
  expect(screen.queryByTitle('Start page website')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('heading', { name: 'A place for everything.' }),
  ).not.toBeInTheDocument();
  expect(browser.preferenceAction).not.toHaveBeenCalled();
});
it('does not load preferences or first-launch setup in a private window', async () => {
  render(<BrowserWelcome privateMode />);
  await screen.findByRole('heading', { name: 'Private browsing' });
  expect(browser.preferences).not.toHaveBeenCalled();
  expect(browser.preferenceAction).not.toHaveBeenCalled();
});

it('accepts navigation only from the hosted start frame and rejects unsafe URLs', async () => {
  (browser.preferences as jest.Mock).mockResolvedValue({
    setupCompleted: true,
  });
  const navigate = jest.fn();
  render(<BrowserWelcome onNavigate={navigate} />);
  const frame = (await screen.findByTitle(
    'Start page website',
  )) as HTMLIFrameElement;
  const send = (
    url: string,
    origin = 'https://browser.kudium.com',
    source = frame.contentWindow,
  ) =>
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin,
          source,
          data: { type: 'kudium-new-tab-open', url },
        }),
      );
    });
  send('https://example.com/');
  expect(navigate).toHaveBeenCalledWith('https://example.com/');
  send('javascript:alert(1)');
  send('file:///etc/passwd');
  send('https://user:password@example.com/');
  send('https://example.com/', 'https://evil.example');
  send('https://example.com/', 'https://browser.kudium.com', window);
  expect(navigate).toHaveBeenCalledTimes(1);
});
