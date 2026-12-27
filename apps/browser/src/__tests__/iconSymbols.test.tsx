import { renderToStaticMarkup } from 'react-dom/server';
import {
  iconGroups,
  iconSymbols,
  imageSymbol,
  symbolImage,
} from '../components/UI/iconSymbols';

it('keeps every icon name and drawing distinct across categories and round-trips saved names', () => {
  const entries = Object.values(iconGroups).flatMap((group) =>
    Object.keys(group),
  );
  expect(new Set(entries).size).toBe(entries.length);
  const artwork = new Set<string>();
  for (const name of Object.keys(iconSymbols) as Array<
    keyof typeof iconSymbols
  >) {
    expect(imageSymbol(symbolImage(name))).toBe(name);
    const Icon = iconSymbols[name];
    const svg = renderToStaticMarkup(<Icon />).replace(/ class="[^"]*"/g, '');
    expect(artwork.has(svg)).toBe(false);
    artwork.add(svg);
  }
});
