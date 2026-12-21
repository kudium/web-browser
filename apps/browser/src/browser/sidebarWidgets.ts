export const widgetNames = {
  updates: 'Updates',
  reader: 'Read aloud',
  media: 'Media',
  suggestions: 'Suggestions',
};
export type WidgetId = keyof typeof widgetNames;
export type WidgetSide = 'left' | 'right';
export type Placement = { id: WidgetId; side: WidgetSide };
export const widgetOrder: Placement[] = [
  { id: 'updates', side: 'left' },
  { id: 'reader', side: 'right' },
  { id: 'media', side: 'left' },
  { id: 'suggestions', side: 'right' },
];

export function restoreWidgets(raw: string | null): Placement[] {
  const saved: Placement[] = [];
  try {
    const values = JSON.parse(raw || '[]');
    if (Array.isArray(values))
      for (const item of values) {
        if (
          item &&
          Object.hasOwn(widgetNames, item.id) &&
          typeof item.id === 'string' &&
          (item.side === 'left' || item.side === 'right') &&
          !saved.some((entry) => entry.id === item.id)
        )
          saved.push({ id: item.id, side: item.side });
      }
  } catch {
    /* Ignore malformed local layout data. */
  }
  return [
    ...saved,
    ...widgetOrder.filter(
      (entry) => !saved.some((item) => item.id === entry.id),
    ),
  ];
}

// Keep absent widgets in the order so temporary dismissal never loses their slots.
export function moveWidget(
  layout: Placement[],
  id: WidgetId,
  side: WidgetSide,
  before?: WidgetId,
) {
  if (id === before) return layout;
  const next = layout.filter((entry) => entry.id !== id);
  const index = next.findIndex((entry) => entry.id === before);
  next.splice(index < 0 ? next.length : index, 0, { id, side });
  return next;
}
