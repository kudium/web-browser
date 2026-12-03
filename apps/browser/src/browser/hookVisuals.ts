import { validateHookPanel, type HookPanelContent } from './hookPanels';
/** Browser-owned appearance accepts values, never selectors or arbitrary CSS. */
export type VisualTarget =
  | 'frame'
  | 'panels'
  | {
      panel:
        | 'assistant'
        | 'notes'
        | 'activity'
        | 'tasks'
        | 'developer'
        | 'email'
        | 'panels';
    };
export interface VisualBackground {
  color?: string;
  gradient?: { angle: number; colors: string[] };
  image?: { asset: string; fit?: 'cover' | 'contain'; opacity?: number };
}
export interface HookAppearance {
  target: VisualTarget;
  background?: VisualBackground;
  borderColor?: string;
  borderRadius?: number;
}
export interface HookDecoration {
  id: string;
  target: 'space';
  layer?: 'background' | 'foreground';
  asset?: string;
  effect?: { type: 'glutton'; idleMs?: number };
  overlay?: { idleMs?: number; stepMs?: number };
  /** Full content canvas. Size budgets backing pixels, not its on-screen footprint. */
  surface?: {
    type: 'space-content' | 'space';
    restoreOnHover?: boolean;
    idleMs?: number;
    interactive?: boolean;
  };
  renderer?: 'webgl' | 'canvas' | 'html';
  content?: Extract<HookPanelContent, { type: 'html' }>;
  script?: string;
  size?: { width: number; height: number };
  position?: {
    anchor: 'bottom-left' | 'bottom-right' | 'top-left' | 'top-right';
    offsetX?: number;
    offsetY?: number;
  };
  animation?: {
    preset: 'hop' | 'float' | 'wander';
    durationMs?: number;
    repeat?: boolean;
  };
  events?: Array<
    'pointer' | 'theme-changed' | 'space-changed' | 'overlay-changed' | 'resize'
  >;
}
export const fullSpaceDecorationSelector = '.sidebar-page[data-sidebar-page]';
export const spaceDecorationContentSelector =
  '.sidebar-apps:not([hidden]),.favorites-grid:not([hidden])';
export interface DecorationBounds {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}
/** Shared keep-outs for native scenes and their optional browser-owned cover. */
export function decorationFits(
  bounds: DecorationBounds,
  stage: DecorationBounds,
  foreground: boolean,
  controls: Array<{ bounds: DecorationBounds; content: boolean }>,
) {
  return (
    bounds.width >= 16 &&
    bounds.height >= 16 &&
    bounds.left >= stage.left &&
    bounds.right <= stage.right &&
    bounds.top >= stage.top &&
    bounds.bottom <= stage.bottom &&
    controls.length <= 256 &&
    !controls.some(
      ({ bounds: c, content }) =>
        c.width > 0 &&
        c.height > 0 &&
        !(foreground && content) &&
        c.left < bounds.right &&
        c.right > bounds.left &&
        c.top < bounds.bottom &&
        c.bottom > bounds.top,
    )
  );
}
export interface HookVisualState {
  active?: boolean;
  appearances: Array<{ key: string; groupId: string; scope?: 'workspace'; value: HookAppearance }>;
  decorations: Array<{
    key: string;
    groupId: string;
    scope?: 'workspace';
    value: HookDecoration;
    url?: string;
  }>;
}
export const emptyHookVisualState = (): HookVisualState => ({
  appearances: [],
  decorations: [],
});
const panels = [
  'assistant',
  'notes',
  'activity',
  'tasks',
  'developer',
  'email',
  'panels',
];
function object(
  value: unknown,
  fields: string[],
): asserts value is Record<string, any> {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !fields.includes(key))
  )
    throw new Error('Unknown visual option.');
}
function bounded(value: unknown, low: number, high: number) {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < low ||
    value > high
  )
    throw new Error(`Expected a number between ${low} and ${high}.`);
}
function utf8Size(value: string) {
  let bytes = 0;
  for (const character of value) {
    const code = character.codePointAt(0)!;
    bytes += code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;
  }
  return bytes;
}
function color(value: unknown) {
  if (typeof value !== 'string' || !/^#[a-f\d]{6}([a-f\d]{2})?$/i.test(value))
    throw new Error('Use a six- or eight-digit hex color.');
}
/** Raster data is portable with hook source; no URL fetch or SVG execution. */
export function validateVisualAsset(value: unknown): asserts value is string {
  if (
    typeof value !== 'string' ||
    value.length > 350000 ||
    !/^data:image\/(png|jpeg|webp|gif);base64,[a-z\d+/]+={0,2}$/i.test(value)
  )
    throw new Error('Use a raster data image up to 256 KiB.');
  const [header, encoded] = value.split(',');
  let bytes: string;
  try {
    bytes = atob(encoded);
  } catch {
    throw new Error('Invalid raster image.');
  }
  if (bytes.length > 262144) throw new Error('Image exceeds 256 KiB.');
  const valid = header.includes('/png;')
    ? bytes.startsWith('\x89PNG\r\n\x1a\n')
    : header.includes('/jpeg;')
      ? bytes.startsWith('\xff\xd8\xff')
      : header.includes('/gif;')
        ? /^GIF8[79]a/.test(bytes)
        : bytes.startsWith('RIFF') && bytes.slice(8, 12) === 'WEBP';
  if (!valid)
    throw new Error('Image bytes do not match the declared raster format.');
  const n = (i: number) => bytes.charCodeAt(i),
    be16 = (i: number) => (n(i) << 8) | n(i + 1),
    be32 = (i: number) =>
      n(i) * 0x1000000 + (n(i + 1) << 16) + (n(i + 2) << 8) + n(i + 3),
    le24 = (i: number) => n(i) + (n(i + 1) << 8) + (n(i + 2) << 16);
  let width = 0,
    height = 0;
  if (header.includes('/png;')) {
    width = be32(16);
    height = be32(20);
    for (let i = 8, count = 0; i + 12 <= bytes.length;) {
      if (count++ >= 128) throw new Error('Too many image chunks.');
      const length = be32(i),
        type = bytes.slice(i + 4, i + 8);
      if (type === 'acTL')
        throw new Error(
          'Use animation presets or scripts instead of animated raster assets.',
        );
      if (!Number.isFinite(length) || length < 0) break;
      i += length + 12;
    }
  } else if (header.includes('/jpeg;')) {
    for (let i = 2, count = 0; i + 9 < bytes.length && count++ < 256;) {
      if (n(i) !== 255) {
        i++;
        continue;
      }
      const marker = n(i + 1);
      i += 2;
      if (
        [
          0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd,
          0xce, 0xcf,
        ].includes(marker)
      ) {
        height = be16(i + 3);
        width = be16(i + 5);
        break;
      }
      const length = be16(i);
      if (length < 2 || !Number.isFinite(length)) break;
      i += length;
    }
  } else if (header.includes('/gif;'))
    throw new Error('Use PNG or WebP with animation presets instead of GIF.');
  else {
    const type = bytes.slice(12, 16);
    if (type === 'VP8X') {
      if (n(20) & 2) throw new Error('Animated WebP is not supported.');
      width = le24(24) + 1;
      height = le24(27) + 1;
    } else if (type === 'VP8L' && n(20) === 0x2f) {
      width = 1 + n(21) + ((n(22) & 63) << 8);
      height = 1 + ((n(22) >> 6) | (n(23) << 2) | ((n(24) & 15) << 10));
    } else if (type === 'VP8 ' && bytes.slice(23, 26) === '\x9d\x01\x2a') {
      width = (n(26) | (n(27) << 8)) & 0x3fff;
      height = (n(28) | (n(29) << 8)) & 0x3fff;
    }
  }
  if (!width || !height || width > 2048 || height > 2048)
    throw new Error('Raster dimensions must be at most 2048 × 2048.');
}
export function validateHookAppearance(input: unknown): HookAppearance {
  object(input, ['target', 'background', 'borderColor', 'borderRadius']);
  if (typeof input.target === 'object') {
    object(input.target, ['panel']);
    if (!panels.includes(input.target.panel))
      throw new Error('Unknown panel target.');
  } else if (!['frame', 'panels'].includes(input.target))
    throw new Error('Unknown appearance target.');
  if (input.background !== undefined) {
    object(input.background, ['color', 'gradient', 'image']);
    const b = input.background;
    if (b.color !== undefined) color(b.color);
    if (b.gradient !== undefined) {
      object(b.gradient, ['angle', 'colors']);
      bounded(b.gradient.angle, 0, 360);
      if (
        !Array.isArray(b.gradient.colors) ||
        b.gradient.colors.length < 2 ||
        b.gradient.colors.length > 4
      )
        throw new Error('Use two to four gradient colors.');
      b.gradient.colors.forEach(color);
    }
    if (b.image !== undefined) {
      object(b.image, ['asset', 'fit', 'opacity']);
      validateVisualAsset(b.image.asset);
      if (
        b.image.fit !== undefined &&
        !['cover', 'contain'].includes(b.image.fit)
      )
        throw new Error('Unknown image fit.');
      if (b.image.opacity !== undefined) bounded(b.image.opacity, 0, 1);
    }
  }
  if (input.borderColor !== undefined) color(input.borderColor);
  if (input.borderRadius !== undefined) bounded(input.borderRadius, 0, 24);
  return JSON.parse(JSON.stringify(input));
}
export function validateHookDecoration(input: unknown): HookDecoration {
  object(input, [
    'id',
    'target',
    'layer',
    'asset',
    'effect',
    'overlay',
    'surface',
    'renderer',
    'content',
    'script',
    'size',
    'position',
    'animation',
    'events',
  ]);
  if (
    typeof input.id !== 'string' ||
    !/^[a-zA-Z\d_-]{1,64}$/.test(input.id) ||
    input.target !== 'space'
  )
    throw new Error('Provide a decoration id and space target.');
  if (
    input.layer !== undefined &&
    !['background', 'foreground'].includes(input.layer)
  )
    throw new Error('Unknown decoration layer.');
  if (
    input.layer === 'foreground' &&
    !input.script &&
    input.renderer !== 'html'
  )
    throw new Error(
      'Foreground decorations require an isolated script renderer.',
    );
  if (input.asset !== undefined) validateVisualAsset(input.asset);
  if (
    input.script !== undefined &&
    (typeof input.script !== 'string' ||
      !input.script.trim() ||
      input.script.length > 32768 ||
      utf8Size(input.script) > 32768)
  )
    throw new Error('Scene scripts must be within 32 KiB.');
  if (
    input.renderer !== undefined &&
    !['canvas', 'webgl', 'html'].includes(input.renderer)
  )
    throw new Error('Unknown scene renderer.');
  if (input.renderer === 'html') {
    if (
      !input.surface ||
      input.script ||
      input.asset ||
      input.effect ||
      input.overlay ||
      input.content?.type !== 'html'
    )
      throw new Error(
        'HTML widgets require a space surface and HTML content, with no outer script or image.',
      );
    const content = validateHookPanel({
      id: input.id,
      title: 'Space widget',
      content: input.content,
    }).content;
    if (content.type !== 'html' || !content.html.trim())
      throw new Error('Provide HTML widget content.');
    // Share panel payload validation, with no image/network or data capability here.
    if (content.images || content.data !== undefined)
      throw new Error('Space widgets do not accept remote images or app data.');
    for (const key of ['html', 'css', 'script'] as const) {
      const value = content[key];
      if (
        value !== undefined &&
        utf8Size(value) > (key === 'html' ? 65536 : 32768)
      )
        throw new Error(
          'HTML widgets allow 64 KiB markup and 32 KiB each of CSS and script.',
        );
    }
  } else if (input.content !== undefined)
    throw new Error('HTML content requires renderer:html.');
  if (input.effect !== undefined) {
    object(input.effect, ['type', 'idleMs']);
    if (input.effect.type !== 'glutton')
      throw new Error('Unknown decoration effect.');
    if (input.effect.idleMs !== undefined)
      bounded(input.effect.idleMs, 1000, 30000);
    if (
      input.asset !== undefined ||
      input.script !== undefined ||
      input.renderer !== undefined ||
      input.animation !== undefined ||
      input.events !== undefined
    )
      throw new Error(
        'Built-in effects do not accept images, scripts, animation presets or scene events.',
      );
  } else if (
    input.renderer !== 'html' &&
    (!!input.script !== !!input.renderer || (!input.asset && !input.script))
  )
    throw new Error(
      'Provide an image, a script and renderer, or a built-in effect.',
    );
  if (input.size !== undefined) {
    object(input.size, ['width', 'height']);
    bounded(input.size.width, 16, input.surface ? 1024 : 256);
    bounded(input.size.height, 16, input.surface ? 1024 : 256);
    if (input.effect && (input.size.width < 96 || input.size.height < 96))
      throw new Error('Glutton characters must be at least 96 × 96 pixels.');
  }
  if (input.overlay !== undefined) {
    object(input.overlay, ['idleMs', 'stepMs']);
    if (input.effect)
      throw new Error('Legacy effects include their own overlay.');
    if (input.overlay.idleMs !== undefined)
      bounded(input.overlay.idleMs, 1000, 30000);
    if (input.overlay.stepMs !== undefined)
      bounded(input.overlay.stepMs, 2000, 10000);
  }
  if (input.surface !== undefined) {
    object(input.surface, ['type', 'restoreOnHover', 'idleMs', 'interactive']);
    if (
      !['space-content', 'space'].includes(input.surface.type) ||
      (!input.script && input.renderer !== 'html') ||
      input.layer !== 'foreground' ||
      input.asset ||
      input.effect ||
      input.overlay ||
      input.animation ||
      input.position
    )
      throw new Error(
        'Space surfaces require a foreground script and cannot use image, effect, cover, position or animation options.',
      );
    if (
      input.surface.restoreOnHover !== undefined &&
      typeof input.surface.restoreOnHover !== 'boolean'
    )
      throw new Error('restoreOnHover must be boolean.');
    if (
      input.surface.interactive !== undefined &&
      typeof input.surface.interactive !== 'boolean'
    )
      throw new Error('interactive must be boolean.');
    if (
      input.surface.interactive &&
      (input.renderer !== 'html' || input.surface.restoreOnHover !== false)
    )
      throw new Error('Interactive HTML widgets require restoreOnHover:false.');
    if (input.surface.idleMs !== undefined)
      bounded(input.surface.idleMs, 1000, 30000);
  }
  if (input.position !== undefined) {
    object(input.position, ['anchor', 'offsetX', 'offsetY']);
    if (
      !['bottom-left', 'bottom-right', 'top-left', 'top-right'].includes(
        input.position.anchor,
      )
    )
      throw new Error('Unknown decoration anchor.');
    for (const key of ['offsetX', 'offsetY'])
      if (input.position[key] !== undefined)
        bounded(input.position[key], 0, 64);
  }
  if (input.animation !== undefined) {
    object(input.animation, ['preset', 'durationMs', 'repeat']);
    if (!['hop', 'float', 'wander'].includes(input.animation.preset))
      throw new Error('Unknown animation preset.');
    if (input.animation.durationMs !== undefined)
      bounded(input.animation.durationMs, 500, 30000);
    if (
      input.animation.repeat !== undefined &&
      typeof input.animation.repeat !== 'boolean'
    )
      throw new Error('repeat must be boolean.');
  }
  if (
    input.events !== undefined &&
    (!Array.isArray(input.events) ||
      input.events.length > 4 ||
      input.events.some(
        (e: unknown) =>
          ![
            'pointer',
            'theme-changed',
            'space-changed',
            'overlay-changed',
            'resize',
          ].includes(String(e)),
      ))
  )
    throw new Error('Unknown visual event.');
  return JSON.parse(JSON.stringify(input));
}
export function appearanceBackground(
  value?: VisualBackground,
  fallbackColor = '#202020',
): Record<string, string | number> {
  if (!value || !Object.keys(value).length) return {};
  const layers = [];
  if (value.gradient)
    layers.push(
      `linear-gradient(${value.gradient.angle}deg,${value.gradient.colors.join(',')})`,
    );
  if (value.image) {
    const base = (value.color || fallbackColor).slice(0, 7);
    const alpha = Math.round((1 - (value.image.opacity ?? 1)) * 255)
      .toString(16)
      .padStart(2, '0');
    if (value.image.opacity !== undefined && value.image.opacity < 1)
      layers.push(`linear-gradient(${base + alpha},${base + alpha})`);
    layers.push(`url("${value.image.asset}")`);
  }
  return {
    ...(value.color ? { backgroundColor: value.color } : {}),
    // A color-only override must cover a previous target's image/gradient.
    backgroundImage: layers.length ? layers.join(',') : 'none',
    backgroundSize: value.image?.fit || 'cover',
    backgroundRepeat: 'no-repeat',
  };
}
