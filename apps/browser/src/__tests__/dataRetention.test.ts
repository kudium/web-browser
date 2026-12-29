/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { BrowserActivity } from '../browser/activity';
import { AIActivityLogStore } from '../browser/aiActivityLog';
import type { VaultItem } from '../browser/passwordManager';
import { DAY_MS } from '../browser/systemSpaceRetention';
import { AIActivityLogFile } from '../main/aiActivityLogFile';
import { ActivityStore } from '../main/activityStore';
import { ordinaryNotesStorage } from '../main/passwordManager/ordinaryNotes';
import { PasswordVault } from '../main/passwordManager/vault';

jest.mock('../main/localStorage', () => ({
  safeStorage: {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'os_crypt',
    encryptString: (value: string) => Buffer.from(value),
    decryptString: (value: Buffer) => value.toString(),
  },
}));
jest.mock('../main/todoEvents', () => ({ todosChanged: jest.fn() }));

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudium-retention-'));
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

test('activity older than the cutoff is removed once, and Never removes nothing', () => {
  let saved = [5, 40, 400].map((createdAt) => ({ id: `at-${createdAt}`, createdAt })) as BrowserActivity[];
  const save = jest.fn((next: BrowserActivity[]) => { saved = next; });
  const store = new ActivityStore({ load: () => saved, save });
  expect(store.prune(undefined)).toBe(0);
  expect(store.prune(40)).toBe(1);
  expect(store.list().map((entry) => entry.id)).toEqual(['at-40', 'at-400']);
  expect(store.prune(40)).toBe(0);
  expect(save).toHaveBeenCalledTimes(1);
});

test('AI activity honours the chosen period while running and after a restart, including Never', () => {
  const now = Date.now();
  const entry = (id: number, days: number) => ({ id, time: now - days * DAY_MS, summary: 'x', status: 'completed', kind: 'tool' }) as any;
  const entries = [entry(1, 900), entry(2, 20), entry(3, 1)];
  const storage = { isEncryptionAvailable: () => true, encryptString: (value: string) => Buffer.from(value), decryptString: (value: Buffer) => value.toString() } as any;
  const saved = (days: number) => {
    const file = new AIActivityLogFile(path.join(root, `log-${days}.bin`), storage, () => days);
    file.save(entries);
    return file.load().map((item) => item.id);
  };
  expect(saved(0)).toEqual([1, 2, 3]);
  expect(saved(7)).toEqual([3]);
  const live = new AIActivityLogStore();
  live.restore(entries);
  expect(live.read()).toHaveLength(3);
  expect(live.read(now - 7 * DAY_MS).map((item) => item.id)).toEqual([3]);
});

describe('unused notes', () => {
  const file = () => path.join(root, 'notes.bin');
  const cutoff = Date.now() - 90 * DAY_MS;
  const note = (id: string, extra: Partial<VaultItem> = {}): VaultItem => ({
    id, title: id, notes: 'Written text', kind: 'note', origin: '', username: '', password: '', fields: [], sensitive: false, allowAI: false, ...extra,
  });
  const open = () => new PasswordVault(path.join(root, 'vault.json'), Date.now, undefined, undefined, undefined, ordinaryNotesStorage(file()));
  const age = () => {
    const old = new Date(Date.now() - 200 * DAY_MS);
    for (const name of fs.readdirSync(`${file()}.data`)) fs.utimesSync(path.join(`${file()}.data`, name), old, old);
  };
  const ids = (vault: PasswordVault, keep: string[] = [], available?: (scope: string) => boolean) =>
    vault.unusedNotes(cutoff, new Set(keep), available).map((item) => item.id).sort();

  test('keeps to-dos (even finished), checkboxes, unread, pinned and locked-group notes', () => {
    const storage = ordinaryNotesStorage(file());
    storage.save([
      note('plain'),
      note('open-todo', { notes: '- [ ] task:a', todo: { items: [{ id: 'a', title: 'Call' }] } }),
      note('done-todo', { notes: '- [ ] task:b', todo: { items: [{ id: 'b', title: 'Done', completedAt: '2026-01-01T00:00:00Z' }] } }),
      note('mixed', { notes: 'Plan\n- [ ] task:c', todo: { items: [{ id: 'c', title: 'Pack' }] } }),
      note('typed-box', { notes: 'Text\n  * [x] old box' }),
      note('unread', { asRead: false }),
      note('pinned'),
      note('locked', { scope: 'group:secret' }),
    ]);
    age();
    storage.upsert!(note('recent'));
    const vault = open();
    expect(ids(vault, ['pinned'], (scope) => scope !== 'group:secret')).toEqual(['plain']);
    expect(vault.noteSummaries()).toHaveLength(9);
  });

  test('opening, editing or a missing file keeps a note, across restarts', () => {
    ordinaryNotesStorage(file()).save([note('opened'), note('edited'), note('idle')]);
    age();
    const vault = open();
    vault.touchNote('opened');
    vault.touchNote('missing');
    vault.save(note('edited', { notes: 'Changed' }));
    expect(ids(open())).toEqual(['idle']);
    fs.rmSync(`${file()}.data`, { recursive: true });
    expect(ids(open())).toEqual([]);
  });
});
