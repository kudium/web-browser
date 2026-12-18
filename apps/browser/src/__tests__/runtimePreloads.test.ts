/**
 * @jest-environment node
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { RUNTIME_PRELOAD_FILES, runtimePreloadSources } from '../main/runtimePreloadSources';

jest.mock('electron', () => ({ app: { isPackaged: false, getPath: () => '/should-not-be-used' } }));

const { writeRuntimePreloads } = require('../../.erb/scripts/write-runtime-preloads.cjs');

it('writes every generated preload into the bundle at build time', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-preload-test-'));
  try {
    const written = writeRuntimePreloads(directory);
    expect(written.sort()).toEqual(Object.values(RUNTIME_PRELOAD_FILES).sort());
    const sources = runtimePreloadSources();
    for (const [name, file] of Object.entries(RUNTIME_PRELOAD_FILES)) {
      const text = fs.readFileSync(path.join(directory, file), 'utf8');
      expect(text).toContain('ipcRenderer');
      if (name !== 'site-developer') expect(text).toBe(sources[name as keyof typeof sources]);
    }
    // The site preload embeds the same hook runtime the app checks against.
    expect(fs.readFileSync(path.join(directory, RUNTIME_PRELOAD_FILES['site-developer']), 'utf8')).toContain("output('activity', input)");
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

it('never writes preloads to user data when unbuilt', () => {
  const { runtimePreload } = require('../main/runtimePreloads');
  const file = runtimePreload('ai-input');
  expect(file.startsWith('/should-not-be-used')).toBe(false);
  expect(file.startsWith(os.tmpdir()) || file.startsWith(fs.realpathSync(os.tmpdir()))).toBe(true);
  expect(fs.statSync(path.dirname(file)).mode & 0o077).toBe(0);
});
