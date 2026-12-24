import { compareScopedAutofill } from '../../browser/autofillPriority';
import { getDomain } from 'tldts';
import { personalDataWebsiteOrigin } from '../../browser/personalDataWebsite';
import { isProtectedField } from '../../browser/passwordManager';
import type { VaultField } from '../../browser/passwordManager';
import type { PasswordVault } from './vault';
import { loginCredentials } from './loginCredentials';

/** Related websites are suggestions, never an automatic credential grant. */
export function relatedAutofillOrigin(saved: string, target: string) {
  try {
    const a = new URL(personalDataWebsiteOrigin(saved));
    const b = new URL(personalDataWebsiteOrigin(target));
    if (a.origin === b.origin || a.protocol !== b.protocol || a.port !== b.port)
      return false;
    const domain = getDomain(a.hostname, { allowPrivateDomains: true });
    return (
      !!domain &&
      domain === getDomain(b.hostname, { allowPrivateDomains: true })
    );
  } catch {
    return false;
  }
}

export function autofillItems(
  vault: PasswordVault,
  url: string,
  scope?: string,
  available?: (scope: string) => boolean,
) {
  if (!vault.status().enabled || !vault.status().autofill)
    throw new Error('Personal Data is disabled.');
  const target = personalDataWebsiteOrigin(url);
  const records = available
    ? vault.autofillRecords(scope, available)
    : vault.records(scope);
  const exact = records.filter(
    (item) => !item.origin || item.origin === target,
  );
  const ids = new Set(exact.map((item) => item.id));
  return [
    ...exact,
    ...records.flatMap((item) => {
      if (ids.has(item.id) || !relatedAutofillOrigin(item.origin, url))
        return [];
      const credentials = loginCredentials(item, true);
      return credentials
        ? [{ ...item, kind: 'login' as const, ...credentials, fields: [] }]
        : [];
    }),
  ];
}

export function selectedAutofillLogin(
  vault: PasswordVault,
  id: string,
  url: string,
  scope?: string,
  related = false,
  available?: (scope: string) => boolean,
) {
  if (!vault.status().enabled || !vault.status().autofill)
    throw new Error('Personal Data is disabled.');
  if (!related)
    return selectedAutofillRecord(vault, id, url, scope, false, available);
  const item = (
    available ? vault.autofillRecords(scope, available) : vault.records(scope)
  ).find((item) => item.id === id && relatedAutofillOrigin(item.origin, url));
  const credentials = item && loginCredentials(item, true);
  if (!item || !credentials)
    throw new Error('This account is not available for this website.');
  return {
    ...item,
    kind: 'login' as const,
    ...credentials,
    fields: [],
    origin: personalDataWebsiteOrigin(url),
  };
}

export const passwordField = (field: VaultField) =>
  !!field.value &&
  isProtectedField(field) &&
  [field.name, ...(field.aliases || [])].some((name) =>
    /\bpassword\b/i.test(name),
  );

/** Browse metadata only. Values remain in the main process until selected and authenticated. */
export function browsePasswords(
  vault: PasswordVault,
  scope?: string,
  available?: (scope: string) => boolean,
) {
  if (!vault.status().enabled || !vault.status().autofill)
    throw new Error('Personal Data is disabled.');
  return vault.deduplicateAutofill((
    available ? vault.autofillRecords(scope, available) : vault.records(scope)
  )
    .filter((item) => ['login', 'knowledge', 'profile'].includes(item.kind))
    .sort(
      (a, b) => compareScopedAutofill(a, b, { scope }),
    ))
    .flatMap((item) => {
      const fields = item.fields.flatMap((field, fieldIndex) =>
        passwordField(field) ? [{ name: field.name, fieldIndex }] : [],
      );
      const choices: { name: string; fieldIndex?: number }[] =
        item.kind === 'login' && item.password
          ? [{ name: 'Password' }, ...fields]
          : fields;
      return choices.length
        ? [
            {
              id: item.id,
              title: item.title,
              username: item.username,
              origin: item.origin,
              sourceLabel: item.scope ? 'Group data' : 'Browser data',
              fields: choices,
            },
          ]
        : [];
    })
    .slice(0, 100);
}

export function selectedPassword(
  vault: PasswordVault,
  id: string,
  fieldIndex: number | undefined,
  scope?: string,
  available?: (scope: string) => boolean,
) {
  if (!vault.status().enabled || !vault.status().autofill)
    throw new Error('Personal Data is disabled.');
  const item = (
    available ? vault.autofillRecords(scope, available) : vault.records(scope)
  ).find(
    (item) =>
      item.id === id && ['login', 'knowledge', 'profile'].includes(item.kind),
  );
  if (!item) throw new Error('Choose an available password.');
  if (fieldIndex === undefined && item.kind === 'login' && item.password)
    return item.password;
  const field =
    Number.isInteger(fieldIndex) && fieldIndex! >= 0
      ? item.fields[fieldIndex!]
      : undefined;
  if (!field || !passwordField(field))
    throw new Error('Choose an available password.');
  return field.value;
}

/** Explicit selections pin the destination without changing a record's saved origin. */
export function selectedAutofillRecord(
  vault: PasswordVault,
  id: string,
  url: string,
  scope?: string,
  reuse = false,
  available?: (scope: string) => boolean,
) {
  if (!vault.status().enabled || !vault.status().autofill)
    throw new Error('Personal Data is disabled.');
  const origin = personalDataWebsiteOrigin(url);
  const item = (
    available ? vault.autofillRecords(scope, available) : vault.records(scope)
  ).find(
    (item) =>
      item.id === id &&
      ['login', 'profile', 'knowledge', 'payment'].includes(item.kind),
  );
  if (!item || (!reuse && item.origin && item.origin !== origin))
    throw new Error('This account is not authorized for this website.');
  return { ...item, origin };
}

/** Return undefined when the selected value needs a protected read.
 * Only the main process chooses the access mode, never the page request. */
export function selectedAutofillCopy(
  vault: PasswordVault,
  request: { id: string; fieldIndex?: number; identity?: 'username' | 'password'; related?: boolean },
  url: string,
  scope?: string,
  available?: (scope: string) => boolean,
  access: 'visible' | 'authenticated' = 'visible',
) {
  const item = request.identity
    ? selectedAutofillLogin(vault, request.id, url, scope, request.related === true, available)
    : selectedAutofillRecord(vault, request.id, url, scope, false, available);
  if (request.identity) {
    if (item.kind !== 'login') throw new Error('Choose a saved login.');
    if (request.identity === 'username') return item.username;
    return access === 'authenticated' ? item.password : undefined;
  }
  const field = request.fieldIndex === undefined ? undefined : item.fields[request.fieldIndex];
  if (!field) throw new Error('Choose a saved field.');
  if (access === 'visible' && (item.kind === 'payment' || isProtectedField(field)))
    return undefined;
  return field.value;
}
