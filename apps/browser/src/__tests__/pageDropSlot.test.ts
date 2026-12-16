import { pageSlots } from '../browser/panelFrame';
import { pageDropSlot } from '../utils/pageDropSlot';

const area = { x: 0, y: 0, width: 1016, height: 600 };
const pages = (ids: string[]) =>
  pageSlots(
    area,
    ids.map(() => 1),
  ).map((rect, index) => ({
    id: ids[index],
    rect,
  }));
const at = (x: number, ids: string[], dragged = 'x', full = false) =>
  pageDropSlot(x, { pages: pages(ids), dragged, full });

it('offers either half of a single page', () => {
  expect(at(100, ['a'])).toMatchObject({
    index: 0,
    between: false,
    preview: { x: 0, width: 504 },
  });
  expect(at(900, ['a'])).toMatchObject({ index: 1, preview: { x: 512 } });
});

it('places a page before or after any other', () => {
  const ids = ['a', 'b', 'c'];
  expect([20, 300, 400, 600, 700, 1000].map((x) => at(x, ids)!.index)).toEqual([
    0, 1, 1, 2, 2, 3,
  ]);
  expect(at(300, ids)).toMatchObject({ between: true, preview: { width: 4 } });
  expect(at(1010, ids)!.preview.x).toBe(1012);
});

it('shows nothing where a page already is, even when full', () => {
  expect(at(400, ['a', 'b', 'c'], 'b', true)).toBeNull();
  expect(at(300, ['a', 'b', 'c'], 'b', true)).toBeNull();
  expect(at(20, ['a', 'b', 'c'], 'b', true)).toMatchObject({ index: 0 });
});

it('takes over the page under the pointer when there is no room', () => {
  expect(at(600, ['a', 'b', 'c'], 'x', true)).toMatchObject({
    index: 1,
    replaces: 'b',
    between: false,
  });
});
