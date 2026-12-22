/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { app } from 'electron';
import { defaultPreferences } from '../browser/preferences';
import { configTool } from '../main/aiConfig';
import type { AIWorkspaceContext } from '../main/aiWorkspace';
import {
  getBrowserPreferences,
  updateBrowserPreferences,
  onBrowserPreferencesChanged,
} from '../main/preferences';

jest.mock('electron', () => ({
  app: { getPath: jest.fn() },
  session: {
    defaultSession: { availableSpellCheckerLanguages: ['en-US', 'fr'] },
  },
  BrowserWindow: { getAllWindows: () => [] },
  ipcMain: { handle: jest.fn() },
}));
jest.mock('../main/extensions', () => ({
  configureExtensionToolbar: jest.fn(),
  installedExtensionOrigins: () => [],
}));
jest.mock('../main/browserProtection', () => ({}));

let dir: string;
const review = jest.fn();
function run(
  name: AIWorkspaceContext['name'],
  args: Record<string, unknown> = {},
) {
  return configTool({ name, args, check: jest.fn() }, review);
}
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-config-'));
  (app.getPath as jest.Mock).mockReturnValue(dir);
  review.mockReset().mockResolvedValue(true);
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

it('discovers valid settings and rejects protected and unknown keys', async () => {
  const schema = await run('get_config_schema');
  expect(schema.settings).toMatchObject({
    searchEngines: { type: 'array', maxItems: 50 },
    searchEngine: {
      category: 'search',
      enum: ['duckduckgo', 'google', 'bing'],
    },
    spellcheckLanguage: { enum: ['', 'en-US', 'fr'] },
    spaceFontSize: { minimum: 11, maximum: 20 },
  });
  expect(
    await run('reset_config', { category: 'search', preview: true }),
  ).toMatchObject({ keys: [] });
  for (const key of [
    'permissions',
    'advanced',
    'cloudSync',
    'personalDataAutofill',
    'setupCompleted',
    'bogus',
  ]) {
    expect(schema.settings).not.toHaveProperty(key);
    await expect(run('get_config', { keys: [key] })).rejects.toThrow();
    await expect(
      run('update_config', { patch: { [key]: true }, reason: 'test' }),
    ).rejects.toThrow();
    await expect(
      run('reset_config', { keys: [key], reason: 'test' }),
    ).rejects.toThrow();
  }
  await expect(run('reset_config', { reason: 'test' })).rejects.toThrow();
  await expect(
    run('get_config', { category: 'search', keys: ['zoom'] }),
  ).rejects.toThrow();
  await expect(
    run('update_config', { patch: { zoom: 9 }, preview: true }),
  ).rejects.toThrow();
  await expect(
    run('update_config', { patch: { searchEngine: 'missing' }, preview: true }),
  ).rejects.toThrow();
  expect(review).not.toHaveBeenCalled();
  expect(fs.readdirSync(dir)).toEqual([]);
});

it('previews, reviews, saves, broadcasts, resets and undoes a custom engine without losing unrelated edits', async () => {
  const { config, hash } = await run('get_config', { category: 'search' });
  expect(Object.keys(config!).sort()).toEqual([
    'searchEngine',
    'searchEngines',
    'searchSuggestions',
  ]);
  const engine = {
    id: 'docs',
    name: 'Docs',
    keyword: 'docs',
    url: 'https://docs.example/search?q=%s',
  };
  const patch = {
    searchEngine: engine.id,
    searchEngines: [...defaultPreferences.searchEngines, engine],
  };
  const reason = 'Use Docs';
  const notify = jest.fn();
  const stop = onBrowserPreferencesChanged(notify);
  try {
    expect(await run('update_config', { patch, preview: true })).toMatchObject({
      after: patch,
      hash,
    });
    expect(review).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    expect(fs.readdirSync(dir)).toEqual([]);
    const applied = await run('update_config', {
      patch,
      reason,
      expectedHash: hash,
    });
    if (!('undoId' in applied)) throw new Error('Missing undo receipt');
    expect(
      await run('get_config_history', {
        entryId: applied.undoId,
        keys: ['searchEngine'],
      }),
    ).toMatchObject({
      before: { searchEngine: 'duckduckgo' },
      after: { searchEngine: 'docs' },
    });
    expect(JSON.parse(review.mock.calls[0][1]).after).toEqual(patch);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(
      JSON.parse(
        fs.readFileSync(path.join(dir, 'browser-preferences.json'), 'utf8'),
      ),
    ).toMatchObject(patch);
    expect(
      (await run('get_config_schema', { category: 'search' })).settings!
        .searchEngine.enum,
    ).toContain('docs');
    await expect(
      run('reset_config', { category: 'search', expectedHash: hash, reason }),
    ).rejects.toThrow('changed');
    await expect(
      run('reset_config', { keys: ['searchEngines'], reason }),
    ).rejects.toThrow('default search engine');
    await run('reset_config', { category: 'search', reason });
    expect(getBrowserPreferences().searchEngine).toBe(
      defaultPreferences.searchEngine,
    );
    const { entries } = await run('get_config_history', { category: 'search' });
    expect(entries).toHaveLength(2);
    expect(entries![0].matchesCurrent).toBe(true);
    expect(entries![1].matchesCurrent).toBe(false);
    const undoId = entries![0].id;
    updateBrowserPreferences({ zoom: 1.5 });
    expect(
      (await run('update_config', { undoId, preview: true })).after,
    ).toEqual(patch);
    await run('update_config', { undoId, reason: 'Restore Docs' });
    expect(getBrowserPreferences()).toMatchObject({ ...patch, zoom: 1.5 });
    await expect(run('update_config', { undoId, reason })).rejects.toThrow(
      'changed',
    );
    expect(
      (await run('get_config_history', { limit: 1 })).entries,
    ).toHaveLength(1);
  } finally {
    stop();
  }
});

it('never saves a declined, stale or unchanged write', async () => {
  const patch = { zoom: 1.5 };
  const reason = 'Larger pages';
  review.mockResolvedValueOnce(false);
  await expect(run('update_config', { patch, reason })).rejects.toThrow(
    'declined',
  );
  await expect(run('update_config', { patch })).rejects.toThrow('reason');
  expect(await run('reset_config', { keys: ['zoom'], reason })).toEqual({
    changed: false,
    keys: [],
  });
  expect(review).toHaveBeenCalledTimes(1);
  expect(fs.readdirSync(dir)).toEqual([]);
  review.mockImplementationOnce(async () => {
    updateBrowserPreferences({ zoom: 1.25 });
    return true;
  });
  await expect(run('update_config', { patch, reason })).rejects.toThrow(
    'during review',
  );
  expect(getBrowserPreferences().zoom).toBe(1.25);
  expect((await run('get_config_history')).entries).toHaveLength(1);
});

it('keeps local history bounded, with no sensitive settings or reason text', async () => {
  updateBrowserPreferences({ permissions: 'block' });
  expect((await run('get_config_history')).entries).toEqual([]);
  for (let i = 0; i < 53; i++)
    updateBrowserPreferences({ searchSuggestions: i % 2 === 1 });
  const file = path.join(dir, 'browser-config-history.json');
  const raw = fs.readFileSync(file, 'utf8');
  expect(JSON.parse(raw)).toHaveLength(50);
  expect(raw).not.toContain('permissions');
  if (process.platform !== 'win32')
    expect(fs.statSync(file).mode & 0o077).toBe(0);
});
