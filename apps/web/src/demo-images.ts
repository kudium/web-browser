import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Published captures of the real browser. Sizes are CSS pixels at 1x, matching prepare-home-images.py. */
const crops = {
  'home-trip-1-phone': [1400, 1400], 'home-trip-2-phone': [1400, 1400], 'home-trip-3-phone': [1400, 1400], 'home-trip-4-phone': [1400, 1400],
  'home-accounts-detail': [1400, 1085], 'home-switcher-detail': [1400, 748], 'home-search-detail': [1400, 748], 'home-today-detail': [1200, 840],
  'home-terminal-phone': [1140, 2000], 'home-git-phone': [1400, 1609],
} as const;
const windows = [
  'home-trip-1', 'home-trip-2', 'home-trip-3', 'home-trip-4', 'home-accounts', 'home-switcher', 'home-search', 'home-terminal', 'home-git',
  'home-look-aurora', 'home-look-dusk', 'home-look-sand', 'home-three-up', 'home-today',
] as const;
export type HomeCrop = keyof typeof crops;
export type HomeWindow = typeof windows[number];

const version = (name: string) => createHash('sha256').update(readFileSync(new URL(`../public/product/demo/${name}.webp`, import.meta.url))).digest('hex').slice(0, 10);
const names = [...windows.flatMap(name => [name, `${name}-sm`]), ...Object.keys(crops)];
const versions = new Map(names.map(name => [name, version(name)]));

export const homeImageNames = names;
export const homeImageUrl = (name: string) => `/assets/product/demo/${name}.webp?v=${versions.get(name)}`;
export const cropSize = (name: HomeCrop) => crops[name];
