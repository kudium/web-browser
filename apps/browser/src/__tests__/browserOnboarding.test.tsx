import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { BrowserOnboarding } from '../components/UI/BrowserOnboarding';
import { browser } from '../browser/client';
import { EXTERNAL_AI_SETUP_COMMAND } from '../browser/onboarding';
jest.mock('../browser/client', () => ({
  browser: { preferenceAction: jest.fn() },
}));
beforeEach(() => {
  jest.clearAllMocks();
  (browser.preferenceAction as jest.Mock).mockResolvedValue({
    platform: 'darwin',
    systemSetupAvailable: true,
    defaultBrowser: false,
    openAtLogin: false,
  });
});
it('introduces all feature families without running actions or probing system setup', () => {
  const complete = jest.fn();
  const action = jest.fn();
  render(<BrowserOnboarding onComplete={complete} onAction={action} />);
  for (const title of [
    'Groups with their own sessions',
    'Collections',
    'Focus mode',
  ])
    expect(screen.getByText(title)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  for (const title of ['Notes', 'Todos', 'AI chat'])
    expect(screen.getByText(title)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  for (const title of ['A built-in terminal', 'Custom panels', 'Email aliases'])
    expect(screen.getByText(title)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(screen.getByText(EXTERNAL_AI_SETUP_COMMAND)).toBeInTheDocument();
  expect(complete).not.toHaveBeenCalled();
  expect(action).not.toHaveBeenCalled();
  expect(browser.preferenceAction).not.toHaveBeenCalled();
});
it('opens a feature only after completing setup, and only on an explicit action', async () => {
  let completePending!: () => void;
  const complete = jest.fn(
    () =>
      new Promise<void>((resolve) => {
        completePending = resolve;
      }),
  );
  const action = jest.fn();
  render(<BrowserOnboarding onComplete={complete} onAction={action} />);
  fireEvent.click(
    screen.getByRole('button', { name: /Groups with their own sessions/ }),
  );
  expect(
    screen.getByText(/Each tab group has its own cookies/),
  ).toBeInTheDocument();
  expect(action).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Create a group' }));
  expect(complete).toHaveBeenCalledTimes(1);
  expect(action).not.toHaveBeenCalled();
  await act(async () => completePending());
  expect(action).toHaveBeenCalledWith('group');
});
it('keeps the tour recoverable if saving completion fails', async () => {
  const complete = jest
    .fn()
    .mockRejectedValueOnce(new Error('Could not save'))
    .mockResolvedValue(undefined);
  render(<BrowserOnboarding onComplete={complete} />);
  fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
  expect(screen.getByRole('button', { name: 'Skip tour' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Skip tour' }));
  await waitFor(() => expect(complete).toHaveBeenCalledTimes(2));
});
it('copies the connector command without enabling external control', async () => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  const action = jest.fn();
  render(<BrowserOnboarding onComplete={jest.fn()} onAction={action} />);
  fireEvent.click(screen.getByRole('button', { name: 'Work with your AI' }));
  fireEvent.click(screen.getByRole('button', { name: 'Copy setup command' }));
  await screen.findByRole('button', { name: 'Command copied' });
  expect(writeText).toHaveBeenCalledWith('npx @kudiumbrowser/mcp setup');
  expect(action).not.toHaveBeenCalled();
  expect(browser.preferenceAction).not.toHaveBeenCalled();
});
it('ignores clipboard work after leaving its page', async () => {
  let completePending!: () => void;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: jest.fn(
        () =>
          new Promise<void>((resolve) => {
            completePending = resolve;
          }),
      ),
    },
  });
  render(<BrowserOnboarding onComplete={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Work with your AI' }));
  fireEvent.click(screen.getByRole('button', { name: 'Copy setup command' }));
  fireEvent.click(screen.getByRole('button', { name: 'Everyday essentials' }));
  await act(async () => completePending());
  fireEvent.click(screen.getByRole('button', { name: 'Work with your AI' }));
  expect(
    screen.getByRole('button', { name: 'Copy setup command' }),
  ).toBeInTheDocument();
});
it('supports keyboard navigation and marks the current page', () => {
  render(<BrowserOnboarding onComplete={jest.fn()} />);
  fireEvent.keyDown(
    screen.getByRole('heading', { name: 'A place for everything.' }),
    { key: 'ArrowRight' },
  );
  expect(
    screen.getByRole('button', { name: 'Everyday essentials' }),
  ).toHaveAttribute('aria-current', 'step');
  fireEvent.keyDown(
    screen.getByRole('heading', { name: 'Ideas become action.' }),
    { key: 'ArrowLeft' },
  );
  expect(
    screen.getByRole('button', { name: 'Your workspace' }),
  ).toHaveAttribute('aria-current', 'step');
});
it('does not claim that showing Finder pinned the app in the Dock', async () => {
  render(<BrowserOnboarding onComplete={jest.fn()} />);
  fireEvent.click(
    screen.getByRole('button', { name: 'Make yourself at home' }),
  );
  fireEvent.click(
    await screen.findByRole('button', { name: 'Show in Finder' }),
  );
  expect(
    await screen.findByRole('button', { name: 'Show again' }),
  ).toBeEnabled();
  expect(browser.preferenceAction).toHaveBeenCalledWith('reveal-app-for-dock');
  expect(browser.preferenceAction).toHaveBeenCalledTimes(2);
});
it('can finish when system setup is unavailable', async () => {
  (browser.preferenceAction as jest.Mock).mockRejectedValue(
    new Error('offline'),
  );
  const complete = jest.fn();
  render(<BrowserOnboarding onComplete={complete} />);
  fireEvent.click(
    screen.getByRole('button', { name: 'Make yourself at home' }),
  );
  await screen.findByRole('alert');
  expect(screen.getByRole('button', { name: 'Make default' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Start browsing' }));
  await waitFor(() => expect(complete).toHaveBeenCalledTimes(1));
});

it('keeps one preview while exploring features and resets it when changing chapters', () => {
  const complete = jest.fn();
  const action = jest.fn();
  const { container } = render(<BrowserOnboarding onComplete={complete} onAction={action} />);
  expect(container.querySelectorAll('.onboarding-preview')).toHaveLength(1);
  expect(container.querySelector('.onboarding-feature-icon, .onboarding-eyebrow, .onboarding-page-count')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Collections/ }));
  expect(container.querySelector('.onboarding-art-collection')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Focus mode/ }));
  expect(container.querySelector('.onboarding-art-focus')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  expect(container.querySelector('.onboarding-art-note')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Choose groups to focus' })).not.toBeInTheDocument();
  expect(complete).not.toHaveBeenCalled();
  expect(action).not.toHaveBeenCalled();
});
