import {
  MINIMIZED_PAGE_LIMIT,
  minimizePage,
  remainingMinimizedPages,
  type MinimizedPage,
} from '../utils/minimizedPages';

const page = (id: string): MinimizedPage => ({ id, index: 1 });

test('minimising keeps the newest last, once, within the limit', () => {
  let pages: MinimizedPage[] = [];
  for (let i = 0; i <= MINIMIZED_PAGE_LIMIT; i += 1)
    pages = minimizePage(pages, page(`p${i}`));
  expect(pages.map(({ id }) => id)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
  pages = minimizePage(pages, { id: 'p2', index: 0 });
  expect(pages).toHaveLength(MINIMIZED_PAGE_LIMIT);
  expect(pages[4]).toEqual({ id: 'p2', index: 0 });
});

test('pages leave the tray when shown or closed, and nothing changes otherwise', () => {
  const pages = [page('a'), page('b'), page('c')];
  expect(remainingMinimizedPages(pages, ['a'], (id) => id !== 'c')).toEqual([page('b')]);
  expect(remainingMinimizedPages(pages, [undefined, 'x'], () => true)).toBe(pages);
});
