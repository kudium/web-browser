import type { CSSProperties } from 'react';

/** Apply only normalized colors; never accept arbitrary CSS from pages. */
export function websiteThemeStyle(color?: string): CSSProperties | undefined {
  if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return undefined;
  return { '--website-color': color } as CSSProperties;
}

const channels = (hex: string) =>
  [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16));
const luminance = (rgb: number[]) => {
  const [r, g, b] = rgb.map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (first: number[], second: number[]) => {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
};

/**
 * Surface and text for a page header painted in the website's color. Secondary
 * text is softened only while it keeps a 4.5:1 contrast ratio.
 */
export function websiteHeaderStyle(color?: string): CSSProperties | undefined {
  if (!websiteThemeStyle(color)) return undefined;
  const surface = channels(color!);
  const ink = contrast(surface, [255, 255, 255]) >= 4.5 ||
    contrast(surface, [255, 255, 255]) > contrast(surface, [0, 0, 0])
    ? [255, 255, 255]
    : [0, 0, 0];
  const soft = ink.map((value, index) => Math.round(value * 0.74 + surface[index] * 0.26));
  const rgb = (value: number[]) => `rgb(${value.join(', ')})`;
  return {
    '--panel-surface': color,
    '--panel-ink': rgb(ink),
    '--panel-muted': rgb(contrast(surface, soft) >= 4.5 ? soft : ink),
  } as CSSProperties;
}

/**
 * Extract a website's primary color from the current document: matching
 * theme-color metadata first, then a visible header band. Returns normalized
 * opaque sRGB hex, or undefined so the caller can use its own default.
 * Self-contained for serialization into a website's main frame; no host rules.
 */
export function extractWebsitePrimaryColor(): string | undefined {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d');
  const color = (value: string | null) => {
    if (!value || !context || !CSS.supports('color', value)) return undefined;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    const [r, g, b, alpha] = context.getImageData(0, 0, 1, 1).data;
    if (alpha !== 255) return undefined;
    return `#${[r, g, b].map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
  };
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color" i]')) {
    if (meta.media && !matchMedia(meta.media).matches) continue;
    const resolved = color(meta.content);
    if (resolved) return resolved;
  }
  const semantic = Array.from(document.querySelectorAll<HTMLElement>('header,[role="banner"],nav'));
  const sampled = new Set<HTMLElement>();
  // Many websites build their header from divs. Sample the top of the viewport
  // and inspect wide ancestors, without relying on class names or domains.
  for (const y of [24, 56, 96]) {
    if (y >= innerHeight) continue;
    for (const fraction of [0.2, 0.5, 0.8]) {
      for (const hit of document.elementsFromPoint(innerWidth * fraction, y)) {
        let element: HTMLElement | null = hit instanceof HTMLElement ? hit : hit.parentElement;
        for (let depth = 0; element && depth < 6; depth++, element = element.parentElement) {
          if (element === document.body || element === document.documentElement) break;
          if (element.getBoundingClientRect().height <= Math.min(320, innerHeight / 2)) sampled.add(element);
        }
      }
    }
  }
  const candidates = [...new Set([...semantic, ...sampled])].sort((a, b) =>
    a.getBoundingClientRect().top - b.getBoundingClientRect().top ||
    Number(!semantic.includes(a)) - Number(!semantic.includes(b)));
  for (const header of candidates) {
    const rect = header.getBoundingClientRect();
    if (rect.width < innerWidth / 2 || rect.height < 24 || rect.bottom <= 0 || rect.top > Math.min(180, innerHeight / 3)) continue;
    const style = getComputedStyle(header);
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) < 1) continue;
    const resolved = color(style.backgroundColor);
    if (resolved && resolved !== '#ffffff') return resolved;
  }
  return undefined;
}
