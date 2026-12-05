/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { PasswordVault } from '../main/passwordManager/vault';
import { relatedAutofillOrigin, autofillItems, selectedAutofillLogin, browsePasswords, selectedPassword } from '../main/passwordManager/autofillChoices';

it('matches related subdomains using private suffixes, without crossing transports, ports or shared hosting', () => {
  expect(relatedAutofillOrigin('https://example.co.uk', 'https://login.example.co.uk')).toBe(true);
  expect(relatedAutofillOrigin('https://www.example.com', 'https://accounts.example.com')).toBe(true);
  for (const [saved, target] of [
    ['https://example.co.uk', 'https://other.co.uk'],
    ['https://alice.github.io', 'https://bob.github.io'],
    ['https://example.com', 'https://example.com.evil.test'],
    ['https://example.com', 'http://login.example.com'],
    ['https://example.com:8443', 'https://login.example.com'],
    ['http://localhost:3000', 'http://localhost:3001'],
    ['http://127.0.0.1', 'http://127.0.0.2'],
    ['https://user:password@example.com', 'https://login.example.com'],
  ]) expect(relatedAutofillOrigin(saved, target)).toBe(false);
});

it('keeps related logins optional, scope-bound and unavailable to automatic or AI filling', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'autofill-choices-'));
  const vault = new PasswordVault(path.join(root, 'vault.json'));
  try {
    vault.unlock('long disposable master password', true);
    const save = (id: string, origin: string, scope?: string) => vault.save({
      id, title: id, kind: 'login', origin, username: 'user', password: 'stored-password', fields: [], allowAI: true,
    }, scope);
    save('exact', 'https://login.example.com'); save('related', 'https://example.com');
    save('other-group', 'https://example.com', 'group:other'); save('unrelated', 'https://unrelated.com');
    vault.save({ id: 'saved-form', title: 'Form account', kind: 'knowledge', origin: 'https://example.com', username: '', password: '', allowAI: true, fields: [
      { name: 'Email', value: 'form-user@example.com', secret: false },
      { name: 'Password', value: 'form-password', secret: true },
      { name: 'Phone', value: 'unrelated-field', secret: false },
    ] });
    const url = 'https://login.example.com';
    expect(autofillItems(vault, url, 'group:current').map(item => item.id)).toEqual(['exact', 'related', 'saved-form']);
    expect(selectedAutofillLogin(vault, 'saved-form', url, undefined, true)).toMatchObject({ kind: 'login', username: 'form-user@example.com', password: 'form-password', fields: [] });
    expect(() => vault.forFill('saved-form', url, true)).toThrow('not authorized');
    expect(() => vault.forFill('related', url, true)).toThrow('not authorized');
    expect(() => vault.forFill('related', url, false)).toThrow('not authorized');
    expect(selectedAutofillLogin(vault, 'related', url, 'group:current', true).origin).toBe(url);
    expect(() => selectedAutofillLogin(vault, 'other-group', url, 'group:current', true)).toThrow('not available');
    expect(() => selectedAutofillLogin(vault, 'unrelated', url, undefined, true)).toThrow('not available');
    expect(vault.records().find(item => item.id === 'related')?.origin).toBe('https://example.com');
    vault.save({ id: 'password-only', title: 'Password only', kind: 'login', origin: 'https://example.com', username: '', password: 'only-password', fields: [], allowAI: false });
    expect(selectedAutofillLogin(vault, 'password-only', url, undefined, true)).toMatchObject({ username: '', password: 'only-password' });
  } finally { vault.lock(); fs.rmSync(root, { recursive: true, force: true }); }
});

it('browses password metadata without values and rejects other secrets and foreign groups', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'password-choices-'));
  const vault = new PasswordVault(path.join(root, 'vault.json'));
  try {
    vault.unlock('long disposable master password', true);
    vault.save({ id: 'login', title: 'Main', kind: 'login', origin: 'https://other.example', username: 'user', password: 'login-secret', fields: [], allowAI: false });
    vault.save({ id: 'profile', title: 'Personal', kind: 'profile', origin: '', username: '', password: '', fields: [
      { name: 'Password', secret: true, value: 'profile-secret' },
      { name: 'API key', secret: true, value: 'api-secret' },
    ], allowAI: false }, 'group:current');
    vault.save({ id: 'foreign', title: 'Other group', kind: 'login', origin: 'https://other.example', username: 'user', password: 'foreign-secret', fields: [], allowAI: false }, 'group:other');
    const choices = browsePasswords(vault, 'group:current');
    expect(choices.map(item => item.id)).toEqual(['profile', 'login']);
    expect(JSON.stringify(choices)).not.toMatch(/login-secret|profile-secret|api-secret|foreign-secret|API key/);
    expect(selectedPassword(vault, 'login', undefined, 'group:current')).toBe('login-secret');
    expect(selectedPassword(vault, 'profile', 0, 'group:current')).toBe('profile-secret');
    expect(() => selectedPassword(vault, 'profile', 1, 'group:current')).toThrow('available password');
    expect(() => selectedPassword(vault, 'foreign', undefined, 'group:current')).toThrow('available password');
    vault.lock(); expect(() => selectedPassword(vault, 'login', undefined)).toThrow();
  } finally { vault.lock(); fs.rmSync(root, { recursive: true, force: true }); }
});
