/** @jest-environment node */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { PasswordVault } from '../main/passwordManager/vault';
import {
  autofillItems,
  selectedAutofillLogin,
  selectedAutofillRecord,
  browsePasswords,
  selectedPassword,
} from '../main/passwordManager/autofillChoices';
import { browseSavedData } from '../main/passwordManager/browse';

test('shared Autofill prioritizes the current group and rechecks source locks on selection', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'autofill-cross-group-'));
  const vault = new PasswordVault(path.join(root, 'vault.json'));
  const locked = new Set<string>(['group:locked']);
  const available = (scope: string) => !locked.has(scope);
  const url = 'https://example.com/login';
  try {
    vault.unlock('disposable long master password', true);
    const save = (id: string, scope?: string, origin = 'https://example.com') =>
      vault.save(
        {
          id,
          title: id,
          kind: 'login',
          origin,
          username: `${id}@example.test`,
          password: `${id}-secret`,
          fields: [],
          allowAI: false,
        },
        scope,
      );
    save('browser');
    save('foreign', 'group:other');
    save('local', 'group:current');
    save('locked', 'group:locked');
    save('unrelated', 'group:other', 'https://other.example');
    expect(
      autofillItems(vault, url, 'group:current', available).map(
        (item) => item.id,
      ),
    ).toEqual(['local', 'browser', 'foreign']);
    expect(
      vault
        .autofillStatus('group:current', available)
        .items.map((item) => item.id),
    ).toEqual(['local', 'browser', 'foreign', 'unrelated']);
    expect(
      selectedAutofillLogin(
        vault,
        'foreign',
        url,
        'group:current',
        false,
        available,
      ),
    ).toMatchObject({
      password: 'foreign-secret',
      origin: 'https://example.com',
    });
    expect(
      browsePasswords(vault, 'group:current', available).map((item) => item.id),
    ).toContain('unrelated');
    expect(
      selectedPassword(vault, 'foreign', undefined, 'group:current', available),
    ).toBe('foreign-secret');
    expect(() =>
      selectedAutofillRecord(
        vault,
        'unrelated',
        url,
        'group:current',
        false,
        available,
      ),
    ).toThrow();
    expect(
      selectedAutofillRecord(
        vault,
        'unrelated',
        url,
        'group:current',
        true,
        available,
      ).origin,
    ).toBe('https://example.com');
    expect(
      vault.records('group:other').find((item) => item.id === 'unrelated')
        ?.origin,
    ).toBe('https://other.example');
    locked.add('group:other');
    expect(
      autofillItems(vault, url, 'group:current', available).map(
        (item) => item.id,
      ),
    ).toEqual(['local', 'browser']);
    expect(() =>
      selectedAutofillLogin(
        vault,
        'foreign',
        url,
        'group:current',
        false,
        available,
      ),
    ).toThrow();
    expect(() =>
      selectedAutofillRecord(
        vault,
        'unrelated',
        url,
        'group:current',
        true,
        available,
      ),
    ).toThrow();
  } finally {
    vault.lock();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('shared browsing preserves current-group overrides and never resurrects hidden browser data', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'autofill-overrides-'));
  const vault = new PasswordVault(path.join(root, 'vault.json'));
  try {
    vault.unlock('disposable long master password', true);
    vault.save({
      id: 'profile',
      title: 'Profile',
      kind: 'profile',
      origin: '',
      username: '',
      password: '',
      fields: [{ name: 'Email', value: 'base@example.test', secret: false }],
      allowAI: false,
    });
    vault.save(
      {
        id: 'profile',
        title: 'Profile',
        kind: 'profile',
        origin: '',
        username: '',
        password: '',
        fields: [
          { name: 'Email', value: 'override@example.test', secret: false },
        ],
        allowAI: false,
      },
      'group:current',
    );
    expect(
      browseSavedData(vault, 'group:current', () => true)[0].fields[0].value,
    ).toBe('override@example.test');
    vault.hide('profile', 'group:current');
    expect(vault.autofillRecords('group:current', () => true)).toEqual([]);
    expect(vault.autofillStatus('group:current', () => true).items).toEqual([]);
    vault.lock();
    expect(vault.autofillStatus('group:current', () => true).items).toEqual([]);
  } finally {
    vault.lock();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
