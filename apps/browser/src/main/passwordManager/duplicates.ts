import type { VaultField, VaultItem } from '../../browser/passwordManager';
import { isProtectedField } from '../../browser/passwordManager';
import { personalDataMatching } from '../../browser/personalDataMatching';

const fieldKey = (field: VaultField) => {
  const named = personalDataMatching.aliases(field.name)[0];
  const aliases = [...new Set((field.aliases || []).flatMap(alias => personalDataMatching.aliases(alias)))];
  return named || (aliases.length === 1 ? aliases[0] : field.name.trim().toLowerCase());
};
const repeatedValue = (left: VaultField, right: VaultField) => left.value === right.value &&
  isProtectedField(left) === isProtectedField(right) && (fieldKey(left) === fieldKey(right) ||
    (['email', 'username'].includes(fieldKey(left)) && ['email', 'username'].includes(fieldKey(right))));
const account = (item: VaultItem) => item.username || item.fields.find(field =>
  !isProtectedField(field) && ['email', 'username'].includes(fieldKey(field)))?.value;
const fieldsOf = (item: VaultItem) => {
  const fields = [...item.fields];
  if (item.kind === 'login') {
    if (item.username && !fields.some(field => ['email', 'username'].includes(fieldKey(field))))
      fields.push({ name: 'Username', value: item.username, secret: false });
    if (item.password && !fields.some(field => isProtectedField(field) && fieldKey(field) === 'current-password'))
      fields.push({ name: 'Password', value: item.password, secret: true });
  }
  return fields;
};
export interface DuplicatePair { left: string; right: string; conflicts: string[]; additions: number; fieldsOnly?: boolean }

/** Called only on explicit review. Values and comparison keys never leave the vault. */
export function duplicatePairs(items: VaultItem[]): DuplicatePair[] {
  const buckets = new Map<string, VaultItem[]>();
  for (const item of items) {
    if (item.kind === 'note' || item.kind === 'payment' || item.document) continue;
    const identity = account(item);
    const signature = fieldsOf(item).map(field => [fieldKey(field), field.value, isProtectedField(field)])
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    if (!identity && !signature.length) continue;
    const key = item.origin && identity ? JSON.stringify([item.origin, identity]) :
      JSON.stringify([item.kind, item.origin, signature]);
    const bucket = buckets.get(key) || []; bucket.push(item); buckets.set(key, bucket);
  }
  const repeated = items.filter(item => item.kind !== 'note' && item.kind !== 'payment' && !item.document &&
    item.fields.some((field, index) => item.fields.slice(0, index).some(current =>
      repeatedValue(current, field))))
    .map(item => ({ left: item.id, right: item.id, conflicts: [], additions: 0, fieldsOnly: true }));
  return [...repeated, ...[...buckets.values()].flatMap(bucket => bucket.slice(1).map(right => {
    const left = bucket[0], fields = fieldsOf(left), other = fieldsOf(right);
    const conflicts = other.filter(field => fields.some(current => fieldKey(current) === fieldKey(field) &&
      (current.value !== field.value || isProtectedField(current) !== isProtectedField(field)))).map(field => field.name);
    if (left.loginURL && right.loginURL && left.loginURL !== right.loginURL) conflicts.push('Sign-in page');
    return { left: left.id, right: right.id, conflicts: [...new Set(conflicts)],
      additions: other.filter(field => !fields.some(current => fieldKey(current) === fieldKey(field))).length };
  }))];
}

/** The human chooses the retained record. Its conflicting values always win. */
export function mergeDuplicateRecords(keep: VaultItem, remove: VaultItem): VaultItem {
  const fields: VaultField[] = [];
  for (const field of fieldsOf(keep)) {
    const duplicate = fields.find(current => repeatedValue(current, field));
    if (duplicate) duplicate.aliases = [...new Set([...(duplicate.aliases || []), field.name, ...(field.aliases || [])])].slice(0, 10);
    else fields.push({ ...field, aliases: [...(field.aliases || [])] });
  }
  for (const field of fieldsOf(remove)) {
    const index = fields.findIndex(current => fieldKey(current) === fieldKey(field) ||
      (['email', 'username'].includes(fieldKey(current)) && ['email', 'username'].includes(fieldKey(field)) && current.value === field.value));
    if (index < 0) fields.push({ ...field, aliases: [...(field.aliases || [])] });
    else fields[index] = { ...fields[index], secret: isProtectedField(fields[index]) || isProtectedField(field),
      aliases: [...new Set([...(fields[index].aliases || []), field.name, ...(field.aliases || [])])].slice(0, 10) };
  }
  const notes = [keep.notes, remove.notes].filter((value, index, all): value is string => !!value && all.indexOf(value) === index).join('\n\n');
  if (fields.length > 30 || notes.length > 100000) throw new Error('Combined data is too large. Keep both records and edit them separately.');
  return { ...keep, fields, notes, allowAI: keep.allowAI && remove.allowAI,
    sensitive: keep.sensitive || remove.sensitive, loginURL: keep.loginURL || remove.loginURL };
}

export function duplicateReviewOptions(left: VaultItem, right: VaultItem, pair: DuplicatePair) {
  if (pair.fieldsOnly) return {
    type: 'question' as const, message: 'Review repeated saved fields',
    detail: `${left.title} contains repeated fields with identical values. Remove the repeated copies and keep their field aliases? Different values will be preserved.`,
    buttons: ['Finish review', 'Remove repeated fields', 'Keep current fields'], defaultId: 2, cancelId: 0,
    scopeLabel: 'Action', confirmLabel: 'Apply choice',
    scope: [
      { label: 'Keep current fields', response: 2, detail: 'Leave all saved fields unchanged.' },
      { label: 'Remove repeated fields', response: 1, detail: 'Keep one copy of identical values and preserve their aliases.' },
    ],
  };
  return {
    type: 'question' as const, message: 'Review duplicate saved data',
    detail: `1. ${left.title}\n2. ${right.title}\n${left.origin || 'No website'}\n` +
      (account(left) ? `Account: ${account(left)}\n` : '') +
      (pair.conflicts.length ? `Different fields: ${pair.conflicts.join(', ')}.\n` : 'Matching values.\n') +
      `Choose how to keep these records.`,
    buttons: ['Finish review', 'Keep first', 'Keep second', 'Keep both'], defaultId: 3, cancelId: 0,
    scopeLabel: 'Action', confirmLabel: 'Apply choice',
    scope: [
      { label: 'Keep both records', response: 3, detail: 'Leave both saved records unchanged.' },
      { label: 'Keep first record', response: 1, detail: 'Keep the first record’s conflicting values, combine additional fields and notes, and remove the second record.' },
      { label: 'Keep second record', response: 2, detail: 'Keep the second record’s conflicting values, combine additional fields and notes, and remove the first record.' },
    ],
  };
}
