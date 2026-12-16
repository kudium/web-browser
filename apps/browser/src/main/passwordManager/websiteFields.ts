import { personalDataMatching } from '../../browser/personalDataMatching';
import { preferredLoginURL } from './loginRoute';
import type { VaultField } from '../../browser/passwordManager';
import { isProtectedField } from '../../browser/passwordManager';
import type { PasswordVault } from './vault';

const fieldType = (field: VaultField) => {
  const known = (field.name === 'new-password' ? 'current-password' : personalDataMatching.aliases(field.name)[0]) ||
    (field.aliases || []).flatMap(alias => personalDataMatching.aliases(alias))[0];
  return known === 'new-password' ? 'current-password' : known || field.name.trim().toLowerCase();
};
const accountField = (field: VaultField) => ['email', 'username'].includes(fieldType(field));
const sameField = (left: VaultField, right: VaultField) =>
  fieldType(left) === fieldType(right) ||
  (accountField(left) && accountField(right) && left.value === right.value);
const mergeField = (existing: VaultField, incoming: VaultField): VaultField => ({
  ...existing, value: incoming.value, secret: incoming.secret,
  aliases: Array.from(new Set([...(existing.aliases || []), ...(incoming.aliases || []),
    ...(incoming.name.toLowerCase() === existing.name.toLowerCase() ? [] : [incoming.name])])).slice(0, 10),
});

// Both explicit input saves and generated passwords belong to the same scoped website record.
export function saveWebsiteFields(vault: PasswordVault, expected: string, scope: string | undefined, incoming: VaultField[], confirmUpdate = false, loginURL?: string) {
  // Labels may be long, but credential values must never be truncated.
  if (incoming.some((field) => field.value.length > 4096))
    throw new Error('This input is too long to save. Use up to 4,096 characters.');
  incoming = incoming.map((field) => ({ ...field, name: field.name.slice(0, 120), aliases: field.aliases?.slice(0, 10).map((alias) => alias.slice(0, 120)) }));
  const url = new URL(expected);
  const unique: VaultField[] = [];
  for (const entry of incoming) {
    const field = { ...entry, secret: isProtectedField(entry) };
    const index = unique.findIndex(current => sameField(current, field));
    if (index < 0) unique.push(field);
    else {
      if (unique[index].value !== field.value || unique[index].secret !== field.secret)
        throw new Error('Different values match the same saved field. Save one field at a time.');
      unique[index] = mergeField(unique[index], field);
    }
  }
  incoming = unique;
  const account = incoming.find(accountField)?.value;
  const websiteRecords = vault.matching(expected, false, scope).filter((record) => record.origin === url.origin && (record.kind === 'knowledge' || record.kind === 'login'));
  const identities = (id: string) => {
    const record = vault.forFill(id, expected, false, scope);
    return Array.from(new Set([...(record.kind === 'login' ? [record.username] : []),
      ...record.fields.filter(field => accountField(field) && !isProtectedField(field)).map(field => field.value)].filter(Boolean)));
  };
  const candidates = account
    ? websiteRecords.filter(record => identities(record.id).includes(account))
    : websiteRecords;
  const exact = candidates.filter(record => {
    const saved = vault.forFill(record.id, expected, false, scope);
    return incoming.every(field => saved.fields.some(current => sameField(current, field) &&
      current.value === field.value && isProtectedField(current) === field.secret));
  });
  const existing = exact[0] || (candidates.length === 1 ? candidates[0] :
    websiteRecords.find(record => !identities(record.id).length));
  if (candidates.length > 1 && !exact.length && !existing) {
    if (!account && incoming.length === 1 && fieldType(incoming[0]) === 'current-password' && isProtectedField(incoming[0])) {
      const accounts = Array.from(new Set(candidates.flatMap(record => identities(record.id))));
      if (accounts.length) return { saved: false, needsAccount: true, accounts };
    }
    throw new Error('Choose an account before saving website data.');
  }
  const title = existing?.title && !existing.title.endsWith(' · Saved inputs') ? existing.title :
    account && websiteRecords.some(record => identities(record.id).length && !identities(record.id).includes(account))
      ? `${url.hostname} · ${account}` : url.hostname;
  const saved = existing ? vault.forFill(existing.id, expected, false, scope) : undefined;
  const fields = [...(saved?.fields || [])];
  if (saved?.kind === 'login') {
    if (!fields.some((field) => /^(username|email)$/i.test(field.name))) fields.push({ name: 'Username', value: saved.username, secret: false });
    if (!fields.some((field) => /^password$/i.test(field.name))) fields.push({ name: 'Password', value: saved.password, secret: true });
  }
  const changedFields: string[] = [];
  const addedFields: string[] = [];
  for (const field of incoming) {
    const index = fields.findIndex(current => sameField(current, field));
    if (index >= 0) {
      if (fields[index].value !== field.value || isProtectedField(fields[index]) !== field.secret)
        changedFields.push(fields[index].name);
      fields[index] = mergeField(fields[index], field);
      // Only consolidate equivalent copies of this field in the selected record.
      // Different values and unrelated fields stay intact.
      for (let i = fields.length - 1; i > index; i--) {
        if (sameField(fields[index], fields[i]) && fields[i].value === fields[index].value &&
          isProtectedField(fields[i]) === isProtectedField(fields[index])) {
          fields[index] = mergeField(fields[index], fields[i]); fields.splice(i, 1);
        }
      }
    } else { fields.push(field); addedFields.push(field.name); }
  }
  const needsUpdate = changedFields.length > 0;
  if (needsUpdate && !confirmUpdate) return { needsUpdate: true, saved: false, changedFields, addedFields, recordTitle: title, account: account || identities(existing!.id)[0] || '' };
  const nextLoginURL = loginURL ? preferredLoginURL(loginURL, url.origin) : saved?.loginURL;
  if (saved && !needsUpdate && JSON.stringify(fields) === JSON.stringify(saved.fields) &&
    nextLoginURL === saved.loginURL) return { saved: true, updated: false, unchanged: true };
  vault.save({ ...(saved || { id: '', username: '', password: '', kind: 'knowledge' as const }), title: title.slice(0, 120), origin: url.origin, loginURL: nextLoginURL, fields, ...(saved?.kind === 'login' ? { username: account || saved.username, password: fields.find((field) => /^password$/i.test(field.name))?.value || saved.password } : {}), allowAI: saved?.allowAI ?? true }, scope);
  return { saved: true, updated: needsUpdate };
}
