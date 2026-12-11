import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Theme } from '@radix-ui/themes';
import { AISettingsPage } from '../components/View/Settings/AISettingsPage';
import { AI_DEFAULTS as NEW_AI_DEFAULTS } from '../browser/ai';

// Existing cloud configurations remain selected when the application default changes.
const AI_DEFAULTS = { endpoint: 'https://api.openai.com/v1', model: 'gpt-4.1' };

Object.assign(global, {
  ResizeObserver: jest.fn(() => ({
    observe: jest.fn(),
    unobserve: jest.fn(),
    disconnect: jest.fn(),
  })),
});

beforeEach(() => {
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
        mcpStatus: jest.fn().mockResolvedValue({
          enabled: false,
          running: false,
          port: 43187,
          url: 'http://127.0.0.1:43187/mcp',
        }),
        onMCP: jest.fn(() => () => {}),
        settings: jest.fn().mockResolvedValue({
          ...AI_DEFAULTS,
          hasKey: false,
          remembered: false,
        }),
        models: jest.fn().mockResolvedValue(['model-a', 'model-b']),
      },
    },
  });
});
it('defaults group context to Always allow and saves it without applying unsaved provider edits', async () => {
  const settings = window.electron.ai.settings as jest.Mock;
  settings.mockImplementation(async (patch) => ({
    ...AI_DEFAULTS,
    hasKey: false,
    remembered: false,
    groupContextPolicy: patch?.groupContextPolicy || 'always-allow',
  }));
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  const control = await screen.findByRole('combobox', {
    name: 'Group context',
  });
  await waitFor(() => expect(control).toBeEnabled());
  expect(control).toHaveValue('always-allow');
  fireEvent.change(screen.getByLabelText('API endpoint'), {
    target: { value: 'https://unsaved.example/v1' },
  });
  fireEvent.change(control, { target: { value: 'disallow' } });
  await waitFor(() =>
    expect(settings).toHaveBeenLastCalledWith({
      ...AI_DEFAULTS,
      remember: false,
      groupContextPolicy: 'disallow',
    }),
  );
  await waitFor(() => expect(control).toHaveValue('disallow'));
  expect(screen.getByLabelText('API endpoint')).toHaveValue(
    'https://unsaved.example/v1',
  );
});

it('keeps the saved group policy and shows errors if the change is rejected', async () => {
  const settings = window.electron.ai.settings as jest.Mock;
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  const control = await screen.findByRole('combobox', {
    name: 'Group context',
  });
  await waitFor(() => expect(control).toBeEnabled());
  settings.mockRejectedValueOnce(
    new Error('Stop the current run before changing settings.'),
  );
  fireEvent.change(control, { target: { value: 'ask-per-session' } });
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Stop the current run',
  );
  expect(control).toHaveValue('always-allow');
});
it('expands Ollama setup inside Provider and checks local models only on request', async () => {
  const localModels = jest.fn().mockResolvedValue({
    installed: false,
    running: false,
    brew: false,
    platform: 'darwin',
    choices: [],
    models: [],
    licenceAcknowledged: {},
  });
  window.electron.ai.localModels = localModels;
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  const toggle = screen.getByRole('button', {
    name: 'Optional: Set up Ollama',
  });
  await waitFor(() => expect(toggle).toBeEnabled());
  expect(toggle.closest('.preference-card')).toContainElement(
    screen.getByLabelText('Provider'),
  );
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(localModels).not.toHaveBeenCalled();
  fireEvent.click(toggle);
  await screen.findByRole('button', { name: 'Open download page' });
  expect(localModels).toHaveBeenCalledWith({ action: 'status' });
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(toggle);
  expect(
    screen.queryByRole('button', { name: 'Open download page' }),
  ).not.toBeInTheDocument();
  expect(localModels).toHaveBeenCalledTimes(1);
});

it('discovers models, saves a selected model and never retains the entered key', async () => {
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  await waitFor(() => expect(screen.getByLabelText('API key')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('API key'), {
    target: { value: 'test-key' },
  });
  fireEvent.click(screen.getByText('Refresh models'));
  await screen.findByRole('option', { name: 'model-b' });
  fireEvent.change(screen.getByLabelText('Model'), {
    target: { value: 'model-b' },
  });
  (window.electron.ai.settings as jest.Mock).mockResolvedValue({
    ...AI_DEFAULTS,
    model: 'model-b',
    hasKey: true,
    remembered: false,
  });
  fireEvent.click(screen.getByText('Save AI settings'));
  await waitFor(() =>
    expect(window.electron.ai.settings).toHaveBeenLastCalledWith({
      endpoint: AI_DEFAULTS.endpoint,
      model: 'model-b',
      key: 'test-key',
      remember: true,
    }),
  );
  await waitFor(() => expect(screen.getByLabelText('API key')).toHaveValue(''));
});
it('supports custom model IDs when discovery is unavailable', async () => {
  (window.electron.ai.models as jest.Mock).mockRejectedValue(
    new Error('Model discovery unavailable'),
  );
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  await waitFor(() => expect(screen.getByLabelText('API key')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('API key'), {
    target: { value: 'test-key' },
  });
  fireEvent.click(screen.getByText('Refresh models'));
  await screen.findByText('Model discovery unavailable');
  fireEvent.change(screen.getByLabelText('Model'), {
    target: { value: '__custom__' },
  });
  fireEvent.change(screen.getByLabelText('Custom model ID'), {
    target: { value: 'custom-model' },
  });
  expect(screen.getByLabelText('Custom model ID')).toHaveValue('custom-model');
});

it('switches providers with matching endpoints and models', async () => {
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  await waitFor(() => expect(screen.getByLabelText('Provider')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('API key'), {
    target: { value: 'old-key' },
  });
  fireEvent.change(screen.getByLabelText('Provider'), {
    target: { value: 'gemini' },
  });
  expect(screen.getByLabelText('API endpoint')).toHaveValue(
    'https://generativelanguage.googleapis.com/v1beta/openai',
  );
  expect(screen.getByLabelText('Model')).toHaveValue('gemini-3.8-flash');
  expect(screen.getByLabelText('API key')).toHaveValue('');
  expect(
    screen.queryByText('Your browser, with a little assistance.'),
  ).not.toBeInTheDocument();
});

it('lets the user retry loading settings after a service error', async () => {
  (window.electron.ai.settings as jest.Mock).mockRejectedValueOnce(
    new Error('Settings unavailable'),
  );
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  await screen.findByText('Settings unavailable');
  expect(screen.getByLabelText('Provider')).toBeDisabled();
  fireEvent.click(
    screen.getByRole('button', { name: 'Retry loading settings' }),
  );
  await waitFor(() => expect(screen.getByLabelText('Provider')).toBeEnabled());
  expect(screen.queryByText('Settings unavailable')).not.toBeInTheDocument();
});

it('switches settings tabs with the keyboard and keeps only the selected panel visible', async () => {
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  const modelTab = screen.getByRole('tab', { name: 'Model settings' });
  const externalTab = screen.getByRole('tab', { name: 'External AI' });
  modelTab.focus();
  fireEvent.keyDown(modelTab, { key: 'ArrowRight' });
  expect(externalTab).toHaveFocus();
  expect(externalTab).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('tabpanel')).toHaveAttribute(
    'id',
    'ai-external-panel',
  );
  fireEvent.keyDown(externalTab, { key: 'Home' });
  expect(modelTab).toHaveFocus();
  expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'ai-model-panel');
  await waitFor(() => expect(screen.getByLabelText('Provider')).toBeEnabled());
});

it('offers current Gemini models without an API key and lets users choose Flash-Lite', async () => {
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  await waitFor(() => expect(screen.getByLabelText('Provider')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Provider'), {
    target: { value: 'gemini' },
  });
  expect(
    screen.getByRole('option', { name: 'gemini-4-argon' }),
  ).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Model'), {
    target: { value: 'gemini-3.5-flash-lite' },
  });
  expect(screen.getByLabelText('Model')).toHaveValue('gemini-3.5-flash-lite');
  expect(window.electron.ai.models).not.toHaveBeenCalled();
});

it('configures Meta Muse and lets users select Wonder with their own API key', async () => {
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  await waitFor(() => expect(screen.getByLabelText('Provider')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Provider'), {
    target: { value: 'meta' },
  });
  expect(screen.getByLabelText('API endpoint')).toHaveValue(
    'https://api.meta.ai/v1',
  );
  expect(screen.getByLabelText('Model')).toHaveValue('muse-spark-1.3');
  fireEvent.change(screen.getByLabelText('Model'), {
    target: { value: 'muse-wonder-1.0' },
  });
  fireEvent.change(screen.getByLabelText('API key'), {
    target: { value: 'fixture-meta-key' },
  });
  fireEvent.click(screen.getByText('Save AI settings'));
  await waitFor(() =>
    expect(window.electron.ai.settings).toHaveBeenLastCalledWith({
      endpoint: 'https://api.meta.ai/v1',
      model: 'muse-wonder-1.0',
      key: 'fixture-meta-key',
      remember: true,
    }),
  );
});

it('remembers the Show stats setting independently of provider settings', async () => {
  localStorage.removeItem('kudiumbrowser-ai-page-showStats');
  const view = render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  const toggle = screen.getByRole('switch', { name: 'Show stats' });
  expect(toggle).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(localStorage.getItem('kudiumbrowser-ai-page-showStats')).toBe('false');
  view.unmount();
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  expect(screen.getByRole('switch', { name: 'Show stats' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  localStorage.removeItem('kudiumbrowser-ai-page-showStats');
});

it('automatically discovers installed Ollama models and saves without an API key', async () => {
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  await waitFor(() => expect(screen.getByLabelText('API key')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Provider'), {
    target: { value: 'ollama' },
  });
  await screen.findByRole('option', { name: 'model-a' });
  expect(window.electron.ai.models).toHaveBeenCalledWith({
    endpoint: 'http://localhost:11434/v1',
    key: '',
  });
  expect(screen.queryByLabelText('API key')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Model')).toHaveValue('model-a');
  fireEvent.change(screen.getByLabelText('Model'), {
    target: { value: 'model-b' },
  });
  fireEvent.click(screen.getByText('Save AI settings'));
  await waitFor(() =>
    expect(window.electron.ai.settings).toHaveBeenLastCalledWith({
      endpoint: 'http://localhost:11434/v1',
      model: 'model-b',
      key: '',
      remember: true,
    }),
  );
});

it('explains how to recover when Ollama has no installed models', async () => {
  (window.electron.ai.models as jest.Mock).mockResolvedValue([]);
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  await waitFor(() => expect(screen.getByLabelText('API key')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Provider'), {
    target: { value: 'ollama' },
  });
  await screen.findByText(/No installed models/);
  expect(screen.getByText('Save AI settings')).toBeDisabled();
  expect(screen.getByText('Refresh models')).toBeEnabled();
});

it('ignores discovery from Ollama after switching providers', async () => {
  let complete!: (models: string[]) => void;
  (window.electron.ai.models as jest.Mock).mockReturnValue(
    new Promise<string[]>((resolve) => {
      complete = resolve;
    }),
  );
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  await waitFor(() => expect(screen.getByLabelText('API key')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Provider'), {
    target: { value: 'ollama' },
  });
  await waitFor(() => expect(window.electron.ai.models).toHaveBeenCalled());
  fireEvent.change(screen.getByLabelText('Provider'), {
    target: { value: 'openai' },
  });
  complete(['local-only']);
  await waitFor(() =>
    expect(screen.getByLabelText('Model')).toHaveValue('gpt-6.1-sol'),
  );
  expect(
    screen.queryByRole('option', { name: 'local-only' }),
  ).not.toBeInTheDocument();
});

it('offers Apple local AI without credentials and shows availability errors', async () => {
  window.electron.ai.models = jest
    .fn()
    .mockRejectedValue(new Error('Apple Intelligence is disabled'));
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  await waitFor(() => expect(screen.getByLabelText('Provider')).toBeEnabled());
  fireEvent.change(screen.getByLabelText('Provider'), {
    target: { value: 'apple' },
  });
  await screen.findByText('Apple Intelligence is disabled');
  expect(screen.queryByLabelText('API key')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Local provider')).toHaveAttribute('readonly');
});

it('selects the first provider for a new configuration', async () => {
  (window.electron.ai.settings as jest.Mock).mockResolvedValue({
    ...NEW_AI_DEFAULTS,
    hasKey: false,
    remembered: false,
  });
  (window.electron.ai.models as jest.Mock).mockResolvedValue([
    NEW_AI_DEFAULTS.model,
  ]);
  render(
    <Theme>
      <AISettingsPage />
    </Theme>,
  );
  await waitFor(() =>
    expect(screen.getByLabelText('Provider')).toHaveValue('openai'),
  );
  expect(screen.getByLabelText('Model')).toHaveValue(NEW_AI_DEFAULTS.model);
  expect(screen.getByLabelText('API key')).toBeInTheDocument();
});

it.each(['opencode', 't3'])('selects %s using existing authentication and preserves direct configuration', async engine => {
  let configuration = {...AI_DEFAULTS, hasKey:true, remembered:true, engine:'direct', openCodeModel:'fixture/remembered'};
  const settings = window.electron.ai.settings as jest.Mock;
  settings.mockImplementation(async patch => configuration = {...configuration, ...patch});
  (window.electron.ai.models as jest.Mock).mockResolvedValue(['fixture/first', 'fixture/remembered', 'other/second']);
  render(<Theme><AISettingsPage /></Theme>);
  const picker = await screen.findByRole('combobox', {name:'AI engine'});
  await waitFor(() => expect(picker).toBeEnabled());
  fireEvent.change(picker, {target:{value:engine}});
  await waitFor(() => expect(picker).toHaveValue(engine));
  expect(window.electron.ai.models).toHaveBeenCalledTimes(1);
  expect(window.electron.ai.models).toHaveBeenCalledWith({engine});
  expect(screen.queryByLabelText('API key')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('API endpoint')).not.toBeInTheDocument();
  expect(settings).toHaveBeenLastCalledWith({...AI_DEFAULTS, engine, [engine==='t3'?'t3Model':'openCodeModel']:engine==='t3'?'fixture/first':'fixture/remembered'});
  fireEvent.change(screen.getByLabelText('AI provider'), {target:{value:'other'}});
  expect(screen.getByLabelText('Model')).toHaveValue('other/second');
  fireEvent.click(screen.getByText('Save AI settings'));
  await waitFor(() => expect(settings).toHaveBeenLastCalledWith({...AI_DEFAULTS, engine, [engine==='t3'?'t3Model':'openCodeModel']:'other/second'}));
  await waitFor(() => expect(picker).toBeEnabled());
  fireEvent.change(picker, {target:{value:'direct'}});
  await waitFor(() => expect(picker).toHaveValue('direct'));
  expect(screen.getByLabelText('API endpoint')).toHaveValue(AI_DEFAULTS.endpoint);
  expect(screen.getByLabelText('Model')).toHaveValue(AI_DEFAULTS.model);
  expect(configuration.hasKey).toBe(true);
});

it('keeps the active engine when discovery fails and shows a useful error', async () => {
  (window.electron.ai.models as jest.Mock).mockRejectedValue(new Error('OpenCode is not running'));
  render(<Theme><AISettingsPage /></Theme>);
  const picker = await screen.findByRole('combobox',{name:'AI engine'});
  await waitFor(() => expect(picker).toBeEnabled());
  fireEvent.change(picker,{target:{value:'opencode'}});
  expect(await screen.findByRole('alert')).toHaveTextContent('OpenCode is not running');
  expect(picker).toHaveValue('direct');
  expect(window.electron.ai.settings).toHaveBeenCalledTimes(1);
});

it('restores a saved harness and loads only its models', async () => {
  (window.electron.ai.settings as jest.Mock).mockResolvedValue({...AI_DEFAULTS,hasKey:true,remembered:true,engine:'opencode',openCodeModel:'fixture/first'});
  (window.electron.ai.models as jest.Mock).mockResolvedValue(['fixture/first','fixture/second']);
  render(<Theme><AISettingsPage /></Theme>);
  await waitFor(() => expect(screen.getByLabelText('Model')).toBeEnabled());
  expect(screen.getByRole('combobox',{name:'AI engine'})).toHaveValue('opencode');
  await screen.findByRole('option',{name:'second'});
  expect(window.electron.ai.models).toHaveBeenCalledWith({engine:'opencode'});
  expect(screen.queryByLabelText('API key')).not.toBeInTheDocument();
});
