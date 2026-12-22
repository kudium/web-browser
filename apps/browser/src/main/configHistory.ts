import { randomUUID } from 'crypto';
import fs from 'fs';
import { isDeepStrictEqual } from 'util';
import path from 'path';
import type { BrowserPreferences } from '../browser/preferences';
import { ConfigKey, configKeys, isConfigKey } from './configRegistry';

export type ConfigValues = Partial<Pick<BrowserPreferences, ConfigKey>>;
type Change = {
  id: string;
  at: string;
  before: ConfigValues;
  after: ConfigValues;
};
const MAX_ENTRIES = 50;
const MAX_BYTES = 2 * 1024 * 1024;
const filename = (directory: string) =>
  path.join(directory, 'browser-config-history.json');
export const same = isDeepStrictEqual;
// Associate the receipt with the exact committed snapshot, even if a listener
// immediately commits another change.
export const historyReceipts = new WeakMap<BrowserPreferences, string>();

export function readConfigHistory(directory: string): Change[] {
  let raw: string;
  try {
    raw = fs.readFileSync(filename(directory), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  if (Buffer.byteLength(raw) > MAX_BYTES)
    throw new Error('Configuration history exceeds its size limit.');
  const entries = JSON.parse(raw);
  if (!Array.isArray(entries))
    throw new Error('Invalid configuration history.');
  // History is local data, never authority to restore a now-protected key.
  return entries.slice(0, MAX_ENTRIES).filter((entry) => {
    if (
      !entry ||
      typeof entry.id !== 'string' ||
      typeof entry.at !== 'string' ||
      !entry.before ||
      !entry.after ||
      typeof entry.before !== 'object' ||
      typeof entry.after !== 'object'
    )
      return false;
    const keys = Object.keys(entry.before);
    return (
      keys.length &&
      keys.every(isConfigKey) &&
      same(keys.sort(), Object.keys(entry.after).sort())
    );
  });
}

export function recordConfigChange(
  directory: string,
  previous: BrowserPreferences,
  next: BrowserPreferences,
) {
  const keys = configKeys.filter((key) => !same(previous[key], next[key]));
  if (!keys.length) return;
  const pick = (values: BrowserPreferences) =>
    Object.fromEntries(keys.map((key) => [key, values[key]]));
  const entry = {
    id: randomUUID(),
    at: new Date().toISOString(),
    before: pick(previous),
    after: pick(next),
  };
  const rows = [JSON.stringify(entry)];
  let bytes = Buffer.byteLength(rows[0]) + 2;
  if (bytes > MAX_BYTES)
    throw new Error('Configuration change too large to retain.');
  for (const previousEntry of readConfigHistory(directory)) {
    const row = JSON.stringify(previousEntry);
    bytes += Buffer.byteLength(row) + 1;
    if (bytes > MAX_BYTES || rows.length >= MAX_ENTRIES) break;
    rows.push(row);
  }
  const data = '[' + rows.join(',') + ']';
  const file = filename(directory);
  fs.writeFileSync(file + '.tmp', data, { mode: 0o600 });
  fs.renameSync(file + '.tmp', file);
  historyReceipts.set(next, entry.id);
}
