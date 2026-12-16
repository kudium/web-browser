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
const startPageURL = process.env.NODE_ENV === 'development'
  ? new URL('/kudium-new-tab?v=8', window.location.origin).href
  : 'https://browser.kudium.com/new-tab';
const startPageOrigin = new URL(startPageURL).origin;

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.removeItem('kudiumbrowser-search-engine');
  localStorage.removeItem('kudiumbrowser-search-engines');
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
    startPageURL,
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
    startPageURL,
  );
  expect(
    screen.queryByRole('button', { name: 'Start browsing' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('heading', { name: 'Keep in Dock' }),
  ).not.toBeInTheDocument();
});

it('shows a blank start page with one quiet way to change it', async () => {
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
  expect(screen.getAllByRole('button')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Change start page' }));
  expect(browser.preferences).toHaveBeenCalledWith('open', {
    section: 'appearance',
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
    startPageURL,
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
    startPageURL,
  );
});

it('puts nothing over a custom start page', async () => {
  (browser.preferences as jest.Mock).mockResolvedValue({
    setupCompleted: true,
    startPage: 'custom',
    startPageURL: 'https://example.com/start',
  });
  render(<BrowserWelcome />);
  await screen.findByTitle('Start page website');
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});
it('opens start page Preferences only for the Kudium page it embeds', async () => {
  (browser.preferences as jest.Mock).mockResolvedValue({ setupCompleted: true });
  render(<BrowserWelcome />);
  const frame = (await screen.findByTitle(
    'Start page website',
  )) as HTMLIFrameElement;
  const send = (origin: string, source: Window | null) =>
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { type: 'kudium-new-tab-preferences' },
          origin,
          source,
        }),
      );
    });
  send('https://example.com', frame.contentWindow);
  send(startPageOrigin, window);
  expect(browser.preferences).not.toHaveBeenCalledWith('open', expect.anything());
  send(startPageOrigin, frame.contentWindow);
  expect(browser.preferences).toHaveBeenCalledWith('open', {
    section: 'appearance',
  });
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
    origin = startPageOrigin,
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
  send('https://example.com/', startPageOrigin, window);
  expect(navigate).toHaveBeenCalledTimes(1);
});

it('shares only current group sites and selects an existing tab from the trusted frame', async () => {
  (browser.preferences as jest.Mock).mockResolvedValue({ setupCompleted: true });
  const choose = jest.fn();
  const sites = [
    { id: 'tab-a', name: 'Project', url: 'https://example.com/project', icon: 'file:///private/icon.png' },
    { id: 'blank', name: 'New tab', url: 'about:blank', icon: '' },
    { id: 'secret', name: 'Secret', url: 'https://user:password@example.com/', icon: '' },
  ];
  const view = render(<BrowserWelcome groupSites={sites} onSelectSite={choose} />);
  const frame = await screen.findByTitle('Start page website') as HTMLIFrameElement;
  const post = jest.spyOn(frame.contentWindow!, 'postMessage');
  const send = (data: unknown, source = frame.contentWindow, origin = startPageOrigin) => act(() => {
    window.dispatchEvent(new MessageEvent('message', { data, source, origin }));
  });
  send({ type: 'kudium-new-tab-ready' });
  expect(post).toHaveBeenLastCalledWith({ type: 'kudium-new-tab-sites', sites: [{ id: 'tab-a', title: 'Project', url: 'https://example.com/project', icon: undefined }] }, startPageOrigin);
  send({ type: 'kudium-new-tab-select', id: 'tab-a' });
  send({ type: 'kudium-new-tab-select', id: 'other-group' });
  send({ type: 'kudium-new-tab-select', id: 'tab-a' }, window);
  send({ type: 'kudium-new-tab-select', id: 'tab-a' }, frame.contentWindow, 'https://evil.example');
  expect(choose).toHaveBeenCalledTimes(1);
  expect(choose).toHaveBeenCalledWith('tab-a');
  view.rerender(<BrowserWelcome groupSites={[]} onSelectSite={choose} />);
  expect(post).toHaveBeenLastCalledWith({ type: 'kudium-new-tab-sites', sites: [] }, startPageOrigin);
  send({ type: 'kudium-new-tab-select', id: 'tab-a' });
  expect(choose).toHaveBeenCalledTimes(1);
});

it('does not share group sites with a custom start page', async () => {
  (browser.preferences as jest.Mock).mockResolvedValue({ setupCompleted: true, startPage: 'custom', startPageURL: 'https://example.com/' });
  const choose = jest.fn();
  render(<BrowserWelcome groupSites={[{ id: 'tab-a', name: 'Project', url: 'https://example.com/project', icon: '' }]} onSelectSite={choose} />);
  const frame = await screen.findByTitle('Start page website') as HTMLIFrameElement;
  const post = jest.spyOn(frame.contentWindow!, 'postMessage');
  fireEvent.load(frame);
  act(() => window.dispatchEvent(new MessageEvent('message', { data: { type: 'kudium-new-tab-ready' }, source: frame.contentWindow, origin: startPageOrigin })));
  expect(post).not.toHaveBeenCalled();
});

it('recognizes the dedicated hosted start page saved as a custom URL', async () => {
  (browser.preferences as jest.Mock).mockResolvedValue({ setupCompleted: true, startPage: 'custom', startPageURL: 'https://browser.kudium.com/new-tab' });
  render(<BrowserWelcome />);
  const frame = await screen.findByTitle('Start page website') as HTMLIFrameElement;
  expect(frame.src).toBe(startPageURL);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('updates the embedded accent when the space color changes, including settings previews', async () => {
  (browser.preferences as jest.Mock).mockResolvedValue({ setupCompleted: true });
  const view = render(<BrowserWelcome preview accentColor="#568fe0" />);
  const frame = await screen.findByTitle('Start page website') as HTMLIFrameElement;
  const post = jest.spyOn(frame.contentWindow!, 'postMessage');
  fireEvent.load(frame);
  expect(post).toHaveBeenLastCalledWith({ type: 'kudium-new-tab-appearance', accent: '#568fe0', preferences: false }, startPageOrigin);
  view.rerender(<BrowserWelcome preview accentColor="#df6363" />);
  expect(post).toHaveBeenLastCalledWith({ type: 'kudium-new-tab-appearance', accent: '#df6363', preferences: false }, startPageOrigin);
  view.rerender(<BrowserWelcome preview accentColor="url(javascript:bad)" />);
  expect(post).toHaveBeenLastCalledWith({ type: 'kudium-new-tab-appearance', accent: null, preferences: false }, startPageOrigin);
  expect(post.mock.calls.some(([data]) => data.type === 'kudium-new-tab-sites')).toBe(false);
});

it('resolves start-page searches with the current address-bar engine and custom engines', async () => {
  (browser.preferences as jest.Mock).mockResolvedValue({ setupCompleted: true });
  const navigate = jest.fn();
  render(<BrowserWelcome onNavigate={navigate} />);
  const frame = await screen.findByTitle('Start page website') as HTMLIFrameElement;
  expect(frame.getAttribute('sandbox')?.split(' ')).toContain('allow-forms');
  const search = (query: unknown, origin = startPageOrigin) => act(() => window.dispatchEvent(new MessageEvent('message', { source: frame.contentWindow, origin, data: { type: 'kudium-new-tab-search', query } })));
  search('browser tips');
  expect(navigate).toHaveBeenLastCalledWith('https://duckduckgo.com/?q=browser%20tips');
  localStorage.setItem('kudiumbrowser-search-engine', 'bing');
  search('browser tips');
  expect(navigate).toHaveBeenLastCalledWith('https://www.bing.com/search?q=browser%20tips');
  localStorage.setItem('kudiumbrowser-search-engines', JSON.stringify([{ id: 'custom', name: 'Custom', url: 'https://search.example.com/find?query=%s' }]));
  localStorage.setItem('kudiumbrowser-search-engine', 'custom');
  search('a & b');
  expect(navigate).toHaveBeenLastCalledWith('https://search.example.com/find?query=a%20%26%20b');
  search('example.com/path');
  expect(navigate).toHaveBeenLastCalledWith('https://example.com/path');
  search('http://localhost:8989/');
  expect(navigate).toHaveBeenLastCalledWith('http://localhost:8989/');
  search('https://user:password@example.com');
  search('kudium://tab/private');
  search('hello', 'https://evil.example');
  search('x'.repeat(2049));
  expect(navigate).toHaveBeenCalledTimes(5);
});
