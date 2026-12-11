/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { autofillMetadata, AutofillMetadataCache } from '../main/passwordManager/autofillMetadata';
import { PasswordVault } from '../main/passwordManager/vault';
import { autofillIdentity } from '../main/passwordManager/autofillIdentity';
import {
  compareScopedAutofill,
  deduplicateAutofill,
} from '../browser/autofillPriority';
import {
  autofillItems,
  browsePasswords,
  selectedPassword,
} from '../main/passwordManager/autofillChoices';
import { browseSavedData } from '../main/passwordManager/browse';
import type { VaultItem } from '../browser/passwordManager';

const record = (id: string, scope?: string): VaultItem => ({
  id,
  scope,
  title: id,
  kind: 'knowledge',
  origin: 'https://example.com',
  username: '',
  password: '',
  allowAI: false,
  fields: [
    {
      name: 'Email',
      value: 'demo@example.com',
      secret: false,
      aliases: ['username', 'email'],
    },
    { name: 'Password', value: 'same-secret', secret: true },
  ],
});
const key = Buffer.alloc(32, 7);

test('identities ignore group, title and field order but preserve different fill data', () => {
  const a = record('one', 'group:one');
  const b = record('two', 'group:two');
  b.fields.reverse();
  b.fields[1].aliases!.reverse();
  expect(autofillIdentity(a, key)).toBe(autofillIdentity(b, key));
  for (const change of [
    {
      fields: a.fields.map((f) =>
        f.secret ? { ...f, value: 'different-secret' } : f,
      ),
    },
    {
      fields: a.fields.map((f) =>
        f.secret ? f : { ...f, value: 'other@example.com' },
      ),
    },
    { fields: a.fields.map((f) => ({ ...f, aliases: ['different-mapping'] })) },
    { origin: 'https://other.example' },
    { kind: 'login' as const, username: 'other', password: 'secret' },
  ])
    expect(autofillIdentity({ ...a, ...change }, key)).not.toBe(
      autofillIdentity(a, key),
    );
  expect(autofillIdentity(a, Buffer.alloc(32, 8))).not.toBe(
    autofillIdentity(a, key),
  );
  expect(autofillIdentity({ ...a, fields: [] }, key)).toBeUndefined();
});

test('shared display policy keeps the highest ranked copy and unknown legacy identities', () => {
  const a = record('foreign', 'group:two');
  const b = record('local', 'group:one');
  const ranked = [a, b].sort((x, y) =>
    compareScopedAutofill(x, y, { scope: 'group:one' }),
  );
  expect(
    deduplicateAutofill(ranked, (item) => autofillIdentity(item, key)),
  ).toEqual([b]);
  expect(deduplicateAutofill([a, b], () => undefined)).toHaveLength(2);
  expect(ranked).toHaveLength(2);
});

test('popup, browse and locked panel deduplicate while preserving records and effective overrides', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'autofill-dedup-'));
  const file = path.join(root, 'vault.json');
  const available = () => true;
  const vault = new PasswordVault(file);
  try {
    vault.unlock('disposable long master password', true);
    for (const item of [
      record('browser'),
      record('foreign', 'group:two'),
      record('local', 'group:one'),
    ])
      vault.save(item, item.scope);
    const different = record('different', 'group:two');
    different.fields[1].value = 'different-secret';
    vault.save(different, different.scope);
    const ranked = autofillItems(
      vault,
      'https://example.com/login',
      'group:one',
      available,
    ).sort((a, b) =>
      compareScopedAutofill(a, b, {
        scope: 'group:one',
        origin: 'https://example.com',
      }),
    );
    expect(vault.deduplicateAutofill(ranked).map((item) => item.id)).toEqual([
      'local',
      'different',
    ]);
    expect(
      browseSavedData(vault, 'group:one', available).map((item) => item.id),
    ).toEqual(['local', 'different']);
    expect(
      browsePasswords(vault, 'group:one', available).map((item) => item.id),
    ).toEqual(['local', 'different']);
    expect(vault.autofillRecords('group:one', available)).toHaveLength(4);
    expect(selectedPassword(vault, 'foreign', 1, 'group:one', available)).toBe(
      'same-secret',
    );
    const panelIds = (v: PasswordVault) =>
      deduplicateAutofill(
        v.autofillStatus('group:one', available).items,
        (item) => item.dedupeKey,
      ).map((item) => item.id);
    expect(panelIds(vault)).toEqual(['local', 'different']);
    vault.lock();
    expect(panelIds(vault)).toEqual(['local', 'different']);
    const restarted = new PasswordVault(file);
    expect(panelIds(restarted)).toEqual(['local', 'different']);
    await restarted.prepareAutoLoginMetadata();
    expect(
      restarted.autofillAvailability(
        'https://example.com',
        'group:one',
        available,
      ),
    ).toHaveLength(2);
    const summary = JSON.stringify(
      JSON.parse(fs.readFileSync(file, 'utf8')).summary,
    );
    expect(summary).not.toContain('same-secret');
    expect(summary).not.toContain('different-secret');
    const legacyEnvelope = JSON.parse(fs.readFileSync(file, 'utf8'));
    delete legacyEnvelope.summary.fillMetadata.identityVersion;
    for (const item of [...legacyEnvelope.summary.items, ...legacyEnvelope.summary.fillMetadata.records])
      delete item.dedupeKey;
    fs.writeFileSync(file, JSON.stringify(legacyEnvelope));
    const legacy = new PasswordVault(file);
    expect(panelIds(legacy)).toHaveLength(4); // Never infer equality from masked fields.
    legacy.unlock('disposable long master password');
    legacy.lock();
    expect(panelIds(new PasswordVault(file))).toEqual(['local', 'different']);
    vault.unlock('disposable long master password');
    const overridden = record('browser');
    overridden.fields[1].value = 'override-secret';
    vault.save(overridden, 'group:one');
    expect(panelIds(vault)).toEqual(['local', 'browser', 'different']);
    vault.lock();
    expect(panelIds(vault)).toEqual(['local', 'browser', 'different']);
    expect(
      vault.autofillAvailability('https://example.com', 'group:one', available),
    ).toHaveLength(3);
  } finally {
    vault.lock();
    fs.rmSync(root, { recursive: true, force: true });
  }
});


test('duplicates cannot exhaust the suggestion limit or replace an available source', () => {
  const copies = Array.from({ length: 60 }, (_, i) => record(`copy-${i}`, 'group:other'));
  const distinct = record('distinct', 'group:other');
  distinct.fields[1].value = 'another-secret';
  const local = record('local', 'group:current');
  const index = new AutofillMetadataCache(autofillMetadata([...copies, distinct, local], [], item => autofillIdentity(item, key)));
  expect(index.availability('https://example.com', 'group:current', () => true)).toHaveLength(2);
  expect(index.availability('https://example.com', 'group:current', scope => scope !== 'group:current')).toHaveLength(2);
});
