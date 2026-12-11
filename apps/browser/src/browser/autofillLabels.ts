import { personalDataMatching } from './personalDataMatching';

const normalize = (name: string) => name.trim().toLowerCase().replace(/[-_]+/g, ' ');
const labels = new Map(personalDataMatching.types.flatMap(type =>
  [type.value, ...type.names].map(name => [normalize(name), type.label] as const),
));

/** Field names only, never field values or passwords. */
export function autofillLabels(names: unknown, kind: string) {
  const fields = Array.isArray(names) ? Array.from(new Set(names
    .filter((name): name is string => typeof name === 'string' && !!name.trim())
    .slice(0, 50)
    .map(name => labels.get(normalize(name)) || name.trim().slice(0, 80))
  )) : [];
  if (fields.length) return `${fields.slice(0, 3).join(' · ')}${fields.length > 3 ? ` +${fields.length - 3}` : ''}`;
  return kind === 'login' ? 'Login data' : kind === 'profile' ? 'Profile data' : kind === 'payment' ? 'Payment data' : 'Saved information';
}
