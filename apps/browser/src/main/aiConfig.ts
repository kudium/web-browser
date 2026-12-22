import { createHash } from 'crypto';
import { app } from 'electron';
import { BrowserPreferences, defaultPreferences } from '../browser/preferences';
import {
  ConfigKey,
  configKeys,
  categoryOf,
  isConfigKey,
  settingSchema,
} from './configRegistry';
import {
  ConfigValues,
  historyReceipts,
  readConfigHistory,
  same,
} from './configHistory';
import {
  getBrowserPreferences,
  updateBrowserPreferences,
  validatePreferences,
} from './preferences';
import type { AIWorkspaceContext } from './aiWorkspace';

type Args = Record<string, unknown>;
type Values = Partial<BrowserPreferences>;
const pick = (values: Values, keys: (keyof BrowserPreferences)[]) =>
  Object.fromEntries(keys.map((key) => [key, values[key]]));
const hash = (values: Values) =>
  createHash('sha256')
    .update(JSON.stringify(pick(values, configKeys)))
    .digest('hex');

function selectKeys({ category, keys }: Args): ConfigKey[] {
  const available = configKeys.filter(
    (key) => category === undefined || category === categoryOf(key),
  );
  if (!available.length)
    throw new Error(
      'Unknown configuration category. Read get_config_schema first.',
    );
  if (keys === undefined) return available;
  if (
    !Array.isArray(keys) ||
    !keys.length ||
    !keys.every((key) => available.includes(key))
  )
    throw new Error(
      'Choose supported configuration keys within the requested category.',
    );
  return [...new Set<ConfigKey>(keys)];
}

function matches(current: Values, after: ConfigValues) {
  return Object.entries(after).every(
    ([key, value]) => isConfigKey(key) && same(current[key], value),
  );
}

function object(value: unknown): value is Args {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

type Review = (summary: string, detail?: string) => Promise<boolean>;

export async function configTool(
  { name, args, check }: Pick<AIWorkspaceContext, 'name' | 'args' | 'check'>,
  review: Review,
) {
  const current = getBrowserPreferences();
  const version = hash(current);
  if (name === 'get_config_schema') {
    return {
      categories: [...new Set(configKeys.map(categoryOf))],
      settings: Object.fromEntries(
        selectKeys(args).map((key) => [key, settingSchema(key, current)]),
      ),
    };
  }
  if (name === 'get_config')
    return { config: pick(current, selectKeys(args)), hash: version };
  if (name === 'get_config_history') {
    const selected = selectKeys(args);
    const limit = args.limit ?? 10;
    if (
      typeof limit !== 'number' ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 50
    )
      throw new Error('History limit must be from 1 to 50.');
    const history = readConfigHistory(app.getPath('userData'));
    if (args.entryId !== undefined) {
      const entry = history.find((change) => change.id === args.entryId);
      if (!entry) throw new Error('Configuration history entry not found.');
      const keys = selected.filter((key) => Object.hasOwn(entry.after, key));
      return {
        id: entry.id,
        at: entry.at,
        before: pick(entry.before, keys),
        after: pick(entry.after, keys),
        matchesCurrent: matches(current, entry.after),
      };
    }
    const entries = history
      .filter((entry) =>
        selected.some((key) => Object.hasOwn(entry.after, key)),
      )
      .slice(0, limit)
      .map(({ id, at, after }) => ({
        id,
        at,
        keys: Object.keys(after),
        matchesCurrent: matches(current, after),
      }));
    return { entries };
  }
  if (args.expectedHash !== undefined && args.expectedHash !== version)
    throw new Error('Configuration changed. Read get_config again.');
  if (args.preview !== undefined && typeof args.preview !== 'boolean')
    throw new Error('preview must be boolean.');
  const reason =
    typeof args.reason === 'string' ? args.reason.trim().slice(0, 400) : '';
  if (!reason && !args.preview)
    throw new Error('Give the reason the user asked for this change.');

  const legacy = name === 'set_preferences';
  let patch: Values;
  if (name === 'reset_config') {
    if (args.category === undefined && args.keys === undefined)
      throw new Error('Specify a category or keys to reset.');
    patch = pick(defaultPreferences, selectKeys(args));
  } else if (args.undoId !== undefined && !legacy) {
    if (args.patch !== undefined)
      throw new Error('Supply either patch or undoId.');
    const entry = readConfigHistory(app.getPath('userData')).find(
      (change) => change.id === args.undoId,
    );
    if (!entry) throw new Error('Configuration history entry not found.');
    if (!matches(current, entry.after))
      throw new Error(
        'A setting has changed since this entry. Read get_config again.',
      );
    patch = entry.before;
  } else {
    const raw = legacy ? args.preferences : args.patch;
    if (!object(raw) || !Object.keys(raw).length)
      throw new Error('Supply a non-empty preferences patch object.');
    if (!legacy && !Object.keys(raw).every(isConfigKey))
      throw new Error('Unknown or protected configuration key.');
    patch = { ...raw };
    // Map entries are independently editable. Ordered lists always replace the whole list.
    if (!legacy && object(raw.shortcuts))
      patch.shortcuts = { ...current.shortcuts, ...raw.shortcuts };
    if (!legacy && object(raw.pageTranslation))
      patch.pageTranslation = {
        ...current.pageTranslation,
        ...raw.pageTranslation,
      };
  }
  const validated = validatePreferences(patch);
  if (
    (validated.searchEngines || validated.searchEngine) &&
    !(validated.searchEngines ?? current.searchEngines).some(
      (engine) =>
        engine.id === (validated.searchEngine ?? current.searchEngine),
    )
  )
    throw new Error(
      'Choose a default search engine from the list in the same change.',
    );
  const keys = (Object.keys(validated) as (keyof BrowserPreferences)[]).filter(
    (key) => !same(current[key], validated[key]),
  );
  const before = pick(current, keys);
  const after = pick(validated, keys);
  if (args.preview)
    return { preview: true, hash: version, keys, before, after };
  if (!keys.length) return { changed: false, keys };

  let expanded = false;
  const show = (value: unknown) => {
    const text = JSON.stringify(value) ?? 'undefined';
    if (text.length <= 160) return text;
    expanded = true;
    return text.slice(0, 157) + '…';
  };
  const lines = keys.map(
    (key) => key + ': ' + show(current[key]) + ' → ' + show(validated[key]),
  );
  const approved = await review(
    reason + '\n\n' + lines.join('\n'),
    expanded ? JSON.stringify({ before, after }, null, 2) : undefined,
  );
  if (!approved)
    throw new Error(
      'User declined the preference change. Do not retry this action.',
    );
  check();
  const latest = getBrowserPreferences();
  if (!same(before, pick(latest, keys)) || hash(latest) !== version)
    throw new Error(
      'Preferences changed during review. Read the configuration again.',
    );
  const saved = updateBrowserPreferences(after);
  if (legacy) return { changed: true, keys };
  const undoId = historyReceipts.get(saved);
  return {
    changed: true,
    keys,
    hash: hash(saved),
    ...(undoId
      ? { undoId }
      : {
          warning:
            'Settings saved, but local undo history could not be written.',
        }),
  };
}
