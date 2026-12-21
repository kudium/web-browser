import {
  moveWidget,
  restoreWidgets,
  widgetOrder,
} from '../browser/sidebarWidgets';

test('moves every widget into one column and restores their order', () => {
  const withTasks = moveWidget(widgetOrder, 'suggestions', 'left', 'updates');
  const all = moveWidget(withTasks, 'reader', 'left', 'media');
  expect(all.map((item) => item.id)).toEqual([
    'suggestions',
    'updates',
    'reader',
    'media',
  ]);
  expect(all.every((item) => item.side === 'left')).toBe(true);
  expect(restoreWidgets(JSON.stringify(all))).toEqual(all);
  expect(
    moveWidget(all, 'media', 'right').filter((item) => item.side === 'right'),
  ).toEqual([{ id: 'media', side: 'right' }]);
});
test('a corrupt or older layout restores missing widgets only once', () => {
  expect(restoreWidgets('broken')).toEqual(widgetOrder);
  const saved = restoreWidgets(
    JSON.stringify([
      { id: 'reader', side: 'left' },
      { id: 'reader', side: 'right' },
      { id: 'invalid', side: 'left' },
      { id: 'media', side: 'elsewhere' },
    ]),
  );
  expect(saved).toEqual([
    { id: 'reader', side: 'left' },
    widgetOrder[0],
    widgetOrder[2],
    widgetOrder[3],
  ]);
});
