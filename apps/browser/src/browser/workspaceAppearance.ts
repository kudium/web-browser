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
  if (!ownKeys(value, ['version', 'appearances', 'hooks', 'allowPageOverrides']) || value.version !== 1 ||
      !Array.isArray(value.appearances) || !Array.isArray(value.hooks) || value.hooks.length > 4 ||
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
  const result = { version: 1 as const, appearances: base.appearances, hooks, allowPageOverrides: value.allowPageOverrides };
  if (JSON.stringify(result).length > 3 * 1024 * 1024) throw new Error('Workspace appearance exceeds 3 MiB.');
  return result;
}
export function safeWorkspaceAppearance(value: unknown): WorkspaceAppearance | undefined {
  if (value === undefined) return undefined;
  try { return validateWorkspaceAppearance(value); } catch { return undefined; }
}
export function resolveWorkspaceAppearance(browser?: WorkspaceAppearance, space?: WorkspaceAppearance): WorkspaceAppearance | undefined {
  if (!browser && !space) return undefined;
  const targets = new Map<string, HookAppearance>();
  for (const value of [...(browser?.appearances || []), ...(space?.appearances || [])]) {
    const key = JSON.stringify(value.target), previous = targets.get(key);
    targets.set(key, { ...previous, ...value, background: value.background ? { ...previous?.background, ...value.background } : previous?.background });
  }
  // Static-only space themes retain browser animations. Local hooks replace them.
  return { version: 1, appearances: [...targets.values()], hooks: space?.hooks.length ? space.hooks : browser?.hooks || [],
    allowPageOverrides: space?.allowPageOverrides ?? browser?.allowPageOverrides ?? false };
}
export const workspaceThemePresets = [
  { id: 'default', name: 'Default', colors: [] },
  { id: 'aurora', name: 'Aurora', colors: ['#254b48', '#314965', '#57445b'] },
  { id: 'dusk', name: 'Dusk', colors: ['#433b56', '#674a56'] },
  { id: 'forest', name: 'Forest', colors: ['#203f36', '#365951'] },
  { id: 'sand', name: 'Sand', colors: ['#625545', '#82715e'] },
];
export function workspaceThemePreset(id: string): WorkspaceAppearance {
  const preset = workspaceThemePresets.find(item => item.id === id);
  const result = emptyWorkspaceAppearance();
  if (preset?.colors.length) result.appearances = [{ target: 'frame', background: { gradient: { angle: 135, colors: preset.colors } } }];
  return result;
}
