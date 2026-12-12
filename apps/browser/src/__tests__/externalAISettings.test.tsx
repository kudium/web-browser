import '@testing-library/jest-dom';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { ExternalAISettings } from '../components/View/Settings/ExternalAISettings';

beforeEach(() => {
  const status = {
    enabled: false,
    running: false,
    port: 43187,
    url: 'http://127.0.0.1:43187/mcp',
  };
  Object.assign(window, {
    electron: {
      browser: {
        preferences: jest
          .fn()
          .mockResolvedValue({ writeBrowserInstructions: true }),
      },
      ai: {
        personalAgents: jest.fn().mockResolvedValue({
          agents: [
            {
              id: 'hermes',
              state: 'missing',
              configPath: '/fixture/.hermes/config.yaml',
            },
            {
              id: 'openclaw',
              state: 'missing',
              configPath: '/fixture/.openclaw/openclaw.json',
            },
          ],
        }),
        mcpStatus: jest.fn().mockResolvedValue(status),
        onMCP: jest.fn(() => () => {}),
        mcpUpdate: jest
          .fn()
          .mockResolvedValue({ ...status, enabled: true, running: true }),
        mcpConnection: jest.fn().mockResolvedValue({
          mcpServers: {
            kudiumbrowser: {
              url: status.url,
              headers: { Authorization: 'Bearer test-token' },
            },
          },
        }),
        mcpStdio: jest.fn().mockResolvedValue({
          mcpServers: {
            kudiumbrowser: { command: 'node', args: ['bridge.cjs'] },
          },
        }),
      },
    },
  });
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: jest.fn().mockResolvedValue(undefined) },
  });
});

it('offers enable while off, then displays and copies the selected configuration', async () => {
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  await screen.findByText('External control is off.');
  fireEvent.click(
    screen.getByRole('switch', { name: 'Enable external control' }),
  );
  await waitFor(() =>
    expect(
      (screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value,
    ).toContain('Bearer test-token'),
  );
  expect(window.electron.ai.mcpUpdate).toHaveBeenCalledWith({
    enabled: true,
    port: 43187,
    rotate: false,
  });
  fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
  await waitFor(() =>
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      (screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value,
    ),
  );
  fireEvent.change(screen.getByLabelText('Client configuration'), {
    target: { value: 'stdio' },
  });
  await waitFor(() =>
    expect(
      (screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value,
    ).toContain('bridge.cjs'),
  );
});

it('recovers from a failed status request without leaving enable permanently disabled', async () => {
  (window.electron.ai.mcpStatus as jest.Mock).mockRejectedValueOnce(
    new Error('Service unavailable'),
  );
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  await screen.findByText(/Service unavailable/);
  expect(
    screen.getByRole('switch', { name: 'Enable external control' }),
  ).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Retry connection' }));
  await waitFor(() =>
    expect(screen.queryByText(/Service unavailable/)).not.toBeInTheDocument(),
  );
});

it('rechecks service state on focus and enables copy for a running service', async () => {
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  await screen.findByText('External control is off.');
  (window.electron.ai.mcpStatus as jest.Mock).mockResolvedValue({
    enabled: true,
    running: true,
    port: 43187,
    url: 'http://127.0.0.1:43187/mcp',
  });
  fireEvent(window, new Event('focus'));
  await screen.findByText('Running');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Copy' })).toBeEnabled(),
  );
  expect(screen.getByText('http://127.0.0.1:43187/mcp')).toBeInTheDocument();
});

it('reconnects an enabled service after a startup failure', async () => {
  (window.electron.ai.mcpStatus as jest.Mock).mockResolvedValue({
    enabled: true,
    running: false,
    port: 43187,
    error: 'Port occupied',
  });
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  await screen.findByText(/Port occupied/);
  fireEvent.click(screen.getByRole('button', { name: 'Retry connection' }));
  await screen.findByText('Running');
  expect(window.electron.ai.mcpUpdate).toHaveBeenCalledWith({
    enabled: true,
    port: 43187,
    rotate: false,
  });
});

it('allows disabling a running service even when the edited port is invalid', async () => {
  (window.electron.ai.mcpStatus as jest.Mock).mockResolvedValue({
    enabled: true,
    running: true,
    port: 43187,
    url: 'http://127.0.0.1:43187/mcp',
  });
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  await screen.findByText('Running');
  fireEvent.change(screen.getByLabelText('Local port'), {
    target: { value: '80' },
  });
  expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
  expect(
    screen.queryByRole('button', { name: 'Check status' }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('switch', { name: 'Enable external control' }),
  ).toBeEnabled();
  fireEvent.click(
    screen.getByRole('switch', { name: 'Enable external control' }),
  );
  await waitFor(() =>
    expect(window.electron.ai.mcpUpdate).toHaveBeenCalledWith({
      enabled: false,
      port: 43187,
      rotate: false,
    }),
  );
});

it('clears a stale connection error when focus discovers a healthy service', async () => {
  (window.electron.ai.mcpStatus as jest.Mock).mockRejectedValueOnce(
    new Error('Connection lost'),
  );
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  await screen.findByText(/Connection lost/);
  (window.electron.ai.mcpStatus as jest.Mock).mockResolvedValue({
    enabled: true,
    running: true,
    port: 43187,
    url: 'http://127.0.0.1:43187/mcp',
  });
  fireEvent(window, new Event('focus'));
  await screen.findByText('Running');
  expect(screen.queryByText(/Connection lost/)).not.toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Copy' })).toBeEnabled(),
  );
});

it('keeps a healthy connection usable without offering a disruptive reconnect', async () => {
  (window.electron.ai.mcpStatus as jest.Mock).mockResolvedValue({
    enabled: true,
    running: true,
    port: 43187,
    url: 'http://127.0.0.1:43187/mcp',
  });
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  await screen.findByText('Running');
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Copy' })).toBeEnabled(),
  );
  expect(
    screen.queryByRole('button', { name: 'Reconnect' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Retry' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reset access tokens' })).toBeEnabled();
  expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
  expect(window.electron.ai.mcpUpdate).not.toHaveBeenCalled();
});

it('retries loading visible configuration after a connection error', async () => {
  (window.electron.ai.mcpStatus as jest.Mock).mockResolvedValue({
    enabled: true,
    running: true,
    port: 43187,
    url: 'http://127.0.0.1:43187/mcp',
  });
  (window.electron.ai.mcpConnection as jest.Mock).mockRejectedValueOnce(
    new Error('Configuration unavailable'),
  );
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  await screen.findByText(/Configuration unavailable/);
  expect(screen.getByRole('button', { name: 'Copy' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Copy' })).toBeEnabled(),
  );
  expect(
    screen.queryByText(/Configuration unavailable/),
  ).not.toBeInTheDocument();
  expect(
    (screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value,
  ).toContain('Bearer test-token');
});

it('resumes a human-paused connection without restarting MCP or changing its token', async () => {
  const status = {
    enabled: true,
    running: true,
    paused: true,
    port: 43187,
    url: 'http://127.0.0.1:43187/mcp',
  };
  (window.electron.ai.mcpStatus as jest.Mock).mockResolvedValue(status);
  window.electron.ai.resumeExternal = jest.fn(async () => {
    (window.electron.ai.mcpStatus as jest.Mock).mockResolvedValue({
      ...status,
      paused: false,
    });
  });
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  await screen.findByText('Paused by you');
  fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
  await screen.findByText('Running');
  expect(window.electron.ai.resumeExternal).toHaveBeenCalledTimes(1);
  expect(window.electron.ai.mcpUpdate).not.toHaveBeenCalled();
});

it('connects a detected personal agent without asking the user to copy configuration', async () => {
  const agents = [
    {
      id: 'hermes',
      state: 'available',
      configPath: '/fixture/.hermes/config.yaml',
    },
    {
      id: 'openclaw',
      state: 'missing',
      configPath: '/fixture/.openclaw/openclaw.json',
    },
  ];
  (window.electron.ai.personalAgents as jest.Mock).mockImplementation(
    async (request) => {
      if (request.action === 'connect') {
        agents[0].state = 'configured';
        (window.electron.ai.mcpStatus as jest.Mock).mockResolvedValue({
          enabled: true,
          running: true,
          port: 43187,
          url: 'http://127.0.0.1:43187/mcp',
        });
        return { agents: [...agents], changed: true };
      }
      return { agents };
    },
  );
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  const connectButton = await screen.findByRole('button', {
    name: 'Connect Hermes',
  });
  await waitFor(() => expect(connectButton).toBeEnabled());
  fireEvent.click(connectButton);
  await screen.findByRole('button', { name: 'Disconnect Hermes' });
  expect(window.electron.ai.personalAgents).toHaveBeenCalledWith({
    id: 'hermes',
    action: 'connect',
  });
  await waitFor(() => expect(screen.getByRole('button', { name: 'Copy' })).toBeEnabled());
  expect(screen.getByRole('button', { name: 'Copy' })).toBeVisible();
  expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
  expect(screen.getByText(/Hermes configured/)).toHaveTextContent(
    'Usually available within a minute.',
  );
});

it('locates missing agents and keeps setup failures visible outside advanced settings', async () => {
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  const locate = await screen.findByRole('button', { name: 'Locate OpenClaw' });
  await waitFor(() => expect(locate).toBeEnabled());
  (window.electron.ai.personalAgents as jest.Mock).mockRejectedValueOnce(
    new Error('Choose a valid configuration'),
  );
  fireEvent.click(locate);
  expect(await screen.findByText('Choose a valid configuration')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Check again' })).toBeEnabled();
  expect(window.electron.ai.mcpUpdate).not.toHaveBeenCalled();
});

it('rescans agent configurations when the user returns to Preferences', async () => {
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  await screen.findByRole('button', { name: 'Locate Hermes' });
  (window.electron.ai.personalAgents as jest.Mock).mockResolvedValue({
    agents: [
      {
        id: 'hermes',
        state: 'available',
        configPath: '/fixture/.hermes/config.yaml',
      },
      {
        id: 'openclaw',
        state: 'missing',
        configPath: '/fixture/.openclaw/openclaw.json',
      },
    ],
  });
  fireEvent(window, new Event('focus'));
  await waitFor(() =>
    expect(
      screen.getByRole('button', { name: 'Connect Hermes' }),
    ).toBeEnabled(),
  );
});

it('saves a user tunnel and copies its HTTPS URL with the existing bearer token', async () => {
  const status = {
    enabled: true,
    running: true,
    port: 43187,
    url: 'http://127.0.0.1:43187/mcp',
  };
  (window.electron.ai.mcpStatus as jest.Mock).mockResolvedValue(status);
  (window.electron.ai.mcpUpdate as jest.Mock).mockImplementation(
    async (patch) => ({ ...status, tunnelUrl: patch.tunnelUrl }),
  );
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  await screen.findByText('Running');
  expect(
    screen.queryByLabelText('Custom HTTPS endpoint'),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('option', { name: /^HTTP$/ })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Client configuration'), {
    target: { value: 'tunnel' },
  });
  fireEvent.change(screen.getByLabelText('Tunnel'), { target: { value: 'custom' } });
  fireEvent.change(screen.getByLabelText('Custom HTTPS endpoint'), {
    target: { value: 'https://custom.example/bridge/mcp' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save endpoint' }));
  await screen.findByText(
    'Tunnel endpoint saved. Reachability has not been checked.',
  );
  expect(window.electron.ai.mcpUpdate).toHaveBeenCalledWith({
    enabled: true,
    tunnelUrl: 'https://custom.example/bridge/mcp',
  });
  fireEvent.change(screen.getByLabelText('Client configuration'), {
    target: { value: 'tunnel' },
  });
  fireEvent.change(screen.getByLabelText('Tunnel'), { target: { value: 'custom' } });
  await waitFor(() =>
    expect(
      (screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value,
    ).toContain('https://custom.example/bridge/mcp'),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
  await waitFor(() =>
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      expect.stringContaining('Bearer test-token'),
    ),
  );
  fireEvent.change(screen.getByLabelText('Client configuration'), {
    target: { value: 'http' },
  });
  await waitFor(() =>
    expect(
      (screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value,
    ).toContain(status.url),
  );
});

it('rejects insecure tunnel URLs and keeps unsaved endpoints out of configuration', async () => {
  (window.electron.ai.mcpStatus as jest.Mock).mockResolvedValue({
    enabled: true,
    running: true,
    port: 43187,
    url: 'http://127.0.0.1:43187/mcp',
  });
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  await screen.findByText('Running');
  expect(
    screen.queryByLabelText('Custom HTTPS endpoint'),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('option', { name: /^HTTP$/ })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Client configuration'), {
    target: { value: 'tunnel' },
  });
  fireEvent.change(screen.getByLabelText('Tunnel'), { target: { value: 'custom' } });
  fireEvent.change(screen.getByLabelText('Custom HTTPS endpoint'), {
    target: { value: 'http://custom.example/mcp' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save endpoint' }));
  await screen.findByText(
    'Use HTTPS without credentials, query parameters or a fragment.',
  );
  expect(window.electron.ai.mcpUpdate).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Client configuration'), {
    target: { value: 'tunnel' },
  });
  fireEvent.change(screen.getByLabelText('Tunnel'), { target: { value: 'custom' } });
  expect(screen.getByLabelText('MCP configuration')).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Copy' })).toBeDisabled();
});

it('connects the relay through the native account action and exposes its path URL', async () => {
  const relay = {
    enabled: false,
    paired: false,
    connected: false,
    relayUrl: 'https://browser.kudium.com',
    allowProjectTools: false,
    connectors: [],
    quickTunnel: { running: false, available: true },
  };
  Object.assign(window.electron.ai, {
    mcpStatus: jest.fn().mockResolvedValue({
      enabled: true,
      running: true,
      port: 43187,
      url: 'http://127.0.0.1:43187/mcp',
    }),
    onMCPRelay: jest.fn(() => () => {}),
    mcpRelay: jest.fn(async (request) =>
      request.action === 'status'
        ? relay
        : {
            ...relay,
            enabled: true,
            paired: true,
            connected: true,
            urls: {
              path: 'https://browser.kudium.com/relay/d/abcdefghijklmnop/mcp',
              host: 'https://unused.relay.kudium.com/mcp',
            },
          },
    ),
  });
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: 'relay' } });
  fireEvent.click(
    await screen.findByRole('switch', { name: 'Cloud relay' }),
  );
  await waitFor(() => expect((screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value).toContain('/abcdefghijklmnop/mcp'));
  expect(window.electron.ai.mcpRelay).toHaveBeenCalledWith({
    action: 'enable', enabled: true,
  });
  fireEvent.click(screen.getByRole('button', { name: /^Copy$/ }));
  expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
    expect.stringContaining('https://browser.kudium.com/relay/d/abcdefghijklmnop/mcp'),
  );
});

it('uses only a ready quick tunnel in client configuration and clears its snippet when it stops', async () => {
  let relay = {
    enabled: false,
    paired: false,
    connected: false,
    relayUrl: 'https://browser.kudium.com',
    allowProjectTools: false,
    connectors: [],
    quickTunnel: {
      running: false,
      ready: false,
      available: true,
      url: undefined as string | undefined,
    },
  };
  Object.assign(window.electron.ai, {
    mcpStatus: jest.fn().mockResolvedValue({
      enabled: true,
      running: true,
      port: 43187,
      url: 'http://127.0.0.1:43187/mcp',
    }),
    onMCPRelay: jest.fn(() => () => {}),
    mcpRelay: jest.fn(async (request) => {
      if (request.action === 'quickTunnel')
        relay = {
          ...relay,
          quickTunnel: {
            ...relay.quickTunnel,
            running: request.running,
            ready: request.running,
            url: request.running
              ? 'https://fixture.trycloudflare.com'
              : undefined,
          },
        };
      return relay;
    }),
  });
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  await waitFor(() =>
    expect(
      (screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value,
    ).toContain('127.0.0.1'),
  );
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: 'tunnel' } });
  fireEvent.click(screen.getByRole('button', { name: 'Start tunnel' }));
  await waitFor(() =>
    expect(
      (screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value,
    ).toContain('https://fixture.trycloudflare.com/mcp'),
  );
  expect(
    (screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value,
  ).toContain('Bearer test-token');
  fireEvent.click(screen.getByRole('button', { name: 'Stop tunnel' }));
  await waitFor(() => expect(screen.getByLabelText('MCP configuration')).toHaveValue(''));
  expect(screen.getByRole('button', { name: /^Copy$/ })).toBeDisabled();
  expect(screen.getByLabelText('Client configuration')).toHaveValue('tunnel');
});

it('shows environment limitations without a dead relay switch or connect action', async () => {
  Object.assign(window.electron.ai, {
    onMCPRelay: jest.fn(() => () => {}),
    mcpRelay: jest.fn().mockResolvedValue({
      enabled: false,
      paired: false,
      connected: false,
      relayUrl: 'https://browser.kudium.com',
      account: {
        available: false,
        signedIn: false,
        reason: 'Cloud account pairing is unavailable in private windows.',
      },
      connectors: [],
      quickTunnel: { running: false, available: false },
    }),
  });
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: 'relay' } });
  await screen.findByText(
    'Cloud account pairing is unavailable in private windows.',
  );
  expect(
    screen.queryByRole('switch', { name: 'Cloud relay' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('switch', { name: 'Cloud relay' }),
  ).not.toBeInTheDocument();
});

it('routes a signed-out account to Sync instead of trying to pair', async () => {
  const openAccount = jest.fn();
  Object.assign(window.electron.ai, {
    onMCPRelay: jest.fn(() => () => {}),
    mcpRelay: jest.fn().mockResolvedValue({
      enabled: false,
      paired: false,
      connected: false,
      relayUrl: 'https://browser.kudium.com',
      account: { available: true, signedIn: false },
      connectors: [],
      quickTunnel: { running: false, available: false },
    }),
  });
  render(
    <Theme>
      <ExternalAISettings onOpenAccount={openAccount} />
    </Theme>,
  );
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: 'relay' } });
  fireEvent.click(
    await screen.findByRole('button', { name: 'Sign in' }),
  );
  expect(openAccount).toHaveBeenCalledTimes(1);
  expect(window.electron.ai.mcpRelay).not.toHaveBeenCalledWith({
    action: 'enable', enabled: true,
  });
  expect(window.electron.ai.mcpUpdate).not.toHaveBeenCalled();
  expect(
    screen.queryByRole('switch', { name: 'Cloud relay' }),
  ).not.toBeInTheDocument();
});

it('lets a signed-in user enable external control before connecting and surfaces failure at the relay heading', async () => {
  const relay = {
    enabled: false,
    paired: false,
    connected: false,
    relayUrl: 'https://browser.kudium.com',
    account: { available: true, signedIn: true },
    connectors: [],
    quickTunnel: { running: false, available: false },
  };
  Object.assign(window.electron.ai, {
    onMCPRelay: jest.fn(() => () => {}),
    mcpRelay: jest.fn(async (request) => {
      if (request.action === 'enable')
        throw new Error(
          'Your account session expired. Reconnect in Preferences → Sync.',
        );
      return relay;
    }),
  });
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: 'relay' } });
  const enable = await screen.findByRole('switch', {
    name: 'Enable external control',
  });
  expect(enable).toBeEnabled();
  fireEvent.click(enable);
  const connect = await screen.findByRole('switch', {
    name: 'Cloud relay',
  });
  await waitFor(() => expect(connect).toBeEnabled());
  fireEvent.click(connect);
  const error = await screen.findByRole('alert');
  expect(error).toHaveTextContent('session expired');
  expect(error.closest('.preference-row')).toBe(
    document.querySelector('.ai-relay-settings > .preference-row'),
  );
  expect(window.electron.ai.mcpRelay).toHaveBeenCalledWith({
    action: 'enable', enabled: true,
  });
});

it('shows an external-control startup failure beside the relay instead of silently leaving Connect disabled', async () => {
  Object.assign(window.electron.ai, {
    onMCPRelay: jest.fn(() => () => {}),
    mcpRelay: jest.fn().mockResolvedValue({
      enabled: false,
      paired: false,
      connected: false,
      relayUrl: 'https://browser.kudium.com',
      account: { available: true, signedIn: true },
      connectors: [],
      quickTunnel: { running: false, available: false },
    }),
    mcpUpdate: jest.fn().mockResolvedValue({
      enabled: true,
      running: false,
      port: 43187,
      url: 'http://127.0.0.1:43187/mcp',
    }),
  });
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  fireEvent.click(
    await screen.findByRole('switch', { name: 'Enable external control' }),
  );
  const error = await screen.findByText(
    'External control could not start. Check the local port setting and try again.',
  );
  expect(error.closest('[role="alert"]')).toBeInTheDocument();
  expect(error.closest('.external-ai-settings')).toBeInTheDocument();
  expect(window.electron.ai.mcpRelay).not.toHaveBeenCalledWith({
    action: 'enable', enabled: true,
  });
});

const fixtureStatus = {
  enabled: false,
  running: false,
  port: 43187,
  url: 'http://127.0.0.1:43187/mcp',
};

it('has one master control and does not scan hidden settings or poll status', async () => {
  const timer = jest.spyOn(window, 'setInterval');
  const view = render(
    <Theme>
      <ExternalAISettings active={false} />
    </Theme>,
  );
  expect(window.electron.ai.mcpStatus).not.toHaveBeenCalled();
  expect(window.electron.ai.personalAgents).not.toHaveBeenCalled();
  view.rerender(
    <Theme>
      <ExternalAISettings active />
    </Theme>,
  );
  await screen.findByText('MCP service off');
  expect(
    screen.getAllByRole('switch', { name: 'Enable external control' }),
  ).toHaveLength(1);
  expect(
    screen.queryByRole('button', { name: 'Enable' }),
  ).not.toBeInTheDocument();
  expect(timer.mock.calls.filter(([, delay]) => delay === 5000)).toHaveLength(
    0,
  );
  timer.mockRestore();
});

it('applies live status without rescanning installations or overwriting an edited port', async () => {
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  await screen.findByText('MCP service off');
  fireEvent.change(screen.getByLabelText('Local port'), {
    target: { value: '45000' },
  });
  const scans = (window.electron.ai.personalAgents as jest.Mock).mock.calls
    .length;
  const listener = (window.electron.ai.onMCP as jest.Mock).mock.calls[0][0];
  act(() =>
    listener({ ...fixtureStatus, enabled: true, running: true, port: 43190 }),
  );
  expect(screen.getByLabelText('Local port')).toHaveValue(45000);
  expect(window.electron.ai.personalAgents).toHaveBeenCalledTimes(scans);
});

it('shows paired client limits once, applies returned changes and revokes only the selected client', async () => {
  const clients = [
    { id: 'one', name: 'Codex', createdAt: 1, ceiling: 'standard' },
    { id: 'two', name: 'Claude', createdAt: 2 },
  ];
  Object.assign(window.electron.ai, {
    mcpStatus: jest
      .fn()
      .mockResolvedValue({
        ...fixtureStatus,
        enabled: true,
        running: true,
        clients,
      }),
    mcpClientCeiling: jest
      .fn()
      .mockResolvedValue([{ ...clients[0], ceiling: 'ask' }, clients[1]]),
    mcpRevokeClient: jest.fn().mockResolvedValue([clients[1]]),
  });
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  const limit = await screen.findByRole('combobox', {
    name: 'Permission ceiling for Codex',
  });
  expect(
    screen.getAllByRole('combobox', { name: 'Permission ceiling for Codex' }),
  ).toHaveLength(1);
  expect(screen.queryByText('Connected clients')).not.toBeInTheDocument();
  fireEvent.change(limit, { target: { value: 'ask' } });
  await waitFor(() => expect(limit).toHaveValue('ask'));
  expect(window.electron.ai.mcpClientCeiling).toHaveBeenCalledWith(
    'one',
    'ask',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Revoke Codex' }));
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Revoke Codex' }),
    ).not.toBeInTheDocument(),
  );
  expect(window.electron.ai.mcpRevokeClient).toHaveBeenCalledWith('one');
  expect(
    screen.getByRole('combobox', { name: 'Permission ceiling for Claude' }),
  ).toBeInTheDocument();
});

it('refreshes copied configuration after a token reset without rescanning agents on ordinary events', async () => {
  const running = {
    ...fixtureStatus,
    enabled: true,
    running: true,
    credentialRevision: 0,
  };
  (window.electron.ai.mcpStatus as jest.Mock).mockResolvedValue(running);
  render(
    <Theme>
      <ExternalAISettings />
    </Theme>,
  );
  const config = (await screen.findByLabelText(
    'MCP configuration',
  )) as HTMLTextAreaElement;
  await waitFor(() => expect(config.value).toContain('test-token'));
  const listener = (window.electron.ai.onMCP as jest.Mock).mock.calls[0][0];
  const requests = (window.electron.ai.mcpConnection as jest.Mock).mock.calls
    .length;
  act(() => listener(running));
  expect(window.electron.ai.mcpConnection).toHaveBeenCalledTimes(requests);
  (window.electron.ai.mcpConnection as jest.Mock).mockResolvedValue({
    mcpServers: {
      kudiumbrowser: {
        url: fixtureStatus.url,
        headers: { Authorization: 'Bearer new-test-token' },
      },
    },
  });
  act(() => listener({ ...running, credentialRevision: 1 }));
  await waitFor(() => expect(config.value).toContain('new-test-token'));
});

it('keeps the relay card compact and retries without creating another device', async () => {
  const { MCPRelaySettings } = await import('../components/View/Settings/MCPRelaySettings');
  const relay = { enabled: true, paired: true, connected: false, relayUrl: 'https://browser.kudium.com', deviceId: 'fixture', urls: { path: 'https://browser.kudium.com/relay/d/fixture/mcp' }, reconnectInMs: 1000, error: 'The relay did not respond. Retrying automatically.', allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: true } };
  Object.assign(window.electron.ai, { onMCPRelay: jest.fn(() => () => {}), mcpRelay: jest.fn().mockResolvedValue(relay) });
  render(<Theme><MCPRelaySettings externalEnabled /></Theme>);
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  expect(window.electron.ai.mcpRelay).toHaveBeenCalledWith({ action: 'retry' });
  expect(screen.getByText('Connection details').parentElement).not.toHaveAttribute('open');
  expect(screen.queryByText(/No remote connectors yet/)).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Copy connector URL' })).toHaveClass('workspace-row-action', 'ai-setup-copy');
});

it('does not overwrite a fresh relay connection event with an older command reply', async () => {
  const { MCPRelaySettings } = await import('../components/View/Settings/MCPRelaySettings');
  type Status = import('../browser/mcpRelay').MCPRelayStatus;
  const relay: Status = { enabled: true, paired: true, connected: false, relayUrl: 'https://browser.kudium.com', error: 'Old connection error', allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: true } };
  let emit!: (status: Status) => void;
  let complete!: (status: Status) => void;
  Object.assign(window.electron.ai, { onMCPRelay: jest.fn(listener => { emit = listener; return () => {}; }), mcpRelay: jest.fn(request => request.action === 'status' ? Promise.resolve(relay) : new Promise<Status>(resolve => { complete = resolve; })) });
  render(<Theme><MCPRelaySettings externalEnabled /></Theme>);
  fireEvent.click(screen.getByText('Connection details'));
  fireEvent.click(await screen.findByRole('switch', { name: 'Allow project tools remotely' }));
  act(() => emit({ ...relay, connected: true, error: undefined }));
  await act(async () => complete(relay));
  expect(screen.getByText('Connected')).toBeInTheDocument();
  expect(screen.queryByText('Old connection error')).not.toBeInTheDocument();
});


it('stops the relay spinner and offers recovery when the cloud has lost its device', async () => {
  const { MCPRelaySettings } = await import('../components/View/Settings/MCPRelaySettings');
  const relay: import('../browser/mcpRelay').MCPRelayStatus = {
    enabled: true, paired: true, connected: false, needsPairing: true,
    account: { available: true, signedIn: true },
    relayUrl: 'https://browser.kudium.com', deviceId: 'fixture',
    urls: { path: 'https://browser.kudium.com/relay/d/fixture/mcp' },
    error: 'The cloud relay no longer recognizes this saved device.',
    allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: true },
  };
  Object.assign(window.electron.ai, {
    onMCPRelay: jest.fn(() => () => {}), mcpRelay: jest.fn().mockResolvedValue(relay),
  });
  const { container } = render(<Theme><MCPRelaySettings externalEnabled /></Theme>);
  await screen.findByText('Reconnect required');
  expect(container.querySelector('.ai-relay-spinner')).toBeNull();
  expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(window.electron.ai.mcpRelay).toHaveBeenCalledWith({ action: 'enable', enabled: true });
});

it('bounds a silent relay status request and makes Retry available', async () => {
  const { MCPRelaySettings } = await import('../components/View/Settings/MCPRelaySettings');
  jest.useFakeTimers();
  try {
    Object.assign(window.electron.ai, { onMCPRelay: jest.fn(() => () => {}), mcpRelay: jest.fn(() => new Promise(() => {})) });
    render(<Theme><MCPRelaySettings externalEnabled /></Theme>);
    expect(screen.getByText('Checking relay…')).toBeInTheDocument();
    await act(async () => { await jest.advanceTimersByTimeAsync(5000); });
    expect(screen.getByText('Could not check relay')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not reach Kudium');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeEnabled();
    (window.electron.ai.mcpRelay as jest.Mock).mockResolvedValueOnce({ paired: false, enabled: false, connected: false, relayUrl: 'https://browser.kudium.com', allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: false }, account: { available: true, signedIn: true } });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Retry' })); });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Cloud relay' })).toBeEnabled();
  } finally { jest.useRealTimers(); }
});

it('updates an expired relay account and recovers after sign-in without reopening settings', async () => {
  const { MCPRelaySettings } = await import('../components/View/Settings/MCPRelaySettings');
  type Status = import('../browser/mcpRelay').MCPRelayStatus;
  const relay: Status = { paired: false, enabled: false, connected: false, relayUrl: 'https://browser.kudium.com', allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: false }, account: { available: true, signedIn: true } };
  let emit!: (value: Status) => void; const onOpenAccount = jest.fn();
  Object.assign(window.electron.ai, { onMCPRelay: jest.fn(listener => { emit = listener; return () => {}; }), mcpRelay: jest.fn().mockResolvedValue(relay) });
  render(<Theme><MCPRelaySettings externalEnabled onOpenAccount={onOpenAccount} /></Theme>);
  await screen.findByRole('switch', { name: 'Cloud relay' });
  act(() => emit({ ...relay, account: { available: true, signedIn: false, reason: 'Your account session expired. Sign in again.' } }));
  expect(screen.getByRole('alert')).toHaveTextContent('session expired');
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' })); expect(onOpenAccount).toHaveBeenCalledTimes(1);
  act(() => emit(relay));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('switch', { name: 'Cloud relay' })).toBeEnabled();
});

it('ends a silent relay pairing action with feedback and releases its busy controls', async () => {
  const { MCPRelaySettings } = await import('../components/View/Settings/MCPRelaySettings');
  jest.useFakeTimers();
  try {
    const relay = { paired: false, enabled: false, connected: false, relayUrl: 'https://browser.kudium.com', allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: false }, account: { available: true, signedIn: true } };
    Object.assign(window.electron.ai, { onMCPRelay: jest.fn(() => () => {}), mcpRelay: jest.fn(request => request.action === 'status' ? Promise.resolve(relay) : new Promise(() => {})) });
    render(<Theme><MCPRelaySettings externalEnabled /></Theme>);
    await act(async () => {});
    fireEvent.click(screen.getByRole('switch', { name: 'Cloud relay' }));
    expect(screen.getByRole('switch', { name: 'Cloud relay' })).toBeDisabled();
    await act(async () => { await jest.advanceTimersByTimeAsync(40000); });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not reach Kudium');
    expect(screen.getByRole('switch', { name: 'Cloud relay' })).toBeEnabled();
  } finally { jest.useRealTimers(); }
});

it('cancels relay waits when settings is hidden and ignores late results after it reopens', async () => {
  const { MCPRelaySettings } = await import('../components/View/Settings/MCPRelaySettings');
  type Status = import('../browser/mcpRelay').MCPRelayStatus;
  const relay: Status = { paired: false, enabled: false, connected: false, relayUrl: 'https://browser.kudium.com', allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: false }, account: { available: true, signedIn: true } };
  let complete!: (value: Status) => void;
  Object.assign(window.electron.ai, { onMCPRelay: jest.fn(() => () => {}), mcpRelay: jest.fn(request => request.action === 'status' ? Promise.resolve(relay) : new Promise<Status>(resolve => { complete = resolve; })) });
  const { rerender } = render(<Theme><MCPRelaySettings externalEnabled /></Theme>);
  await waitFor(() => expect(screen.getByRole('switch', { name: 'Cloud relay' })).toBeEnabled());
  fireEvent.click(screen.getByRole('switch', { name: 'Cloud relay' }));
  await act(async () => { rerender(<Theme><MCPRelaySettings externalEnabled active={false} /></Theme>); });
  await act(async () => { rerender(<Theme><MCPRelaySettings externalEnabled /></Theme>); });
  await act(async () => { complete({ ...relay, connected: true, paired: true, enabled: true }); });
  expect(screen.getByRole('switch', { name: 'Cloud relay' })).toBeEnabled();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.queryByText('Connected')).not.toBeInTheDocument();
});

it('keeps a newly connected relay healthy when an older retry rejects', async () => {
  const { MCPRelaySettings } = await import('../components/View/Settings/MCPRelaySettings');
  type Status = import('../browser/mcpRelay').MCPRelayStatus;
  const relay: Status = { paired: true, enabled: true, connected: false, reconnectInMs: 1000, error: 'Could not reach Kudium.', relayUrl: 'https://browser.kudium.com', allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: false } };
  let emit!: (value: Status) => void; let reject!: (reason: Error) => void;
  Object.assign(window.electron.ai, { onMCPRelay: jest.fn(listener => { emit = listener; return () => {}; }), mcpRelay: jest.fn(request => request.action === 'status' ? Promise.resolve(relay) : new Promise<Status>((_resolve, fail) => { reject = fail; })) });
  render(<Theme><MCPRelaySettings externalEnabled /></Theme>);
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
  act(() => emit({ ...relay, connected: true, error: undefined, reconnectInMs: undefined }));
  await act(async () => { reject(new Error('Old retry failed')); });
  expect(screen.getByText('Connected')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('signs in directly in Cloud relay, then enables through one toggle without enabling sync', async () => {
  const { MCPRelaySettings } = await import('../components/View/Settings/MCPRelaySettings');
  type Status = import('../browser/mcpRelay').MCPRelayStatus;
  const relay: Status = { paired: false, enabled: false, connected: false, relayUrl: 'https://browser.kudium.com', allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: false }, account: { available: true, signedIn: false } };
  let emit!: (value: Status) => void;
  const openAccount = jest.fn();
  const accountSync = jest.fn(async () => ({ phase: 'connecting', connected: false, userCode: 'ABCD1234', message: 'Approve this device', remote: [] }));
  Object.assign(window.electron.browser, { accountSync });
  Object.assign(window.electron.ai, { onMCPRelay: jest.fn(listener => { emit = listener; return () => {}; }), mcpRelay: jest.fn(async request => request.action === 'status' ? relay : { ...relay, paired: true, enabled: true, connected: true, account: { available: true, signedIn: true } }) });
  render(<Theme><MCPRelaySettings externalEnabled onOpenAccount={openAccount} /></Theme>);
  fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
  await screen.findByText('ABCD1234');
  expect(accountSync).toHaveBeenCalledWith('connect', { authMode: 'sign-in' });
  expect(openAccount).not.toHaveBeenCalled();
  expect(window.electron.ai.mcpRelay).not.toHaveBeenCalledWith({ action: 'enable', enabled: true });
  act(() => emit({ ...relay, account: { available: true, signedIn: true } }));
  expect(screen.queryByText('ABCD1234')).not.toBeInTheDocument();
  const toggle = screen.getByRole('switch', { name: 'Cloud relay' });
  expect(toggle).toBeEnabled(); fireEvent.click(toggle);
  await screen.findByText('Connected');
  expect(window.electron.ai.mcpRelay).toHaveBeenCalledWith({ action: 'enable', enabled: true });
  expect(accountSync).not.toHaveBeenCalledWith('enable', expect.anything());
});

it('starts existing external control as part of switching cloud relay on', async () => {
  const { MCPRelaySettings } = await import('../components/View/Settings/MCPRelaySettings');
  const relay = { paired: false, enabled: false, connected: false, relayUrl: 'https://browser.kudium.com', allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: false }, account: { available: true, signedIn: true } };
  const enableExternal = jest.fn(async () => true);
  Object.assign(window.electron.ai, { onMCPRelay: jest.fn(() => () => {}), mcpRelay: jest.fn(async request => request.action === 'status' ? relay : { ...relay, paired: true, enabled: true, connected: true }) });
  render(<Theme><MCPRelaySettings externalEnabled={false} onEnableExternal={enableExternal} /></Theme>);
  await waitFor(() => expect(screen.getByRole('switch', { name: 'Cloud relay' })).toBeEnabled());
  fireEvent.click(screen.getByRole('switch', { name: 'Cloud relay' }));
  await screen.findByText('Connected');
  expect(enableExternal).toHaveBeenCalledTimes(1);
  expect(window.electron.ai.mcpRelay).toHaveBeenCalledWith({ action: 'enable', enabled: true });
});

it('copies OAuth relay configuration, follows URL changes and clears it when relay is off', async () => {
  type Status = import('../browser/mcpRelay').MCPRelayStatus;
  const relay: Status = { enabled: true, paired: true, connected: true, relayUrl: 'https://browser.kudium.com', urls: { path: 'https://browser.kudium.com/relay/d/fixture/mcp' }, allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: false } };
  let emit!: (value: Status) => void;
  Object.assign(window.electron.ai, {
    mcpStatus: jest.fn().mockResolvedValue({ enabled: true, running: true, port: 43187, url: 'http://127.0.0.1:43187/mcp' }),
    mcpRelay: jest.fn().mockResolvedValue(relay),
    onMCPRelay: jest.fn(listener => { emit = listener; return () => {}; }),
  });
  render(<Theme><ExternalAISettings /></Theme>);
  await waitFor(() => expect((screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value).toContain('Bearer test-token'));
  (window.electron.ai.mcpConnection as jest.Mock).mockClear();
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: 'relay' } });
  const expected = JSON.stringify({ mcpServers: { kudiumbrowser: { url: relay.urls!.path } } }, null, 2);
  await waitFor(() => expect((screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value).toBe(expected));
  expect(window.electron.ai.mcpConnection).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Reset access tokens' })).not.toBeInTheDocument();
  expect(screen.getByText('Uses OAuth. No access token is included.')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /^Copy$/ }));
  await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expected));
  act(() => emit({ ...relay, urls: { path: 'https://browser.kudium.com/relay/d/updated/mcp' }, quickTunnel: { running: true, ready: true, available: true, url: 'https://fixture.trycloudflare.com' } }));
  await waitFor(() => expect((screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value).toContain('/updated/mcp'));
  expect(screen.getByLabelText('Client configuration')).toHaveValue('relay');
  act(() => emit({ ...relay, enabled: false, connected: false }));
  expect(screen.getByLabelText('MCP configuration')).toHaveValue('');
  expect(screen.getByRole('button', { name: /^Copy$/ })).toBeDisabled();
  await screen.findByText('Off');
  expect(screen.getByLabelText('Client configuration')).toHaveValue('relay');
});

it('ignores a pending local credential reply after selecting cloud relay', async () => {
  let complete!: (value: unknown) => void;
  Object.assign(window.electron.ai, {
    mcpStatus: jest.fn().mockResolvedValue({ enabled: true, running: true, port: 43187, url: 'http://127.0.0.1:43187/mcp' }),
    mcpConnection: jest.fn(() => new Promise(resolve => { complete = resolve; })),
    mcpRelay: jest.fn().mockResolvedValue({ enabled: true, paired: true, connected: true, relayUrl: 'https://browser.kudium.com', urls: { path: 'https://browser.kudium.com/relay/d/fixture/mcp' }, allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: false } }),
    onMCPRelay: jest.fn(() => () => {}),
  });
  render(<Theme><ExternalAISettings /></Theme>);
  await waitFor(() => expect(window.electron.ai.mcpConnection).toHaveBeenCalled());
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: 'relay' } });
  await waitFor(() => expect((screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value).toContain('/fixture/mcp'));
  await act(async () => complete({ mcpServers: { kudiumbrowser: { url: 'http://localhost/mcp', headers: { Authorization: 'Bearer stale-secret' } } } }));
  expect((screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value).not.toContain('stale-secret');
});

it('shows only the selected transport, retains custom drafts, and offers account sign-in inside cloud relay', async () => {
  const relay = { enabled: false, paired: false, connected: false, relayUrl: 'https://browser.kudium.com', account: { available: true, signedIn: false }, allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: true } };
  Object.assign(window.electron.ai, { mcpRelay: jest.fn().mockResolvedValue(relay), onMCPRelay: jest.fn(() => () => {}) });
  Object.assign(window.electron.browser, { accountSync: jest.fn().mockResolvedValue({ phase: 'connecting', userCode: 'TEST-CODE' }) });
  render(<Theme><ExternalAISettings /></Theme>);
  expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: 'tunnel' } });
  expect(screen.getByLabelText('Tunnel')).toHaveValue('cloudflare');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Start tunnel' })).toBeEnabled());
  expect(screen.queryByLabelText('Local port')).not.toBeInTheDocument();
  expect(screen.getByLabelText('MCP configuration')).toHaveValue('');
  fireEvent.click(screen.getByRole('button', { name: 'About Tunnel requirements' }));
  expect(await screen.findByText(/preserve Authorization and streaming/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Tunnel'), { target: { value: 'custom' } });
  fireEvent.change(screen.getByLabelText('Custom HTTPS endpoint'), { target: { value: 'https://custom.example/mcp' } });
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: 'relay' } });
  expect(screen.queryByLabelText('Tunnel')).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
  await screen.findByText('TEST-CODE');
  fireEvent.click(screen.getByText('Connection details'));
  expect(document.querySelector('.ai-relay-diagnostics details')).toBeNull();
  expect(screen.getByLabelText('Device token')).toBeInTheDocument();
  expect(window.electron.browser.accountSync).toHaveBeenCalledWith('connect', { authMode: 'sign-in' });
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: 'tunnel' } });
  expect(screen.getByLabelText('Custom HTTPS endpoint')).toHaveValue('https://custom.example/mcp');
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: 'relay' } });
  expect(screen.getByText('TEST-CODE')).toBeInTheDocument();
  expect(window.electron.ai.mcpRelay).not.toHaveBeenCalledWith({ action: 'enable', enabled: true });
});

it('shows the local HTTPS setup before generating and copying its own endpoint snippet', async () => {
  const running = { enabled: true, running: true, port: 43187, url: 'http://127.0.0.1:43187/mcp' };
  Object.assign(window.electron.ai, { mcpStatus: jest.fn().mockResolvedValue(running), mcpUpdate: jest.fn().mockResolvedValue({ ...running, https: true, httpsUrl: 'https://localhost:43188/mcp', httpsTrusted: true }) });
  render(<Theme><ExternalAISettings /></Theme>);
  await screen.findByText('Running');
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: 'https' } });
  expect(screen.getByLabelText('MCP configuration')).toHaveValue('');
  fireEvent.click(screen.getByRole('switch', { name: 'Local HTTPS' }));
  await waitFor(() => expect((screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value).toContain('https://localhost:43188/mcp'));
  expect(window.electron.ai.mcpUpdate).toHaveBeenCalledWith({ enabled: true, port: 43187, https: true });
  fireEvent.click(screen.getByRole('button', { name: /^Copy$/ }));
  await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('https://localhost:43188/mcp')));
});

it.each([
  ['http', undefined, 'Enable external control'],
  ['stdio', undefined, 'Enable external control'],
  ['https', undefined, 'Enable external control'],
  ['tunnel', 'cloudflare', 'Start the Cloudflare tunnel'],
  ['tunnel', 'custom', 'Save your HTTPS endpoint'],
])('keeps the snippet area visible with setup guidance for %s %s', async (format, source, guidance) => {
  render(<Theme><ExternalAISettings /></Theme>);
  await screen.findByText('External control is off.');
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: format } });
  if (source) fireEvent.change(screen.getByLabelText('Tunnel'), { target: { value: source } });
  const snippet = screen.getByLabelText('MCP configuration');
  expect(snippet).toHaveValue('');
  expect(snippet.getAttribute('placeholder')).toContain(guidance);
  expect(screen.getByText('MCP snippet')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Copy$/ })).toBeDisabled();
});

it('hides the cloud snippet until account sign-in completes and keeps sign-in available', async () => {
  type Status = import('../browser/mcpRelay').MCPRelayStatus;
  const relay: Status = { enabled: false, paired: false, connected: false, relayUrl: 'https://browser.kudium.com', account: { available: true, signedIn: false }, allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: true } };
  let emit!: (value: Status) => void;
  Object.assign(window.electron.ai, { mcpRelay: jest.fn().mockResolvedValue(relay), onMCPRelay: jest.fn(listener => { emit = listener; return () => {}; }) });
  render(<Theme><ExternalAISettings /></Theme>);
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: 'relay' } });
  await screen.findByRole('button', { name: 'Sign in' });
  expect(screen.queryByLabelText('MCP configuration')).not.toBeInTheDocument();
  act(() => emit({ ...relay, account: { available: true, signedIn: true } }));
  expect(screen.getByLabelText('MCP configuration').getAttribute('placeholder')).toContain('Turn on cloud relay');
  expect(screen.getByRole('switch', { name: 'Cloud relay' })).toBeInTheDocument();
  act(() => emit(relay));
  expect(screen.queryByLabelText('MCP configuration')).not.toBeInTheDocument();
});

it('makes MCP setup visible beside the master control without opening a disclosure', async () => {
  render(<Theme><ExternalAISettings /></Theme>);
  await screen.findByText('External control is off.');
  const settings = screen.getByRole('region', { name: 'MCP connection' });
  expect(settings.closest('details')).toBeNull();
  expect(screen.getByLabelText('Client configuration')).toBeVisible();
  expect(screen.getByLabelText('MCP configuration')).toBeVisible();
  expect(settings.compareDocumentPosition(screen.getByText('Connect your coding agent')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByText('Connection options')).not.toBeInTheDocument();
});

it('displays and copies an HTTPS MCP endpoint from an older relay WebSocket URL', async () => {
  Object.assign(window.electron.ai, {
    mcpStatus: jest.fn().mockResolvedValue({ enabled: true, running: true, port: 43187, url: 'http://127.0.0.1:43187/mcp' }),
    mcpRelay: jest.fn().mockResolvedValue({ enabled: true, paired: true, connected: true, relayUrl: 'https://browser.kudium.com', account: { available: true, signedIn: true }, urls: { path: 'wss://browser.kudium.com/relay/d/device/mcp' }, allowProjectTools: false, connectors: [], quickTunnel: { running: false, available: true } }),
    onMCPRelay: jest.fn(() => () => {}),
  });
  render(<Theme><ExternalAISettings /></Theme>);
  fireEvent.change(screen.getByLabelText('Client configuration'), { target: { value: 'relay' } });
  await waitFor(() => expect((screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value).toContain('https://browser.kudium.com/relay/d/device/mcp'));
  expect(screen.getByText('https://browser.kudium.com/relay/d/device/mcp')).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /^Copy$/ }));
  await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('https://browser.kudium.com/relay/d/device/mcp')));
  expect((screen.getByLabelText('MCP configuration') as HTMLTextAreaElement).value).not.toContain('wss:');
});
