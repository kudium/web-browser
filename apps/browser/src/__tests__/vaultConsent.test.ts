/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from 'crypto';
import { PasswordVault } from '../main/passwordManager/vault';
import { saveWebsiteFields } from '../main/passwordManager/websiteFields';
import { hasSavedWebsiteLogin } from '../main/passwordManager/websiteLogin';
import {
  entryForEditor,
  entryForSave,
  VaultItem,
} from '../browser/passwordManager';

const password = 'disposable consent test credential';
let root: string;
let filename: string;
let vault: PasswordVault;
const record: VaultItem = {
  id: 'record',
  title: 'Private profile',
  kind: 'profile',
  origin: '',
  username: '',
  password: '',
  notes: 'confidential test fact',
  fields: [{ name: 'email', value: 'fixture@example.test', secret: false }],
  allowAI: false,
};

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kudiumbrowser-consent-'));
  filename = path.join(root, 'vault.json');
  vault = new PasswordVault(filename);
  vault.unlock(password, true);
});
afterEach(() => {
  vault.lock();
  fs.rmSync(root, { recursive: true, force: true });
});

it.each(['login', 'profile', 'payment', 'knowledge'] as const)(
  'preserves explicit false and true through %s editor/save/restart',
  (kind) => {
    const input = { ...record, kind };
    expect(entryForSave(entryForEditor(input)).allowAI).toBe(false);
    vault.save(entryForSave(entryForEditor(input)));
    expect(vault.edit(record.id).allowAI).toBe(false);
    expect(vault.search('confidential')).toEqual([]);
    expect(() => vault.readSafe(record.id)).toThrow('AI access disabled');
    expect(() =>
      vault.forFill(record.id, 'https://fixture.example', true)
    ).toThrow();
    vault.save({ ...vault.edit(record.id), allowAI: true });
    vault.lock();
    vault.unlock(password);
    expect(vault.edit(record.id).allowAI).toBe(true);
    vault.save({ ...vault.edit(record.id), allowAI: false });
    vault.lock();
    vault.unlock(password);
    expect(vault.edit(record.id).allowAI).toBe(false);
  }
);

it('defaults missing consent and new AI-saved memories to off', () => {
  const { allowAI, ...missing } = record;
  vault.save(missing as VaultItem);
  expect(vault.edit(record.id).allowAI).toBe(false);
  vault.saveMemory({
    kind: 'knowledge',
    title: 'Saved fact',
    fields: [],
    notes: 'new fact',
  });
  expect(vault.records().find((item) => item.id !== record.id)?.allowAI).toBe(
    false
  );
});

it('preserves group overrides and their inheritance across restart', () => {
  vault.save({ ...record, allowAI: true });
  vault.save({ ...vault.edit(record.id, 'group'), allowAI: false }, 'group');
  vault.lock();
  vault.unlock(password);
  expect(vault.edit(record.id).allowAI).toBe(true);
  expect(vault.edit(record.id, 'group').allowAI).toBe(false);
  expect(vault.search('confidential', 'group')).toEqual([]);
  vault.reset(record.id, 'group');
  expect(vault.edit(record.id, 'group').allowAI).toBe(true);
});

it('does not enable missing/false legacy record, override or global consent', () => {
  vault.save({ ...record, allowAI: true });
  vault.lock();
  const envelope = JSON.parse(fs.readFileSync(filename, 'utf8'));
  const key = scryptSync(password, Buffer.from(envelope.salt, 'base64'), 32, {
    N: 32768,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  });
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(envelope.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  const legacy = JSON.parse(
    Buffer.concat([
      decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
      decipher.final(),
    ]).toString('utf8')
  );
  delete legacy.unifiedAccess;
  legacy.ai = false;
  legacy.items[0].allowAI = false;
  legacy.items.push({ ...legacy.items[0], id: 'missing' });
  delete legacy.items[1].allowAI;
  legacy.overrides = [
    { scope: 'group', recordId: record.id, patch: { allowAI: false } },
  ];
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  envelope.iv = iv.toString('base64');
  envelope.ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(legacy)),
    cipher.final(),
  ]).toString('base64');
  envelope.tag = cipher.getAuthTag().toString('base64');
  key.fill(0);
  fs.writeFileSync(filename, JSON.stringify(envelope));
  vault.unlock(password);
  expect(vault.edit(record.id).allowAI).toBe(false);
  expect(vault.edit('missing').allowAI).toBe(false);
  expect(vault.edit(record.id, 'group').allowAI).toBe(false);
  expect(vault.status().ai).toBe(false);
});


it.each(['login', 'knowledge'] as const)('recognizes saved %s credentials only for the matching website, values and group', (kind) => {
  vault.save({ ...record, kind, origin: 'https://fixture.example', username: kind === 'login' ? 'sam@example.test' : '', password: kind === 'login' ? 'saved-secret' : '', fields: kind === 'login' ? [] : [
    { name: 'Email address', aliases: ['email'], value: 'sam@example.test', secret: false },
    { name: 'Account secret', aliases: ['current-password'], value: 'saved-secret', secret: true },
  ] });
  const check = (url = 'https://fixture.example/account', scope?: string, user = 'sam@example.test', secret = 'saved-secret') => hasSavedWebsiteLogin(vault, url, scope, user, secret);
  expect(check()).toBe(true);
  expect(check('https://other.example')).toBe(false);
  expect(check(undefined, undefined, 'another@example.test')).toBe(false);
  expect(check(undefined, undefined, undefined, 'changed-secret')).toBe(false);
  vault.save({ ...vault.edit(record.id), username: 'group-user', password: 'group-secret', fields: [] }, 'group');
  expect(check(undefined, 'group')).toBe(false);
  expect(check()).toBe(true);
});

it('does not combine credentials from separate records or treat a general profile as a website login', () => {
  vault.save({ ...record, fields: [{ name: 'Username', value: 'sam', secret: false }, { name: 'Password', value: 'secret', secret: true }] });
  expect(hasSavedWebsiteLogin(vault, 'https://fixture.example', undefined, 'sam', 'secret')).toBe(false);
  vault.save({ ...record, origin: 'https://fixture.example', fields: [{ name: 'Username', value: 'sam', secret: false }] });
  vault.save({ ...record, id: 'other', origin: 'https://fixture.example', fields: [{ name: 'Password', value: 'secret', secret: true }] });
  expect(hasSavedWebsiteLogin(vault, 'https://fixture.example', undefined, 'sam', 'secret')).toBe(false);
});


it('saves separate website accounts and updates only the matching identity after confirmation', () => {
  const url = 'https://fixture.example/login';
  const fields = (user: string, secret: string) => [
    { name: 'Username', value: user, secret: false, aliases: ['email'] },
    { name: 'Password', value: secret, secret: true },
  ];
  expect(saveWebsiteFields(vault, url, undefined, fields('first', 'first-secret')).saved).toBe(true);
  expect(saveWebsiteFields(vault, url, undefined, fields('second', 'second-secret')).saved).toBe(true);
  expect(vault.matching(url)).toHaveLength(2);
  expect(hasSavedWebsiteLogin(vault, url, undefined, 'first', 'first-secret')).toBe(true);
  expect(hasSavedWebsiteLogin(vault, url, undefined, 'second', 'second-secret')).toBe(true);
  expect(saveWebsiteFields(vault, url, undefined, fields('second', 'changed'))).toMatchObject({ needsUpdate: true, saved: false });
  expect(hasSavedWebsiteLogin(vault, url, undefined, 'second', 'second-secret')).toBe(true);
  expect(saveWebsiteFields(vault, url, undefined, fields('second', 'changed'), true)).toEqual({ saved: true, updated: true });
  expect(hasSavedWebsiteLogin(vault, url, undefined, 'first', 'first-secret')).toBe(true);
  expect(hasSavedWebsiteLogin(vault, url, undefined, 'second', 'changed')).toBe(true);
  expect(vault.matching(url)).toHaveLength(2);
});


it('updates a legacy saved login without creating another record or silently replacing its password', () => {
  const url = 'https://fixture.example';
  vault.save({ ...record, kind: 'login', origin: url, username: 'sam', password: 'old', fields: [] });
  const incoming = [{ name: 'Username', value: 'sam', secret: false }, { name: 'Password', value: 'new', secret: true }];
  expect(saveWebsiteFields(vault, url, undefined, incoming)).toMatchObject({ needsUpdate: true, saved: false });
  expect(vault.edit(record.id).password).toBe('old');
  saveWebsiteFields(vault, url, undefined, incoming, true);
  expect(vault.edit(record.id).password).toBe('new');
  expect(vault.matching(url)).toHaveLength(1);
});

it('updates a password-only save for a single imported login after confirmation', () => {
  const url = 'https://fixture.example';
  vault.save({ ...record, kind: 'login', origin: url, username: 'sam', password: 'old', fields: [] });
  const incoming = [{ name: 'Password', value: 'replacement', secret: true }];
  expect(saveWebsiteFields(vault, url, undefined, incoming)).toMatchObject({ needsUpdate: true, saved: false });
  expect(vault.edit(record.id).password).toBe('old');
  saveWebsiteFields(vault, url, undefined, incoming, true);
  expect(vault.edit(record.id).password).toBe('replacement');
  expect(vault.matching(url)).toHaveLength(1);
});

it('updates a custom password alias rather than adding a second password field', () => {
  const url = 'https://fixture.example';
  vault.save({ ...record, kind: 'knowledge', origin: url, fields: [
    { name: 'Account secret', aliases: ['current-password'], value: 'old', secret: true },
  ] });
  const incoming = [{ name: 'Password', value: 'replacement', secret: true }];
  expect(saveWebsiteFields(vault, url, undefined, incoming)).toMatchObject({ needsUpdate: true, saved: false });
  saveWebsiteFields(vault, url, undefined, incoming, true);
  expect(vault.forFill(record.id, url).fields).toHaveLength(1);
  expect(vault.forFill(record.id, url).fields[0].value).toBe('replacement');
});

it('offers account choices for ambiguous password-only saves without changing either account', () => {
  const url = 'https://fixture.example';
  for (const username of ['first', 'second']) saveWebsiteFields(vault, url, undefined, [
    { name: 'Username', value: username, secret: false },
    { name: 'Password', value: `${username}-secret`, secret: true },
  ]);
  expect(saveWebsiteFields(vault, url, undefined, [{ name: 'Password', value: 'replacement', secret: true }], true)).toEqual({ saved: false, needsAccount: true, accounts: ['first', 'second'] });
  expect(hasSavedWebsiteLogin(vault, url, undefined, 'first', 'first-secret')).toBe(true);
  expect(hasSavedWebsiteLogin(vault, url, undefined, 'second', 'second-secret')).toBe(true);
  const selected = [{ name: 'Password', value: 'replacement', secret: true }, { name: 'Username', value: 'second', secret: false }];
  expect(saveWebsiteFields(vault, url, undefined, selected)).toMatchObject({ needsUpdate: true, saved: false });
  saveWebsiteFields(vault, url, undefined, selected, true);
  expect(hasSavedWebsiteLogin(vault, url, undefined, 'second', 'replacement')).toBe(true);
  expect(hasSavedWebsiteLogin(vault, url, undefined, 'first', 'first-secret')).toBe(true);
});

it('bounds website labels and account titles without truncating saved values', () => {
  const url = 'https://fixture.example';
  const username = 'u'.repeat(200);
  saveWebsiteFields(vault, url, undefined, [{ name: 'Username', value: 'first', secret: false }]);
  saveWebsiteFields(vault, url, undefined, [
    { name: 'Username', value: username, secret: false },
    { name: 'p'.repeat(200), aliases: ['a'.repeat(200)], value: 'secret'.repeat(600), secret: true },
  ]);
  const saved = vault.matching(url).map((item) => vault.forFill(item.id, url)).find((item) => item.fields.some((field) => field.value === username))!;
  expect(saved.title).toHaveLength(120);
  expect(saved.fields[1].name).toHaveLength(120);
  expect(saved.fields[1].aliases?.[0]).toHaveLength(120);
  expect(saved.fields[1].value).toBe('secret'.repeat(600));
  expect(() => saveWebsiteFields(vault, url, undefined, [{ name: 'Password', value: 'x'.repeat(4097), secret: true }])).toThrow('too long');
  expect(vault.matching(url)).toHaveLength(2);
});


it('keeps preferred login routes separate for each account and group', () => {
  const origin = 'https://fixture.example';
  vault.save({ ...record, kind: 'login', origin, username: 'regular', password: 'fixture-secret', loginURL: `${origin}/login?next=/orders#step` });
  expect(vault.edit(record.id).loginURL).toBe(`${origin}/login`);
  vault.save({ ...vault.edit(record.id), loginURL: `${origin}/business/login` }, 'business-group');
  expect(vault.edit(record.id, 'business-group').loginURL).toBe(`${origin}/business/login`);
  expect(vault.edit(record.id).loginURL).toBe(`${origin}/login`);
  expect(() => vault.save({ ...vault.edit(record.id), loginURL: 'https://other.example/login' })).toThrow('HTTPS website');
});

it('enables AI on new website form saves while preserving an existing opt-out', () => {
  const url = 'https://fixture.example/login';
  const fields = [{ name: 'email', value: 'fixture@example.test', secret: false }];
  saveWebsiteFields(vault, url, undefined, fields);
  const saved = vault.matching(url)[0];
  expect(saved.allowAI).toBe(true);
  vault.save({ ...vault.edit(saved.id), allowAI: false });
  saveWebsiteFields(vault, url, undefined, fields);
  expect(vault.edit(saved.id).allowAI).toBe(false);
});

it('saves HTTP website records with strict scheme, port and group scope', () => {
  vault.save({ ...record, origin: 'http://localhost:8989', allowAI: true }, 'local-group');
  expect(vault.forFill(record.id, 'http://localhost:8989/login', true, 'local-group').origin).toBe('http://localhost:8989');
  expect(() => vault.forFill(record.id, 'https://localhost:8989', true, 'local-group')).toThrow();
  expect(() => vault.forFill(record.id, 'http://localhost:8990', true, 'local-group')).toThrow();
  expect(() => vault.forFill(record.id, 'http://localhost:8989', true, 'other-group')).toThrow();
});

it('deduplicates equivalent group form fields and skips writes on unchanged repeated saves', () => {
  const url = 'https://fixture.example';
  const scope = 'group:work';
  const fields = [
    { name: 'Email', value: 'demo@example.test', secret: false },
    { name: 'Username', value: 'demo@example.test', secret: false },
  ];
  expect(saveWebsiteFields(vault, url, scope, fields).saved).toBe(true);
  const item = vault.matching(url, false, scope)[0];
  expect(vault.forFill(item.id, url, false, scope).fields).toHaveLength(1);
  const save = jest.spyOn(vault, 'save');
  expect(saveWebsiteFields(vault, url, scope, fields)).toMatchObject({ saved: true, unchanged: true });
  expect(save).not.toHaveBeenCalled();
  expect(vault.matching(url, false, scope)).toHaveLength(1);
  expect(vault.matching(url)).toHaveLength(0);
});

it('recognizes alternate field labels and asks only before replacing changed group data', () => {
  const url = 'https://fixture.example';
  const scope = 'group:work';
  saveWebsiteFields(vault, url, scope, [
    { name: 'Email address', value: 'demo@example.test', secret: false },
    { name: 'Phone number', value: '111', secret: false },
    { name: 'City', value: 'Toronto', secret: false },
  ]);
  const id = vault.matching(url, false, scope)[0].id;
  const incoming = [
    { name: 'email', value: 'demo@example.test', secret: false },
    { name: 'tel', value: '222', secret: false },
  ];
  const save = jest.spyOn(vault, 'save');
  expect(saveWebsiteFields(vault, url, scope, incoming)).toMatchObject({ needsUpdate: true, saved: false, changedFields: ['Phone number'] });
  expect(save).not.toHaveBeenCalled();
  expect(vault.forFill(id, url, false, scope).fields[1].value).toBe('111');
  saveWebsiteFields(vault, url, scope, incoming, true);
  expect(vault.forFill(id, url, false, scope).fields.map(field => field.value)).toEqual(['demo@example.test', '222', 'Toronto']);
  expect(vault.matching(url, false, scope)).toHaveLength(1);
});

it('does not collapse unrelated values, distinct identities or conflicting form inputs', () => {
  const url = 'https://fixture.example';
  const scope = 'group:work';
  saveWebsiteFields(vault, url, scope, [
    { name: 'Email', value: 'demo@example.test', secret: false },
    { name: 'City', value: 'same', secret: false },
    { name: 'Company', value: 'same', secret: false },
  ]);
  saveWebsiteFields(vault, url, scope, [{ name: 'Email', value: 'other@example.test', secret: false }]);
  expect(vault.matching(url, false, scope)).toHaveLength(2);
  const save = jest.spyOn(vault, 'save');
  expect(() => saveWebsiteFields(vault, url, scope, [
    { name: 'Email', value: 'demo@example.test', secret: false },
    { name: 'email address', value: 'different@example.test', secret: false },
  ], true)).toThrow('Different values match the same saved field');
  expect(save).not.toHaveBeenCalled();
  expect(vault.forFill(vault.matching(url, false, scope)[0].id, url, false, scope).fields).toHaveLength(3);
});

it('keeps browser data intact when group data changes and avoids unchanged inherited overrides', () => {
  const url = 'https://fixture.example';
  const fields = [{ name: 'Email', value: 'demo@example.test', secret: false }, { name: 'Phone', value: '111', secret: false }];
  saveWebsiteFields(vault, url, undefined, fields);
  const id = vault.matching(url)[0].id;
  const save = jest.spyOn(vault, 'save');
  expect(saveWebsiteFields(vault, url, 'group:work', fields)).toMatchObject({ unchanged: true });
  expect(save).not.toHaveBeenCalled();
  const changed = [fields[0], { ...fields[1], value: '222' }];
  expect(saveWebsiteFields(vault, url, 'group:work', changed)).toMatchObject({ needsUpdate: true });
  saveWebsiteFields(vault, url, 'group:work', changed, true);
  expect(vault.forFill(id, url).fields[1].value).toBe('111');
  expect(vault.forFill(id, url, false, 'group:work').fields[1].value).toBe('222');
  expect(vault.forFill(id, url, false, 'group:other').fields[1].value).toBe('111');
});

it('reuses a group record when its email and username are different account identifiers', () => {
  const url = 'https://fixture.example';
  const scope = 'group:work';
  saveWebsiteFields(vault, url, scope, [
    { name: 'Username', value: 'demo-user', secret: false },
    { name: 'Email', value: 'demo@example.test', secret: false },
  ]);
  saveWebsiteFields(vault, url, scope, [{ name: 'Email', value: 'demo@example.test', secret: false }]);
  const records = vault.matching(url, false, scope);
  expect(records).toHaveLength(1);
  expect(vault.forFill(records[0].id, url, false, scope).fields.map(field => field.value)).toEqual(['demo-user', 'demo@example.test']);
});

it('selects one copy value under the existing website and group boundaries', () => {
  const { selectedAutofillCopy } = require('../main/passwordManager/autofillChoices');
  const url = 'https://fixture.example';
  vault.save({ ...record, kind: 'login', origin: url, username: 'demo', password: 'protected-secret', fields: [{ name: 'Password', value: 'protected-secret', secret: true }] }, 'group:work');
  expect(selectedAutofillCopy(vault, { id: record.id, identity: 'username' }, url, 'group:work')).toBe('demo');
  expect(selectedAutofillCopy(vault, { id: record.id, identity: 'password' }, url, 'group:work')).toBeUndefined();
  expect(selectedAutofillCopy(vault, { id: record.id, identity: 'password' }, url, 'group:work', undefined, 'authenticated')).toBe('protected-secret');
  expect(selectedAutofillCopy(vault, { id: record.id, fieldIndex: 0 }, url, 'group:work')).toBeUndefined();
  expect(selectedAutofillCopy(vault, { id: record.id, fieldIndex: 0 }, url, 'group:work', undefined, 'authenticated')).toBe('protected-secret');
  expect(() => selectedAutofillCopy(vault, { id: record.id, fieldIndex: 99 }, url, 'group:work')).toThrow();
  expect(() => selectedAutofillCopy(vault, { id: record.id, identity: 'password' }, 'https://other.example', 'group:work')).toThrow();
  expect(() => selectedAutofillCopy(vault, { id: record.id, identity: 'password' }, url, 'group:other')).toThrow();
});

it('allows visible values only and classifies protected fields from stored metadata', () => {
  const { selectedAutofillCopy } = require('../main/passwordManager/autofillChoices');
  const url = 'https://fixture.example';
  vault.save({ ...record, fields: [
    ...record.fields,
    { name: 'Private', value: 'private', secret: true },
    { name: 'Custom', aliases: ['api-key'], value: 'restricted', secret: false },
  ] });
  const copy = (fieldIndex: number) => selectedAutofillCopy(vault, { id: record.id, fieldIndex }, url);
  expect(copy(0)).toBe('fixture@example.test');
  expect(copy(1)).toBeUndefined();
  expect(copy(2)).toBeUndefined();
});

it('identifies the affected account and separates replacement from added fields in update review', () => {
  const url = 'https://fixture.example';
  const scope = 'group:work';
  saveWebsiteFields(vault, url, scope, [{ name: 'Email', value: 'demo@example.test', secret: false }, { name: 'Phone', value: '111', secret: false }]);
  const result = saveWebsiteFields(vault, url, scope, [{ name: 'Email', value: 'demo@example.test', secret: false }, { name: 'Phone', value: '222', secret: false }, { name: 'City', value: 'Toronto', secret: false }]);
  expect(result).toMatchObject({ saved: false, needsUpdate: true, changedFields: ['Phone'], addedFields: ['City'], account: 'demo@example.test', recordTitle: 'fixture.example' });
  expect(JSON.stringify(result)).not.toContain('222'); expect(JSON.stringify(result)).not.toContain('Toronto');
});
