export const groupDigits = [2, 3, 4, 5, 6, 7, 8, 9] as const;
// Shift avoids existing Option shortcuts. Reserve P (Devices), Q (macOS logout) and T (Quick Tab).
export const groupLetters = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'R', 'S', 'U', 'V', 'W', 'X', 'Y', 'Z',
] as const;
export const groupSlots = [...groupDigits, ...groupLetters] as const;
export type GroupSlot = (typeof groupSlots)[number];
export const groupSlotAction = (slot: GroupSlot) => `group-slot-${slot}` as const;
const groupShortcuts = [
  { id: 'previous-group', title: 'Previous group', keys: ['Mod+Alt+ArrowUp'] },
  { id: 'next-group', title: 'Next group', keys: ['Mod+Alt+ArrowDown'] },
  { id: 'show-favorites', title: 'Show Favorites', keys: ['Mod+Alt+Digit0'] },
  { id: 'show-unread', title: 'Show Unread', keys: ['Alt+KeyU'] },
  { id: 'show-quick-tabs', title: 'Show Quick Tabs', keys: ['Mod+Alt+Digit1'] },
  ...groupSlots.map(slot => ({
    id: groupSlotAction(slot), title: `Go to group ${slot}`,
    keys: [typeof slot === 'number' ? `Mod+Alt+Digit${slot}` : `Mod+Alt+Shift+Key${slot}`],
  })),
] as const;
export type GroupShortcut = (typeof groupShortcuts)[number]['id'];
const groupActions = new Set<string>(groupShortcuts.map(action => action.id));
export const isGroupShortcut = (action: string): action is GroupShortcut => groupActions.has(action);

/** Application-scoped physical key bindings; Mod means Command on macOS. */
export const shortcutActions = [
  { id: 'new-window', title: 'New browser window', keys: ['Mod+KeyN'] },
  { id: 'quick-tab', title: 'New quick tab', keys: ['Mod+Alt+Shift+KeyT'] },
  { id: 'extensions', title: 'Open extensions menu', keys: ['Mod+Alt+KeyX'] },
  { id: 'browser-options', title: 'Open browser options', keys: ['Mod+Alt+KeyO'] },
  { id: 'reload-options', title: 'Open reload options', keys: ['Mod+Alt+KeyR'] },
  { id: 'devices-panel', title: 'Open Devices panel', keys: ['Mod+Alt+Shift+KeyP'] },
  { id: 'panels-sidebar', title: 'Toggle sidebar panels', keys: ['Mod+Alt+KeyP'] },
  { id: 'developer-sidebar', title: 'Toggle Developer sidebar', keys: ['Mod+Alt+KeyD'] },
  { id: 'activity-sidebar', title: 'Toggle Activity sidebar', keys: ['Mod+Alt+KeyA'] },
  { id: 'email-sidebar', title: 'Toggle Email sidebar', keys: ['Mod+Alt+KeyE'] },
  { id: 'notes-sidebar', title: 'Toggle Notes sidebar', keys: ['Mod+Alt+KeyN'] },
  { id: 'today-todos', title: 'Open Today todos', keys: ['Mod+Alt+KeyT'] },
  { id: 'tasks-sidebar', title: 'Toggle Browser tasks', keys: ['Mod+Alt+KeyK'] },
  { id: 'site-settings', title: 'Open site settings', keys: ['Mod+Alt+KeyS'] },
  { id: 'copy-link-menu', title: 'Open copy link menu', keys: ['Mod+Alt+KeyL'] },
  { id: 'translation-options', title: 'Open page translation', keys: ['Mod+Alt+KeyU'] },
  { id: 'picture-in-picture', title: 'Toggle picture in picture', keys: ['Mod+Alt+KeyV'] },
  { id: 'address-extensions', title: 'Toggle address bar extensions', keys: ['Mod+Alt+KeyB'] },
  { id: 'switch-group', title: 'Open group picker', keys: ['Mod+Alt+KeyG'] },
  ...groupShortcuts,
  { id: 'space-search', title: 'Search tabs and groups in the current space', keys: ['Mod+Alt+KeyF'] },
  { id: 'history', title: 'Browsing history', keys: ['Mod+KeyY'] },
  {
    id: 'downloads',
    title: 'Download history',
    keys: ['Mod+KeyJ', 'Mod+Shift+KeyJ'],
  },
  {
    id: 'command',
    title: 'Address bar / new tab',
    keys: ['Mod+KeyL', 'Mod+KeyT'],
  },
  {
    id: 'back',
    title: 'Go back',
    keys: ['Mod+BracketLeft', 'Mod+Shift+BracketLeft'],
  },
  {
    id: 'forward',
    title: 'Go forward',
    keys: ['Mod+BracketRight', 'Mod+Shift+BracketRight'],
  },
  { id: 'reload', title: 'Reload page', keys: ['Mod+KeyR'] },
  {
    id: 'reload-ignore-cache',
    title: 'Refresh (Ignore Cache)',
    keys: ['Mod+Shift+KeyR'],
  },
  { id: 'page-devtools', title: 'Inspect page with Developer Tools', keys: ['Mod+Alt+KeyI', 'Mod+Shift+KeyI'] },
  { id: 'print', title: 'Print page', keys: ['Mod+KeyP'] },
  { id: 'copy-clean-link', title: 'Copy clean link', keys: ['Mod+Shift+KeyC'] },
  { id: 'find', title: 'Find in page', keys: ['Mod+KeyF'] },
  {
    id: 'close-tab',
    title: 'Unload main tab or close nested tab',
    keys: ['Mod+KeyW'],
  },
  { id: 'remove-tab', title: 'Remove tab', keys: ['Mod+Shift+KeyW'] },
  { id: 'reopen-tab', title: 'Reopen closed tab', keys: ['Mod+Shift+KeyT'] },
  { id: 'next-tab', title: 'Nav history: next tab', keys: ['Control+Tab'] },
  {
    id: 'previous-tab',
    title: 'Nav history: previous tab',
    keys: ['Control+Shift+Tab'],
  },
  {
    id: 'sidebar',
    title: 'Toggle Space sidebar',
    keys: ['Mod+KeyS', 'Mod+Shift+KeyS'],
  },
  { id: 'ai-sidebar', title: 'Toggle Assistant', keys: ['Mod+KeyI'] },
  { id: 'ai-attention-tab', title: 'Go to the tab where AI needs you', keys: ['Mod+Alt+KeyJ'] },
  { id: 'next-space', title: 'Next space', keys: ['Mod+Alt+Shift+ArrowRight'] },
  {
    id: 'previous-space',
    title: 'Previous space',
    keys: ['Mod+Alt+Shift+ArrowLeft'],
  },
  { id: 'preferences', title: 'Open preferences', keys: ['Mod+Comma'] },
  { id: 'zoom-in', title: 'Zoom in', keys: ['Mod+Equal', 'Mod+Shift+Equal'] },
  { id: 'zoom-out', title: 'Zoom out', keys: ['Mod+Minus'] },
  { id: 'zoom-reset', title: 'Reset zoom', keys: ['Mod+Digit0'] },
] as const;
export type ShortcutAction = (typeof shortcutActions)[number]['id'];
export type ShortcutBindings = Record<ShortcutAction, string[]>;
export const defaultShortcuts = Object.fromEntries(
  shortcutActions.map((action) => [action.id, [...action.keys]])
) as ShortcutBindings;
// Older exported snapshots predate these actions. Existing keys remain required.
const addedActions = new Set<ShortcutAction>([
  ...groupShortcuts.map(action => action.id),
  'ai-sidebar', 'browser-options', 'reload-options', 'panels-sidebar', 'devices-panel',
  'developer-sidebar', 'activity-sidebar', 'email-sidebar', 'notes-sidebar',
  'today-todos', 'tasks-sidebar',
  'site-settings', 'copy-link-menu', 'translation-options', 'picture-in-picture',
  'address-extensions', 'switch-group',
  'space-search', 'quick-tab', 'ai-attention-tab',
]);
export const capturesShortcutInDOM = (action: ShortcutAction) => addedActions.has(action) || action === 'extensions';
const codes =
  /^(Key[A-Z]|Digit[0-9]|BracketLeft|BracketRight|Comma|Period|Slash|Backslash|Semicolon|Quote|Minus|Equal|Backquote|Tab|ArrowLeft|ArrowRight|ArrowUp|ArrowDown|Home|End|PageUp|PageDown|F(?:[1-9]|1[0-2]))$/;
function canonical(binding: string, mac: boolean) {
  const modifier = mac ? 'Meta' : 'Control';
  return binding
    .split('+')
    .map((part) => (part === 'Mod' ? modifier : part))
    .sort()
    .join('+');
}
export function validateShortcuts(
  value: unknown,
  mac = true
): ShortcutBindings {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Invalid keyboard shortcuts');
  const result = { ...defaultShortcuts, ...value } as ShortcutBindings;
  const used = new Set<string>();
  const reserved = [
    'KeyQ',
    'KeyH',
    'KeyM',
    'KeyC',
    'KeyV',
    'KeyX',
    'KeyA',
    'KeyZ',
  ].flatMap((code) => [`Mod+${code}`, `Mod+Shift+${code}`]);
  if (mac) reserved.push('Mod+Control+KeyF');
  else reserved.push('Alt+F4');
  Object.entries(result).forEach(([id, bindings]) => {
    if (
      !shortcutActions.some((action) => action.id === id) ||
      !Array.isArray(bindings) ||
      bindings.length > 4
    )
      throw new Error('Invalid keyboard shortcuts');
    bindings.forEach((binding) => {
      if (typeof binding !== 'string') throw new Error('Invalid key binding');
      const parts = binding.split('+');
      if (
        !codes.test(parts.at(-1) || '') ||
        parts.length < 2 ||
        !parts
          .slice(0, -1)
          .every((part) =>
            ['Mod', 'Control', 'Meta', 'Alt', 'Shift'].includes(part)
          ) ||
        new Set(parts).size !== parts.length ||
        !parts.some((part) => ['Mod', 'Control', 'Meta', 'Alt'].includes(part))
      )
        throw new Error('Use Command, Control or Alt with a key');
      const key = canonical(binding, mac);
      if (new Set(key.split('+')).size !== parts.length)
        throw new Error('Duplicate modifier keys');
      if (reserved.some((item) => canonical(item, mac) === key) &&
        !(id === 'copy-clean-link' && key === canonical('Mod+Shift+KeyC', mac)))
        throw new Error(
          'This shortcut is reserved for editing or system controls'
        );
      if (used.has(key)) throw new Error('This shortcut is already assigned');
      used.add(key);
    });
  });
  return result;
}

/** Upgrade saved defaults without taking keys assigned to another action. */
export function restoreShortcuts(value: unknown, mac = true): ShortcutBindings {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return validateShortcuts(value, mac);
  const saved = { ...value } as Partial<ShortcutBindings>;
  const assigned = (binding: string) =>
    Object.entries(saved).some(
      ([id, keys]) =>
        id !== 'sidebar' &&
        Array.isArray(keys) &&
        keys.some(
          (key) =>
            typeof key === 'string' &&
            canonical(key, mac) === canonical(binding, mac)
        )
    );
  if (
    JSON.stringify(saved.sidebar) === JSON.stringify(['Mod+Shift+KeyS']) &&
    !assigned('Mod+KeyS')
  )
    saved.sidebar = [...defaultShortcuts.sidebar];
  if (!Object.prototype.hasOwnProperty.call(saved, 'ai-sidebar')) {
    const conflict = Object.values(saved).some(
      (keys) =>
        Array.isArray(keys) &&
        keys.some(
          (key) =>
            typeof key === 'string' &&
            canonical(key, mac) === canonical('Mod+KeyI', mac)
        )
    );
    saved['ai-sidebar'] = conflict ? [] : [...defaultShortcuts['ai-sidebar']];
  }
  // Fill new actions only with keys that have not been explicitly assigned.
  // Preserve empty arrays, including users who deliberately unbound an action.
  const occupied = new Set(Object.values(saved).flatMap((keys) =>
    Array.isArray(keys) ? keys.filter((key): key is string => typeof key === 'string').map(key => canonical(key, mac)) : [],
  ));
  shortcutActions.forEach(action => {
    if (Object.prototype.hasOwnProperty.call(saved, action.id)) return;
    saved[action.id] = defaultShortcuts[action.id].filter(key => !occupied.has(canonical(key, mac)));
    saved[action.id]?.forEach(key => occupied.add(canonical(key, mac)));
  });
  return validateShortcuts(saved, mac);
}
export interface ShortcutInput {
  code?: string;
  key: string;
  meta?: boolean;
  control?: boolean;
  alt?: boolean;
  shift?: boolean;
}
export function bindingFromInput(
  input: ShortcutInput,
  mac: boolean
): string | undefined {
  const aliases: Record<string, string> = {
    '[': 'BracketLeft',
    '{': 'BracketLeft',
    ']': 'BracketRight',
    '}': 'BracketRight',
    ',': 'Comma',
    '+': 'Equal',
    '=': 'Equal',
    '-': 'Minus',
  };
  let code = input.code || aliases[input.key] || input.key;
  if (!input.code && /^[a-z]$/i.test(input.key))
    code = `Key${input.key.toUpperCase()}`;
  if (!input.code && /^\d$/.test(input.key)) code = `Digit${input.key}`;
  if (!codes.test(code)) return undefined;
  const meta = mac ? 'Mod' : 'Meta';
  const control = mac ? 'Control' : 'Mod';
  return [
    input.meta ? meta : '',
    input.control ? control : '',
    input.alt ? 'Alt' : '',
    input.shift ? 'Shift' : '',
    code,
  ]
    .filter(Boolean)
    .join('+');
}
export function matchShortcut(
  input: ShortcutInput,
  bindings: ShortcutBindings,
  mac: boolean
): ShortcutAction | undefined {
  const binding = bindingFromInput(input, mac);
  if (!binding) return undefined;
  return shortcutActions.find((action) =>
    bindings[action.id].some(
      (key) => canonical(key, mac) === canonical(binding, mac)
    )
  )?.id;
}
export function displayBinding(binding: string, mac: boolean) {
  return binding
    .split('+')
    .map(
      (part) =>
        ({
          Mod: mac ? '⌘' : 'Ctrl',
          Meta: '⌘',
          Control: 'Ctrl',
          Alt: mac ? '⌥' : 'Alt',
          Shift: 'Shift',
          BracketLeft: '[',
          BracketRight: ']',
          Comma: ',',
          Equal: '=',
          Minus: '−',
        }[part] || part.replace(/^Key|^Digit/, ''))
    )
    .join(' + ');
}

/** Convert the same saved binding to Electron's native menu syntax. */
export function menuAccelerator(binding?: string): string | undefined {
  if (!binding) return undefined;
  const names: Record<string, string> = {
    Mod: 'CommandOrControl',
    Meta: 'Command',
    Control: 'Control',
    BracketLeft: '[',
    BracketRight: ']',
    Comma: ',',
    Period: '.',
    Slash: '/',
    Backslash: '\\',
    Semicolon: ';',
    Quote: "'",
    Minus: '-',
    Equal: '=',
    Backquote: '`',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
  };
  return binding
    .split('+')
    .map((part) => names[part] || part.replace(/^Key|^Digit/, ''))
    .join('+');
}

/** Versioned portable format; Mod follows the receiving computer's platform. */
export function exportShortcuts(
  bindings: ShortcutBindings,
  mac = true
): string {
  return JSON.stringify(
    {
      format: 'kudiumbrowser-shortcuts',
      version: 1,
      bindings: validateShortcuts(bindings, mac),
    },
    null,
    2
  );
}

export function importShortcuts(source: string, mac = true): ShortcutBindings {
  if (source.length > 65536) throw new Error('Shortcut file is too large');
  let document;
  try {
    document = JSON.parse(source);
  } catch {
    throw new Error('Choose a valid Kudium Browser shortcuts JSON file');
  }
  if (
    !document ||
    document.format !== 'kudiumbrowser-shortcuts' ||
    document.version !== 1 ||
    !document.bindings ||
    typeof document.bindings !== 'object' ||
    Array.isArray(document.bindings)
  )
    throw new Error('Unsupported Kudium Browser shortcut file');
  // Require a full snapshot so a truncated file cannot silently restore defaults.
  if (
    !shortcutActions
      .filter((action) => !addedActions.has(action.id))
      .every((action) =>
        Object.prototype.hasOwnProperty.call(document.bindings, action.id)
      )
  )
    throw new Error('Shortcut file is missing actions');
  return restoreShortcuts(document.bindings, mac);
}
