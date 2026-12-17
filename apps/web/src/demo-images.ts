import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/** Published captures of the whole browser window: 1200x750 (-sm) and 2400x1500. */
const windows = [
  'home-trip-1', 'home-trip-2', 'home-trip-3', 'home-trip-4', 'home-accounts', 'home-switcher', 'home-search', 'home-terminal', 'home-git',
  'home-look-aurora', 'home-look-dusk', 'home-look-sand', 'home-three-up', 'home-today',
] as const;
export type HomeWindow = typeof windows[number];

const version = (name: string) => createHash('sha256').update(readFileSync(new URL(`../public/product/demo/${name}.webp`, import.meta.url))).digest('hex').slice(0, 10);
export const homeImageNames = windows.flatMap(name => [name, `${name}-sm`]);
const versions = new Map(homeImageNames.map(name => [name, version(name)]));

export const homeImageUrl = (name: string) => `/assets/product/demo/${name}.webp?v=${versions.get(name)}`;
