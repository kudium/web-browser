import type { Space } from './SpaceManager';
import { gradientPreset, workspaceThemePreset, solidBackground, resolveWorkspaceAppearance, safeWorkspaceAppearance, type WorkspaceAppearance } from '../browser/workspaceAppearance';

export const spaceColorValues = {
  iris: '#5aaca8',
  red: '#df6363',
  blue: '#568fe0',
  green: '#4ca87a',
  amber: '#e9b949',
  pink: '#df6ca4',
};
export interface AppTheme {
  appearance?: WorkspaceAppearance;
  spaceId: string;
  primary: string;
  frame: string;
  contrast: string;
}
type ThemeSpace = Pick<
  Space,
  'color' | 'customColor' | 'defaultGradient' | 'frameColor' | 'useWebsiteColors' | 'appearance'
> & { id?: string };
export const validColor = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
export function primaryContrast(color: string) {
  const channels = [1, 3, 5].map((offset) => {
    const value = parseInt(color.slice(offset, offset + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722 >
    0.179
    ? '#102b29'
    : '#ffffff';
}
// Controls and native chrome require one opaque color. Sample the center
// of the gradient without changing the user's saved solid-color choices.
export function spaceGradient(appearance?: WorkspaceAppearance) {
  return appearance?.appearances.find(item => item.target === 'frame')?.background?.gradient;
}
function gradientMidpoint(colors?: string[]) {
  if (!colors?.length) return undefined;
  const middle = (colors.length - 1) / 2;
  const a = colors[Math.floor(middle)].slice(0, 7);
  const b = colors[Math.ceil(middle)].slice(0, 7);
  if (!validColor(a) || !validColor(b)) return undefined;
  if (a === b) return a;
  return '#' + [1, 3, 5].map(i => {
    const channel = (color: string) => parseInt(color.slice(i, i + 2), 16);
    return Math.round((channel(a) + channel(b)) / 2).toString(16).padStart(2, '0');
  }).join('');
}
/** One decision for the active space, website fallback, linked frame and readable controls. */
export function resolveAppTheme(
  space: ThemeSpace,
  websiteColor?: string,
  browserAppearance?: WorkspaceAppearance
): AppTheme {
  const backgroundColor = solidBackground(space.appearance) || gradientMidpoint(spaceGradient(space.appearance)?.colors);
  const website = space.useWebsiteColors && validColor(websiteColor) ? websiteColor : undefined;
  const initial = space.useWebsiteColors && !website && !backgroundColor
    ? gradientPreset(space.defaultGradient) : undefined;
  const primary = website || backgroundColor || gradientMidpoint(initial?.colors) ||
    (validColor(space.customColor) ? space.customColor : spaceColorValues[space.color] || spaceColorValues.iris);
  // A default gradient is temporary. Never replace the saved background, an
  // explicit image or an independently colored frame with the generated layer.
  let appearance = resolveWorkspaceAppearance(browserAppearance, space.appearance);
  if (initial && !validColor(space.frameColor) &&
      !space.appearance?.appearances.some(item => item.target === 'frame' && item.background)) {
    const preset = workspaceThemePreset(initial.id);
    if (!appearance) appearance = preset;
    else {
      const frame = appearance.appearances.find(item => item.target === 'frame');
      if (frame) frame.background = preset.appearances[0].background;
      else appearance.appearances.push(preset.appearances[0]);
    }
  }
  return {
    spaceId: space.id || '',
    primary,
    frame: !backgroundColor && validColor(space.frameColor) ? space.frameColor : primary,
    contrast: primaryContrast(primary),
    ...(appearance ? { appearance } : {}),
  };
}
export function validAppTheme(value: unknown): value is AppTheme {
  if (!value || typeof value !== 'object') return false;
  const theme = value as AppTheme;
  return (
    typeof theme.spaceId === 'string' &&
    theme.spaceId.length <= 200 &&
    validColor(theme.primary) &&
    validColor(theme.frame) &&
    theme.contrast === primaryContrast(theme.primary)
    && (theme.appearance === undefined || !!safeWorkspaceAppearance(theme.appearance))
  );
}
export function appThemeStyle(theme: AppTheme) {
  return {
    '--kudium-primary': theme.primary,
    '--kudium-frame': theme.frame,
    '--space-tint': theme.frame,
    '--kudium-primary-contrast': theme.contrast,
  };
}
