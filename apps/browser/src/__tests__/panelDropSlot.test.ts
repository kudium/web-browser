import { panelDropSlot, type PanelDropColumn } from '../utils/panelDropSlot';

const rect = (left: number, right: number, top = 0, bottom = 800) => ({
  left,
  right,
  top,
  bottom,
});
// Notes | website | Chat, Email, Activity
const columns: PanelDropColumn[] = [
  { id: 'notes', dock: 'left', rect: rect(0, 240) },
  { id: 'assistant', dock: 'right', rect: rect(648, 888) },
  { id: 'email', dock: 'right', rect: rect(896, 1136) },
  { id: 'activity', dock: 'right', rect: rect(1144, 1384) },
];
const scene = {
  columns,
  website: rect(248, 640),
  width: 368,
  rowHeights: { top: 320, bottom: 320 },
};
const at = (
  dragged: PanelDropColumn['id'],
  x: number,
  y = 400,
  extra: Partial<typeof scene> = {},
) => {
  const slot = panelDropSlot({ x, y }, { ...scene, ...extra, dragged });
  return slot && { dock: slot.dock, before: slot.before };
};

it('places a panel on either side of any other panel', () => {
  expect(at('notes', 700)).toEqual({ dock: 'right', before: 'assistant' });
  expect(at('notes', 850)).toEqual({ dock: 'right', before: 'email' });
  expect(at('notes', 1000)).toEqual({ dock: 'right', before: 'email' });
  expect(at('notes', 1300)).toEqual({ dock: 'right', before: undefined });
  expect(at('assistant', 60)).toEqual({ dock: 'left', before: 'notes' });
  expect(at('assistant', 200)).toEqual({ dock: 'left', before: undefined });
});

it('treats the gap between panels as a target', () => {
  expect(at('notes', 892)).toEqual({ dock: 'right', before: 'email' });
});

it('chooses the side of the website nearest to the pointer', () => {
  expect(at('activity', 260)).toEqual({ dock: 'left', before: undefined });
  expect(at('activity', 630)).toEqual({ dock: 'right', before: 'assistant' });
  expect(at('activity', 444, 40)).toEqual({ dock: 'top', before: undefined });
  expect(at('activity', 444, 780)).toEqual({
    dock: 'bottom',
    before: undefined,
  });
});

it('orders a row by the pointer position', () => {
  const row: PanelDropColumn[] = [
    { id: 'notes', dock: 'top', rect: rect(0, 500, 0, 300) },
    { id: 'email', dock: 'top', rect: rect(508, 1000, 0, 300) },
    { id: 'activity', dock: 'bottom', rect: rect(0, 1000, 700, 1000) },
  ];
  const extra = { columns: row, website: rect(0, 1000, 308, 692) };
  expect(at('activity', 600, 320, extra)).toEqual({
    dock: 'top',
    before: 'email',
  });
  expect(at('activity', 900, 100, extra)).toEqual({
    dock: 'top',
    before: undefined,
  });
});

it('reports no change where the panel already is', () => {
  expect(at('email', 1000)).toBeNull();
  expect(at('email', 850)).toBeNull();
  expect(at('email', 1200)).toBeNull();
  expect(at('assistant', 630)).toBeNull();
  expect(at('notes', 260)).toBeNull();
});

it('previews a bar in the gap, or the real size on an empty side', () => {
  expect(
    panelDropSlot({ x: 850, y: 10 }, { ...scene, dragged: 'notes' })!.preview,
  ).toEqual({ left: 890, right: 894, top: 0, bottom: 800 });
  // The outer bar stays inside the window.
  expect(
    panelDropSlot({ x: 1380, y: 10 }, { ...scene, dragged: 'notes' })!.preview
      .right,
  ).toBe(1384);
  expect(
    panelDropSlot({ x: 444, y: 780 }, { ...scene, dragged: 'notes' })!.preview,
  ).toEqual({ left: 248, right: 640, top: 480, bottom: 800 });
  expect(
    panelDropSlot(
      { x: 260, y: 400 },
      { ...scene, columns: columns.slice(1), dragged: 'email' },
    )!.preview,
  ).toEqual({ left: 248, right: 542, top: 0, bottom: 800 });
});
