import { createHmac } from 'crypto';
import { isProtectedField } from '../../browser/passwordManager';
import type { VaultItem } from '../../browser/passwordManager';

/** Keyed identity prevents cached metadata from exposing guessable password hashes. */
export function autofillIdentity(
  item: VaultItem,
  key: Buffer,
): string | undefined {
  const fields = item.fields
    .filter((field) => field.value)
    .map((field) => [
      field.name,
      field.value,
      isProtectedField(field),
      [...new Set(field.aliases || [])].sort(),
    ])
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if (!fields.length && !item.username && !item.password) return undefined;
  return createHmac('sha256', key)
    .update(
      JSON.stringify([
        'autofill-v1',
        item.kind,
        item.origin || '',
        item.username || '',
        item.password || '',
        fields,
      ]),
    )
    .digest('hex');
}
