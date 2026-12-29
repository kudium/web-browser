/* eslint jsx-a11y/label-has-associated-control: ["error", { "assert": "htmlFor" }] */
import { LocalModelInstaller } from './LocalModelInstaller';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Callout, Switch } from '@radix-ui/themes';
import { StorageRecoveryAction } from '../../UI/StorageRecoveryAction';
import { AISkillsSettings } from './AISkillsSettings';
import { RememberedActions } from './RememberedActions';
import { ExternalAISettings } from './ExternalAISettings';
import {
  AI_PROVIDERS,
  AI_MODEL_EXAMPLES,
  providerFor,
  isLocalAIEndpoint,
  isAppleAIEndpoint,
} from '../../../browser/aiProviders';
import { AI_DEFAULTS, AISettings } from '../../../browser/ai';
import { useAIPagePreference } from '../../../utils/useAIPagePreference';
import { AIGroupContextControl } from '../../UI/AIGroupContextControl';
import { AIProviderSelect } from '../../UI/AIProviderSelect';
import { aiGroupContextPolicy, type AIGroupContextPolicy } from '../../../browser/aiGroupContextPolicy';

import { AI_ENGINES, aiEngine, type AIEngine } from '../../../browser/aiEngines';
import { selectAIEngine } from '../../../utils/selectAIEngine';

const providers = AI_PROVIDERS;
const errorText = (reason: Error) =>
  reason.message.replace(
    /^Error invoking remote method '[^']+': (Error: )?/,
    ''
  );

export function AISettingsPage({ children, onOpenAccount }: { children?: ReactNode; onOpenAccount?: () => void }) {
  const [showStats, setShowStats] = useAIPagePreference('showStats', true);
  const [tab, setTab] = useState<'model' | 'external' | 'skills'>('model');
  const [saved, setSaved] = useState<AISettings>({
    ...AI_DEFAULTS,
    hasKey: false,
    remembered: false,
  });
  const engine = aiEngine(saved.engine);
  const [engineModel, setEngineModel] = useState('');
  const [engineModels, setEngineModels] = useState<string[]>([]);
  const loadedEngine = useRef<AIEngine | null>(null);
  useEffect(() => { setEngineModel(engine === 't3' ? saved.t3Model || '' : saved.openCodeModel || ''); }, [engine, saved.t3Model, saved.openCodeModel]);
  const [provider, setProvider] = useState(providerFor(AI_DEFAULTS.endpoint));
  const [endpoint, setEndpoint] = useState(AI_DEFAULTS.endpoint);
  const [model, setModel] = useState(AI_DEFAULTS.model);
  const [key, setKey] = useState('');
  const [remember, setRemember] = useState(true);
  const [models, setModels] = useState<string[]>([]);
  const [customModel, setCustomModel] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [error, setError] = useState('');
  const [modelError, setModelError] = useState('');
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(0);
  const [policyError, setPolicyError] = useState('');
  const changeGroupContextPolicy = async (groupContextPolicy: AIGroupContextPolicy) => {
    setBusy(true);
    setPolicyError('');
    try {
      setSaved(await window.electron.ai.settings({ endpoint: saved.endpoint, model: saved.model,
        remember: saved.remembered, groupContextPolicy }));
    } catch (reason) { setPolicyError(errorText(reason as Error)); }
    finally { setBusy(false); }
  };
  useEffect(() => window.electron.ai.onSettings?.(value => setSaved(value)), []);
  useEffect(() => {
    let alive = true;
    setError('');
    window.electron.ai
      .settings()
      .then((value) => {
        if (alive) {
          setSaved(value);
          setEndpoint(value.endpoint);
          setModel(value.model);
          setProvider(providerFor(value.endpoint));
          setRemember(!value.hasKey || value.remembered);
          setReady(true);
        }
        return undefined;
      })
      .catch((reason) => {
        if (alive) setError(errorText(reason));
      });
    return () => {
      alive = false;
    };
  }, [retry]);
  const changeEngine = async (next: AIEngine) => {
    if (next === engine || busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await selectAIEngine(saved, next);
      loadedEngine.current = next;
      setEngineModels(result.models); setSaved(result.settings); setModelError('');
    } catch (reason) { setError(errorText(reason as Error)); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    if (!ready || engine === 'direct' || loadedEngine.current === engine) return undefined;
    let alive = true;
    setLoadingModels(true); setModelError(''); setEngineModels([]);
    window.electron.ai.models({engine}).then(available => {
      if (alive) { loadedEngine.current = engine; setEngineModels(available); }
      return undefined;
    }).catch(reason => { if (alive) setModelError(errorText(reason as Error)); })
      .finally(() => { if (alive) setLoadingModels(false); }).catch(() => {});
    return () => { alive = false; setLoadingModels(false); };
  }, [ready, engine]);
  const local = isLocalAIEndpoint(endpoint);
  const apple = isAppleAIEndpoint(endpoint);
  useEffect(() => {
    if (!ready || !local || engine !== 'direct') return undefined;
    let alive = true;
    setLoadingModels(true);
    setModelError('');
    window.electron.ai
      .models({ endpoint, key: '' })
      .then((available) => {
        if (!alive) return undefined;
        setModels(available);
        setModel((current) => current || available[0] || '');
        if (!available.length)
          setModelError(
            'No installed models. Install a model with ollama pull, then refresh models.'
          );
        return undefined;
      })
      .catch((error) => {
        if (alive)
          setModelError(
            apple
              ? String(error?.message || error)
              : 'Unable to connect to Ollama. Start Ollama, then refresh models.'
          );
      })
      .finally(() => {
        if (alive) setLoadingModels(false);
      })
      .catch(() => {});
    return () => {
      alive = false;
      setLoadingModels(false);
    };
  }, [endpoint, local, apple, ready, engine]);
  const save = async (clear = false) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const value = await window.electron.ai.settings(
        clear
          ? { endpoint: saved.endpoint, model: saved.model, clear: true }
          : engine !== 'direct'
          ? {endpoint: saved.endpoint, model: saved.model, engine, [engine === 't3' ? 't3Model' : 'openCodeModel']: engineModel}
          : { endpoint, model, key, remember }
      );
      setSaved(value);
      setKey('');
      setRemember(!value.hasKey || value.remembered);
      setNotice(clear ? 'API key removed.' : 'Saved.');
    } catch (reason) {
      setError(errorText(reason as Error));
    } finally {
      setBusy(false);
    }
  };
  const loadModels = async () => {
    setLoadingModels(true);
    setModelError('');
    try {
      const available = await window.electron.ai.models(engine === 'direct' ? { endpoint, key } : {engine});
      if (engine !== 'direct') {
        setEngineModels(available);
        if (!available.length) setModelError('No connected models. Sign in through the selected engine, then refresh.');
        return;
      }
      setModels(available);
      if (local) setModel((current) => current || available[0] || '');
      if (!available.length)
        setModelError(
          local
            ? 'No installed models. Install a model with ollama pull, then refresh models.'
            : 'No models were returned. Enter a model ID manually.'
        );
    } catch (reason) {
      setModelError(
        local
          ? apple
            ? errorText(reason as Error)
            : 'Unable to connect to Ollama. Start Ollama, then refresh models.'
          : errorText(reason as Error)
      );
    } finally {
      setLoadingModels(false);
    }
  };
  return (
    <div className="ai-preferences">
      <div
        className="ai-settings-tabs"
        role="tablist"
        tabIndex={-1}
        aria-label="AI settings"
        onKeyDown={(event) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key))
            return;
          event.preventDefault();
          const tabs = ['model', 'external', 'skills'] as const;
          let next =
            tabs[
              (tabs.indexOf(tab) + (event.key === 'ArrowLeft' ? 2 : 1)) %
                tabs.length
            ];
          if (event.key === 'Home') next = 'model';
          if (event.key === 'End') next = 'skills';
          setTab(next);
          document.getElementById(`ai-${next}-tab`)?.focus();
        }}
      >
        <button
          type="button"
          role="tab"
          id="ai-model-tab"
          aria-controls="ai-model-panel"
          aria-selected={tab === 'model'}
          tabIndex={tab === 'model' ? 0 : -1}
          onClick={() => setTab('model')}
        >
          Model settings
        </button>
        <button
          type="button"
          role="tab"
          id="ai-external-tab"
          aria-controls="ai-external-panel"
          aria-selected={tab === 'external'}
          tabIndex={tab === 'external' ? 0 : -1}
          onClick={() => setTab('external')}
        >
          External AI
        </button>
        <button
          type="button"
          role="tab"
          id="ai-skills-tab"
          aria-controls="ai-skills-panel"
          aria-selected={tab === 'skills'}
          tabIndex={tab === 'skills' ? 0 : -1}
          onClick={() => setTab('skills')}
        >
          Skills
        </button>
      </div>
      <div
        role="tabpanel"
        id="ai-skills-panel"
        aria-labelledby="ai-skills-tab"
        hidden={tab !== 'skills'}
      >
        {tab === 'skills' && <AISkillsSettings />}
      </div>
      <div
        role="tabpanel"
        id="ai-external-panel"
        aria-labelledby="ai-external-tab"
        hidden={tab !== 'external'}
      >
        <ExternalAISettings onOpenAccount={onOpenAccount} active={tab === 'external'} />
      </div>
      <div
        role="tabpanel"
        id="ai-model-panel"
        aria-labelledby="ai-model-tab"
        hidden={tab !== 'model'}
      >
        {error && (
          <Callout.Root color="red" role="alert">
            <Callout.Text>
              {error}
              <StorageRecoveryAction message={error} />
              {!ready && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setRetry((value) => value + 1)}
                >
                  Retry loading settings
                </Button>
              )}
            </Callout.Text>
          </Callout.Root>
        )}
        {notice && (
          <Callout.Root color="green" role="status">
            <Callout.Text>{notice}</Callout.Text>
          </Callout.Root>
        )}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <fieldset
            disabled={!ready || busy || loadingModels}
            className="ai-preferences-fields"
          >
            <div className="preference-card">
              <div className="preference-row">
                <div className="ai-engine-description"><label htmlFor="ai-engine">Engine</label>
                  {engine !== 'direct' && <p id="ai-engine-help">Uses your existing {engine === 't3' ? 'T3 Code' : 'OpenCode'} sign-in.</p>}
                </div>
                <AIProviderSelect id="ai-engine" label="AI engine" value={engine} options={AI_ENGINES}
                  disabled={!ready || busy || loadingModels} onChange={value => { void changeEngine(aiEngine(value)); }} />
              </div>
              {engine !== 'direct' && <>
                <div className="preference-row">
                  <label htmlFor="ai-engine-provider">Provider</label>
                  <AIProviderSelect id="ai-engine-provider" value={engineModel.split('/')[0] || ''}
                    options={[...new Set([...engineModels, engineModel].filter(Boolean).map(id => id.split('/')[0]))].map(id => ({id, label:saved.engineProviders?.find(item => item.id === id)?.label || id}))}
                    onChange={id => setEngineModel(engineModels.find(model => model.startsWith(`${id}/`)) || '')} />
                </div>
                <div className="preference-row ai-model-row">
                  <label htmlFor="ai-engine-model">Model</label>
                  <div className="ai-model-controls ai-engine-model-controls">
                    <select id="ai-engine-model" value={engineModel} onChange={event => setEngineModel(event.target.value)}>
                      {[...new Set([engineModel, ...engineModels])].filter(id => id && id.startsWith(`${engineModel.split('/')[0]}/`)).map(id => <option key={id} value={id}>{id.slice(id.indexOf('/') + 1)}</option>)}
                    </select>
                    <Button type="button" variant="soft" size="1" disabled={loadingModels} onClick={loadModels}>Refresh models</Button>
                    {modelError && <p className="ai-model-help" role="status">{modelError}</p>}
                  </div>
                </div>
              </>}
              {engine === 'direct' && <>

              <div className="preference-row">
                <div>
                  <label htmlFor="ai-provider">Provider</label>
                </div>
                <AIProviderSelect
                  id="ai-provider"
                  value={provider}
                  onChange={(providerId) => {
                    const selected = providers.find(
                      (item) => item.id === providerId
                    )!;
                    setProvider(selected.id);
                    setEndpoint(selected.endpoint);
                    setModel(selected.model);
                    setKey('');
                    setModels([]);
                    setModelError('');
                    setCustomModel(selected.id === 'custom');
                    setNotice('');
                  }}
                />
              </div>
              <LocalModelInstaller
                disabled={!ready || busy}
                onInstalled={(installed) => {
                  setProvider('ollama');
                  setEndpoint(installed.endpoint);
                  setModel(installed.model);
                  setModels([installed.model]);
                  setModelError('');
                  setNotice(`${installed.model} is ready. Save to use it as the current model.`);
                }}
              />
              <div className="preference-row">
                <label htmlFor="ai-endpoint">
                  {apple ? 'Local provider' : 'API endpoint'}
                </label>
                <input
                  id="ai-endpoint"
                  readOnly={apple}
                  required
                  type="url"
                  value={endpoint}
                  onChange={(event) => {
                    setEndpoint(event.target.value);
                    setProvider(providerFor(event.target.value));
                    setModels([]);
                    setModelError('');
                  }}
                />
              </div>
              {!local && (
                <div className="preference-row">
                  <div>
                    <label htmlFor="ai-key">API key</label>
                  </div>
                  <input
                    id="ai-key"
                    type="password"
                    autoComplete="off"
                    value={key}
                    placeholder={
                      saved.hasKey
                        ? '••••••••  Key configured'
                        : 'Enter your API key'
                    }
                    onChange={(event) => setKey(event.target.value)}
                  />
                </div>
              )}
              <div className="preference-row ai-model-row">
                <div>
                  <label htmlFor="ai-model">Model</label>
                  {local && (
                    <p id="ai-ollama-model-help">
                      {apple
                        ? 'Runs on this Mac. Requires macOS 26 or later and Apple Intelligence enabled. No API key. Browser actions use the existing permissions. Screenshot attachments are not supported.'
                        : 'Installed in Ollama. Choose a model with tool support for browser actions and vision for screenshots.'}
                    </p>
                  )}
                </div>
                <div className="ai-model-controls">
                  <select
                    id="ai-model"
                    aria-describedby={
                      local ? 'ai-ollama-model-help' : undefined
                    }
                    value={customModel ? '__custom__' : model}
                    onChange={(event) => {
                      setCustomModel(event.target.value === '__custom__');
                      if (event.target.value !== '__custom__')
                        setModel(event.target.value);
                    }}
                  >
                    {[
                      ...new Set([
                        model,
                        ...(AI_MODEL_EXAMPLES[provider] || []),
                        ...models,
                      ]),
                    ]
                      .filter(Boolean)
                      .map((id) => (
                        <option key={id} value={id}>
                          {id}
                        </option>
                      ))}
                    {!apple && (
                      <option value="__custom__">
                        Enter model ID manually…
                      </option>
                    )}
                  </select>
                  {customModel && (
                    <input
                      aria-label="Custom model ID"
                      value={model}
                      required
                      maxLength={120}
                      placeholder="Provider’s exact model ID"
                      onChange={(event) => setModel(event.target.value)}
                    />
                  )}
                  <Button
                    type="button"
                    variant="soft"
                    size="1"
                    onClick={loadModels}
                    disabled={
                      loadingModels ||
                      (!local &&
                        !key.trim() &&
                        (!saved.hasKey ||
                          endpoint.replace(/\/$/, '') !== saved.endpoint))
                    }
                  >
                    Refresh models
                  </Button>
                  {modelError && (
                    <p className="ai-model-help" role="status">
                      {modelError}
                    </p>
                  )}
                </div>
              </div>
              {!local && (
                <div className="preference-row">
                  <div>
                    <label htmlFor="ai-remember">Remember API key</label>
                  </div>
                  <Switch
                    id="ai-remember"
                    checked={remember}
                    onCheckedChange={setRemember}
                  />
                </div>
              )}
              </>}
            </div>
            <div className="ai-preferences-actions">
              <Button
                type="submit"
                disabled={
                  engine !== 'direct' ? !engineModel.includes('/') : !model.trim() ||
                  (!local &&
                    (!saved.hasKey ||
                      endpoint.replace(/\/$/, '') !== saved.endpoint) &&
                    !key.trim())
                }
              >
                {busy ? 'Saving…' : 'Save AI settings'}
              </Button>
              {engine === 'direct' && saved.hasKey && (
                <Button
                  type="button"
                  variant="soft"
                  color="red"
                  onClick={() => save(true)}
                >
                  Remove API key
                </Button>
              )}
            </div>
          </fieldset>
          {loadingModels && (
            <p role="status" className="ai-model-help">
              Loading models…
            </p>
          )}
        </form>
      </div>
      <div className="preference-card ai-display-preferences">
        <AIGroupContextControl className="preference-row" value={aiGroupContextPolicy(saved.groupContextPolicy)}
          disabled={!ready || busy} onChange={policy => { void changeGroupContextPolicy(policy); }} />
        {policyError && <p role="alert" className="ai-model-help">{policyError}<StorageRecoveryAction message={policyError} /></p>}
        <div className="preference-row">
          <div>
            <strong id="ai-show-stats-label">Show stats</strong>
            <p>Usage and actions in chat.</p>
          </div>
          <Switch
            id="ai-show-stats"
            aria-labelledby="ai-show-stats-label"
            checked={showStats}
            onCheckedChange={setShowStats}
          />
        </div>
        <RememberedActions />
        {children}
      </div>
    </div>
  );
}
