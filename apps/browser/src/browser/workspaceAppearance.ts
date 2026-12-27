import { validateHookAppearance, validateHookDecoration, type HookAppearance, type HookDecoration } from './hookVisuals';

export interface WorkspaceVisuals { appearances: HookAppearance[]; decorations: HookDecoration[] }
export interface WorkspaceVisualHook {
  id: string;
  name: string;
  source: string;
  enabled: boolean;
  visuals: WorkspaceVisuals;
}
export interface WorkspaceAppearance {
  version: 1;
  appearances: HookAppearance[];
  hooks: WorkspaceVisualHook[];
  allowPageOverrides: boolean;
  // Custom backgrounds stay on the existing panels target.
  panelMode?: 'default' | 'match';
}
export const emptyWorkspaceAppearance = (): WorkspaceAppearance => ({ version: 1, appearances: [], hooks: [], allowPageOverrides: false });
const ownKeys = (value: unknown, allowed: string[]): value is Record<string, any> =>
  !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key => allowed.includes(key));
export function validateWorkspaceVisuals(value: unknown): WorkspaceVisuals {
  if (!ownKeys(value, ['appearances', 'decorations']) || !Array.isArray(value.appearances) || !Array.isArray(value.decorations) ||
      value.appearances.length > 16 || value.decorations.length > 4) throw new Error('Invalid workspace visuals.');
  const result = { appearances: value.appearances.map(validateHookAppearance), decorations: value.decorations.map(validateHookDecoration) };
  if (result.decorations.filter(item => item.renderer === 'webgl').length > 1 ||
      result.decorations.filter(item => item.surface || item.overlay || item.effect).length > 1)
    throw new Error('Use at most one WebGL scene and one space overlay.');
  if (JSON.stringify(result).length > 2 * 1024 * 1024) throw new Error('Workspace visuals exceed 2 MiB.');
  return JSON.parse(JSON.stringify(result));
}
export function validateWorkspaceAppearance(value: unknown): WorkspaceAppearance {
  if (!ownKeys(value, ['version', 'appearances', 'hooks', 'allowPageOverrides', 'panelMode']) || value.version !== 1 ||
      !Array.isArray(value.appearances) || !Array.isArray(value.hooks) || value.hooks.length > 4 ||
      (value.panelMode !== undefined && value.panelMode !== 'default' && value.panelMode !== 'match') ||
      typeof value.allowPageOverrides !== 'boolean') throw new Error('Invalid workspace appearance.');
  const hooks = value.hooks.map((hook: unknown) => {
    if (!ownKeys(hook, ['id', 'name', 'source', 'enabled', 'visuals']) || typeof hook.id !== 'string' || !/^[a-z0-9-]{1,80}$/.test(hook.id) ||
        typeof hook.name !== 'string' || !hook.name.trim() || hook.name.length > 80 || typeof hook.enabled !== 'boolean' ||
        typeof hook.source !== 'string' || hook.source.length > 200000) throw new Error('Invalid workspace hook.');
    return { id: hook.id, name: hook.name, source: hook.source, enabled: hook.enabled, visuals: validateWorkspaceVisuals(hook.visuals) };
  });
  if (new Set(hooks.map((hook: WorkspaceVisualHook) => hook.id)).size !== hooks.length) throw new Error('Duplicate workspace hook.');
  const base = validateWorkspaceVisuals({ appearances: value.appearances, decorations: [] });
  validateWorkspaceVisuals({ appearances: base.appearances, decorations: hooks.filter((hook: WorkspaceVisualHook) => hook.enabled).flatMap((hook: WorkspaceVisualHook) => hook.visuals.decorations) });
  const result: WorkspaceAppearance = { version: 1, appearances: base.appearances, hooks, allowPageOverrides: value.allowPageOverrides };
  if (value.panelMode) result.panelMode = value.panelMode;
  if (JSON.stringify(result).length > 3 * 1024 * 1024) throw new Error('Workspace appearance exceeds 3 MiB.');
  return result;
}
export function safeWorkspaceAppearance(value: unknown): WorkspaceAppearance | undefined {
  if (value === undefined) return undefined;
  try { return validateWorkspaceAppearance(value); } catch { return undefined; }
}
export type PanelMode = 'default' | 'match' | 'custom';

export function panelModeFor(value?: WorkspaceAppearance): PanelMode {
  if (value?.panelMode) return value.panelMode;
  if (value?.appearances.some(item => item.target === 'panels' && item.background)) return 'custom';
  return value?.appearances.some(item => item.target === 'frame' && item.background) ? 'match' : 'default';
}

// Resolve at paint time. Never serialize a second copy of a frame image.
export function matchedPanel(value: WorkspaceAppearance | undefined, frame: string): HookAppearance | undefined {
  if (panelModeFor(value) !== 'match') return undefined;
  const background = value?.appearances.find(item => item.target === 'frame')?.background;
  return { target: 'panels', background: background || { color: frame } };
}

export function withPanelMode(value: WorkspaceAppearance, mode: PanelMode, color = '#252525'): WorkspaceAppearance {
  const next = { ...value };
  delete next.panelMode;
  const panel = value.appearances.find(item => item.target === 'panels');
  next.appearances = value.appearances.filter(item => item.target !== 'panels');
  const style: HookAppearance = { ...panel, target: 'panels' };
  delete style.background;
  if (mode === 'custom') style.background = { color };
  else next.panelMode = mode;
  if (Object.keys(style).length > 1) next.appearances.push(style);
  return next;
}

export function resolveWorkspaceAppearance(browser?: WorkspaceAppearance, space?: WorkspaceAppearance): WorkspaceAppearance | undefined {
  if (!browser && !space) return undefined;
  const targets = new Map<string, HookAppearance>();
  for (const value of [...(browser?.appearances || []), ...(space?.appearances || [])]) {
    const key = JSON.stringify(value.target), previous = targets.get(key);
    targets.set(key, { ...previous, ...value, background: value.background ?? previous?.background });
  }
  // An explicit Space choice takes precedence over the browser's panel color.
  const local = space?.panelMode || space?.appearances.some(item =>
    (item.target === 'frame' || item.target === 'panels') && item.background);
  const choice = local ? space : browser;
  const panel = targets.get('"panels"');
  if (panel && panelModeFor(choice) !== 'custom') {
    delete panel.background;
    if (Object.keys(panel).length === 1) targets.delete('"panels"');
  }
  // Static-only space themes retain browser animations. Local hooks replace them.
  return { version: 1, ...(choice?.panelMode ? { panelMode: choice.panelMode } : {}), appearances: [...targets.values()], hooks: space?.hooks.length ? space.hooks : browser?.hooks || [],
    allowPageOverrides: space?.allowPageOverrides ?? browser?.allowPageOverrides ?? false };
}
export const workspaceThemePresets = [
  { id: 'default', name: 'Default', colors: [] },
  { id: 'aurora', name: 'Aurora', colors: ['#254b48', '#314965', '#57445b'] },
  { id: 'dusk', name: 'Dusk', colors: ['#433b56', '#674a56'] },
  { id: 'forest', name: 'Forest', colors: ['#203f36', '#365951'] },
  { id: 'sand', name: 'Sand', colors: ['#625545', '#82715e'] },
  { id: 'lagoon', name: 'Lagoon', colors: ['#103c55', '#087b82', '#4ca99b'] },
  { id: 'blue-hour', name: 'Blue hour', colors: ['#182a60', '#395ba5', '#7383bd'] },
  { id: 'iris', name: 'Iris', colors: ['#352965', '#704ca1', '#ad78bc'] },
  { id: 'orchid', name: 'Orchid', colors: ['#572453', '#9a3f82', '#d67897'] },
  { id: 'ember', name: 'Ember', colors: ['#521b38', '#a43540', '#dc7342'] },
  { id: 'apricot', name: 'Apricot', colors: ['#9c4647', '#d27b57', '#e8b879'] },
  { id: 'honey', name: 'Honey', colors: ['#664320', '#b38734', '#dcc16f'] },
  { id: 'olive', name: 'Olive grove', colors: ['#263d2e', '#647d3c', '#a8ac64'] },
  { id: 'sea-glass', name: 'Sea glass', colors: ['#226b64', '#60aaa0', '#abd0bd'] },
  { id: 'twilight', name: 'Twilight', colors: ['#213254', '#705786', '#db897e'] },
  { id: 'graphite', name: 'Graphite', colors: ['#191c24', '#39404d', '#626b79'] },
];
export const solidColors = [
  { name: 'Ink', color: '#191c24' },
  { name: 'Slate', color: '#465569' },
  { name: 'Midnight', color: '#21345c' },
  { name: 'Cobalt', color: '#386ac0' },
  { name: 'Violet', color: '#704ca1' },
  { name: 'Mulberry', color: '#803967' },
  { name: 'Rose', color: '#c7657b' },
  { name: 'Clay', color: '#b45640' },
  { name: 'Amber', color: '#cc9034' },
  { name: 'Moss', color: '#73864a' },
  { name: 'Pine', color: '#284e42' },
  { name: 'Teal', color: '#167770' },
  { name: 'Mist', color: '#aacccc' },
  { name: 'Linen', color: '#eee1c9' },
];
export function solidBackground(value?: WorkspaceAppearance) {
  const frame = value?.appearances.find(item => item.target === 'frame')?.background;
  return !frame?.image && !frame?.gradient ? frame?.color?.slice(0, 7) : undefined;
}
export function backgroundLabel(value?: WorkspaceAppearance, inherited = true) {
  const solid = solidBackground(value);
  if (solid) return solidColors.find(item => item.color === solid)?.name || solid.toUpperCase();
  const preset = selectedBackground(value);
  if (preset?.id === 'default' && inherited) return 'Use browser theme';
  return preset?.name || 'Custom';
}

export function selectedBackground(value?: WorkspaceAppearance) {
  const background = value?.appearances.find(item => item.target === 'frame')?.background;
  if (!background) return workspaceThemePresets[0];
  const gradient = background.gradient;
  if (background.image || !gradient || gradient.angle !== 135) return undefined;
  return workspaceThemePresets.find(({colors}) =>
    colors.length === gradient.colors.length && colors.every((color,i) => color === gradient.colors[i]));
}

export function gradientPreset(id?: string) {
  return id ? workspaceThemePresets.find(item => item.id === id && item.colors.length) : undefined;
}

export function randomSpaceBackground(previous?: WorkspaceAppearance) {
  const last = selectedBackground(previous);
  const choices = workspaceThemePresets.filter(preset => preset.colors.length && preset !== last);
  return workspaceThemePreset(choices[Math.floor(Math.random() * choices.length)].id);
}

export function workspaceThemePreset(id: string): WorkspaceAppearance {
  const preset = workspaceThemePresets.find(item => item.id === id);
  const result = emptyWorkspaceAppearance();
  if (preset?.colors.length) result.appearances = [{ target: 'frame', background: { gradient: { angle: 135, colors: [...preset.colors] } } }];
  return result;
}
