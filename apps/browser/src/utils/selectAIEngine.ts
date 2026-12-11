import type { AISettings } from '../browser/ai';
import type { AIEngine } from '../browser/aiEngines';

/** Both pickers retain direct credentials and validate harness availability before saving. */
export async function selectAIEngine(settings: AISettings, engine: AIEngine) {
  const models = engine === 'direct' ? [] : await window.electron.ai.models({ engine });
  const remembered = engine === 't3' ? settings.t3Model : settings.openCodeModel;
  const model = models.includes(remembered || '') ? remembered : models[0];
  if (engine !== 'direct' && !model)
    throw new Error(`No connected ${engine === 't3' ? 'T3 Code' : 'OpenCode'} models. Sign in through that engine first.`);
  const next = await window.electron.ai.settings({
    endpoint: settings.endpoint, model: settings.model, engine,
    ...(engine === 'direct' ? {} : { [engine === 't3' ? 't3Model' : 'openCodeModel']: model }),
  });
  return { settings: next, models };
}
