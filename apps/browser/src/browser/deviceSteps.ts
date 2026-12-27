/** One step of device_run. Controls are named, never addressed by raw points. */
export type DeviceStep =
  | {
      action: 'tap' | 'long_press' | 'find' | 'wait';
      label: string;
      role?: string;
      index?: number;
      direction?: 'up' | 'down';
    }
  | {
      action: 'type';
      label: string;
      role?: string;
      index?: number;
      text: string;
    }
  | { action: 'scroll'; direction: 'up' | 'down' }
  | { action: 'open'; app: string }
  | { action: 'back' | 'home' };

const fields: Record<DeviceStep['action'], [string[], string[]]> = {
  tap: [['label'], ['role', 'index']],
  long_press: [['label'], ['role', 'index']],
  find: [['label'], ['role', 'index', 'direction']],
  wait: [['label'], ['role', 'index']],
  type: [
    ['label', 'text'],
    ['role', 'index'],
  ],
  scroll: [['direction'], []],
  open: [['app'], []],
  back: [[], []],
  home: [[], []],
};
export const deviceTextLimit = 1024;
export const deviceStepLimit = 12;
export const deviceStepsSchema = {
  type: 'array',
  minItems: 1,
  maxItems: deviceStepLimit,
  description:
    'Ordered steps. tap, long_press, wait and type use the visible label. find scrolls until the label appears. Add role or a 1-based index when labels repeat.',
  items: {
    type: 'object',
    additionalProperties: false,
    required: ['action'],
    properties: {
      action: { type: 'string', enum: Object.keys(fields) },
      label: { type: 'string', maxLength: 200 },
      role: { type: 'string', maxLength: 60 },
      index: { type: 'integer', minimum: 1, maximum: 80 },
      text: { type: 'string', maxLength: deviceTextLimit },
      direction: { type: 'string', enum: ['up', 'down'] },
      app: { type: 'string', maxLength: 150 },
    },
  },
};

export function deviceSteps(value: unknown): DeviceStep[] {
  if (!Array.isArray(value) || !value.length || value.length > deviceStepLimit)
    throw Error(`deviceSteps must contain 1 to ${deviceStepLimit} steps.`);
  return value.map((step: unknown, i) => {
    const fail = (why: string) => Error(`Step ${i + 1}: ${why}`);
    if (!step || typeof step !== 'object' || Array.isArray(step))
      throw fail('must be an object.');
    const item = step as Record<string, unknown>;
    const { action } = item;
    if (typeof action !== 'string' || !Object.hasOwn(fields, action))
      throw fail('choose ' + Object.keys(fields).join(', ') + '.');
    const [required, optional] = fields[action as DeviceStep['action']];
    for (const key of required)
      if (item[key] === undefined) throw fail(`${action} needs ${key}.`);
    for (const [key, data] of Object.entries(item)) {
      if (key === 'action') continue;
      if (!required.includes(key) && !optional.includes(key))
        throw fail(`${action} does not use ${key}.`);
      if (key === 'direction') {
        if (data !== 'up' && data !== 'down')
          throw fail('direction must be up or down.');
      } else if (key === 'index') {
        if (!Number.isInteger(data) || Number(data) < 1 || Number(data) > 80)
          throw fail('index must be from 1 to 80.');
      } else if (
        typeof data !== 'string' ||
        !data.trim() ||
        data.length >
          deviceStepsSchema.items.properties[
            key as 'label' | 'role' | 'text' | 'app'
          ].maxLength
      )
        throw fail(`${key} is invalid.`);
    }
    return item as DeviceStep;
  });
}

type Named = { label: string; role: string; disabled?: boolean; editable?: boolean };
const interactive =
  /button|link|cell|field|switch|tab|check|radio|slider|menu|key|edittext|input/i;
/** Prefer an exact label on something people can press. Never guess. */
export function matchControl<T extends Named>(
  controls: T[],
  { label, role, index }: { label: string; role?: string; index?: number },
): T | undefined {
  const clean = (text: string) =>
    text.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
  const wanted = clean(label);
  const pool = controls.filter(
    (c) => !role || clean(c.role).includes(clean(role)),
  );
  let found = pool.filter((c) => clean(c.label) === wanted);
  if (!found.length)
    found = pool.filter((c) => clean(c.label).includes(wanted));
  if (index !== undefined) return found[index - 1];
  if (found.length > 1) {
    const usable = found.filter((c) => c.editable || interactive.test(c.role));
    if (usable.length) found = usable;
  }
  if (found.length > 1)
    throw Error(
      `“${label}” matches ${found.length} controls: ` +
        found
          .slice(0, 6)
          .map((c, i) => `${i + 1}. ${c.role} ${c.label}`)
          .join('; ') +
        '. Add role or index.',
    );
  return found[0];
}
