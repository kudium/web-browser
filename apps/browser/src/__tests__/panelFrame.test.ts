import fs from 'fs';
import path from 'path';
import {
  PANEL_GAP,
  PANEL_HEADER_HEIGHT,
  PANEL_RADIUS,
  pageDividerLeft,
  pageFrameStyle,
  pageSlots,
} from '../browser/panelFrame';
import { websiteHeaderStyle } from '../utils/websiteTheme';

it('matches the renderer tokens to the native geometry', () => {
  const css = fs.readFileSync(
    path.join(__dirname, '../renderer/index.css'),
    'utf8'
  );
  expect(css).toContain(`--panel-radius:${PANEL_RADIUS}px;`);
  expect(css).toContain(`--panel-gap:${PANEL_GAP}px;`);
  expect(css).toContain(`--panel-header-height:${PANEL_HEADER_HEIGHT}px;`);
});

it('places one page below its header and fills the area', () => {
  expect(
    pageSlots({ x: 300, y: 40, width: 900, height: 700 }, [1], 36)
  ).toEqual([{ x: 300, y: 76, width: 900, height: 664 }]);
  expect(pageSlots({ x: 0, y: 0, width: 10, height: 10 }, [])).toEqual([]);
});

it('separates split pages by the panel gap on whole pixels', () => {
  for (const width of [901, 900.5, 733.25]) {
    const area = { x: 300.4, y: 40, width, height: 700 };
    const [left, right] = pageSlots(area, [1, 1]);
    expect([left, right].flatMap(Object.values).every(Number.isInteger)).toBe(
      true
    );
    expect(
      Math.abs(right.x - (left.x + left.width) - PANEL_GAP)
    ).toBeLessThanOrEqual(1);
    expect(right.x + right.width).toBe(Math.round(area.x + width));
  }
});

it('never returns negative sizes while a window is collapsing', () => {
  expect(pageSlots({ x: 0, y: 0, width: 4, height: 10 }, [1, 1], 36)).toEqual([
    { x: 0, y: 36, width: 0, height: 0 },
    { x: 8, y: 36, width: 0, height: 0 },
  ]);
});

it('gives renderer frames the same columns and divider gaps', () => {
  expect(pageFrameStyle(0, [1])).toEqual({
    left: 'calc((100% - 0px) * 0 + 0px)',
    width: 'calc((100% - 0px) * 1)',
  });
  expect(pageFrameStyle(1, [3, 1])).toEqual({
    left: 'calc((100% - 8px) * 0.75 + 8px)',
    width: 'calc((100% - 8px) * 0.25)',
  });
  expect(pageDividerLeft(0, [3, 1])).toBe('calc((100% - 8px) * 0.75 + 0px)');
});

it('shares the width by weight', () => {
  const slots = pageSlots({ x: 0, y: 0, width: 1016, height: 10 }, [2, 1, 1]);
  expect(slots.map(({ x, width }) => [x, width])).toEqual([
    [0, 500],
    [508, 250],
    [766, 250],
  ]);
});

const luminance = (rgb: number[]) =>
  rgb
    .map((value) => value / 255)
    .map((value) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    )
    .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);

it('keeps website header text readable on any website color', () => {
  const steps = [0, 51, 102, 119, 128, 153, 204, 255];
  for (const r of steps)
    for (const g of steps)
      for (const b of steps) {
        const hex = `#${[r, g, b]
          .map((value) => value.toString(16).padStart(2, '0'))
          .join('')}`;
        const style = websiteHeaderStyle(hex) as Record<string, string>;
        for (const name of ['--panel-ink', '--panel-muted']) {
          const text = luminance(style[name].match(/\d+/g)!.map(Number));
          const surface = luminance([r, g, b]);
          const ratio =
            (Math.max(text, surface) + 0.05) / (Math.min(text, surface) + 0.05);
          expect(ratio).toBeGreaterThanOrEqual(4.5);
        }
      }
});

it('rejects colors that are not normalized', () => {
  expect(websiteHeaderStyle('red;background:url(x)')).toBeUndefined();
  expect(websiteHeaderStyle(undefined)).toBeUndefined();
});
