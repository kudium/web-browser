/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { PasswordVault } from '../main/passwordManager/vault';
import { duplicatePairs, duplicateReviewOptions } from '../main/passwordManager/duplicates';
import type { VaultItem } from '../browser/passwordManager';
const item = (id: string, password = 'old'): VaultItem => ({ id, title: id, kind: 'login', origin: 'https://example.test', username: 'demo', password, allowAI: true, fields: [] });
let root: string, vault: PasswordVault;
beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'duplicate-review-')); vault = new PasswordVault(path.join(root, 'vault.json')); vault.unlock('disposable duplicate review password', true); });
afterEach(() => { vault.lock(); fs.rmSync(root, { recursive: true, force: true }); });

test('review describes likely conflicts without exposing protected values', () => {
  const a = item('one'), b = item('two', 'new');
  const pairs = duplicatePairs([a, b, { ...item('different'), username: 'other' }, { ...item('site'), origin: 'https://other.test' }]);
  expect(pairs).toHaveLength(1); expect(pairs[0].conflicts).toEqual(['Password']);
  const options = duplicateReviewOptions(a, b, pairs[0]);
  expect(options.defaultId).toBe(3); expect(options.buttons).toContain('Keep both');
  expect(options.detail).not.toContain('old'); expect(options.detail).not.toContain('new');
});
test('review never changes saved records and excludes other groups and inherited browser data', () => {
  vault.save(item('one'), 'work'); vault.save(item('two'), 'work'); vault.save(item('other'), 'other'); vault.save(item('browser'));
  const before = JSON.stringify(vault.personalSyncRecords());
  expect(vault.duplicateReview('work')).toHaveLength(1); expect(vault.duplicateReview()).toHaveLength(0);
  expect(JSON.stringify(vault.personalSyncRecords())).toBe(before);
});
test('explicit keep choice merges additional fields and notes, keeps selected values and restrictive AI permission', () => {
  vault.save({ ...item('one'), notes: 'First note', fields: [{ name: 'City', value: 'Toronto', secret: false }] }, 'work');
  vault.save({ ...item('two', 'new'), notes: 'Second note', allowAI: false, fields: [{ name: 'Phone', value: '123', secret: false }] }, 'work');
  const snapshot = JSON.stringify([vault.edit('one', 'work'), vault.edit('two', 'work')]);
  vault.mergeDuplicate('one', 'two', snapshot, 'work');
  expect(vault.duplicateReview('work')).toHaveLength(0); expect(vault.records('work')).toHaveLength(1);
  const kept = vault.edit('one', 'work');
  expect(kept.password).toBe('old'); expect(kept.fields.find(field => field.name === 'Password')?.value).toBe('old');
  expect(kept.fields.find(field => field.name === 'Phone')?.value).toBe('123'); expect(kept.notes).toBe('First note\n\nSecond note'); expect(kept.allowAI).toBe(false);
});
test('keep second works and a changed snapshot blocks the merge', () => {
  vault.save(item('one'), 'work'); vault.save(item('two', 'new'), 'work');
  const snapshot = JSON.stringify([vault.edit('two', 'work'), vault.edit('one', 'work')]);
  vault.save({ ...vault.edit('one', 'work'), notes: 'Changed' }, 'work');
  expect(() => vault.mergeDuplicate('two', 'one', snapshot, 'work')).toThrow('Saved data changed');
  vault.mergeDuplicate('two', 'one', JSON.stringify([vault.edit('two', 'work'), vault.edit('one', 'work')]), 'work');
  expect(vault.edit('two', 'work').password).toBe('new');
});
test('browser records with group customizations are excluded from destructive merging', () => {
  vault.save(item('one')); vault.save(item('two'));
  vault.save({ ...vault.edit('one'), password: 'group-secret' }, 'work');
  expect(vault.duplicateReview()).toHaveLength(0);
  expect(vault.edit('one', 'work').password).toBe('group-secret');
});
test('cross-group and unrelated merges are rejected', () => {
  vault.save(item('one'), 'work'); vault.save(item('two'), 'other');
  expect(() => vault.mergeDuplicate('one', 'two', '', 'work')).toThrow();
  expect(vault.records('work').map(record => record.id)).toEqual(['one']);
});
test('write failures roll back both records atomically', () => {
  vault.save(item('one'), 'work'); vault.save(item('two'), 'work');
  const snapshot = JSON.stringify([vault.edit('one', 'work'), vault.edit('two', 'work')]);
  const write = jest.spyOn(fs, 'renameSync').mockImplementation(() => { throw new Error('disk failure'); });
  try { expect(() => vault.mergeDuplicate('one', 'two', snapshot, 'work')).toThrow('disk failure'); } finally { write.mockRestore(); }
  expect(vault.records('work')).toHaveLength(2);
});

test('explicit field cleanup removes identical copies and preserves different values in one record', () => {
  vault.save({ ...item('one'), kind: 'knowledge', fields: [
    { name: 'Email', value: 'demo@example.test', secret: false },
    { name: 'Username', value: 'demo@example.test', secret: false },
    { name: 'Email alternate', aliases: ['email'], value: 'other@example.test', secret: false },
  ] }, 'work');
  expect(vault.duplicateReview('work')[0].fieldsOnly).toBe(true);
  const record = vault.edit('one', 'work');
  vault.mergeDuplicate('one', 'one', JSON.stringify([record, record]), 'work');
  const saved = vault.edit('one', 'work');
  expect(saved.fields.map(field => field.value)).toEqual(['demo@example.test', 'other@example.test']);
  expect(saved.fields[0].aliases).toContain('Username');
  expect(vault.records('work')).toHaveLength(1);
});
